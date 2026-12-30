import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { offers, requests, conversations, specialistProfiles, specialistInvitations } from "@/db/schema";
import { createContractFromAcceptance } from "@/services/finance/contract-service";
import { createNotification } from "../../../_lib/notify";
import { logActivity } from "../../../_lib/activity";
import { requireCallerUser } from "../../../_lib/slice";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import { safeDbErrorDetail } from "@/core/observability/error-code";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  return runWithRlsUserIdentity({ kind: "user", subject: auth.callerUser.user.id }, async () => {

  // Specialists can never accept offers (M4 guarantee).
  if (auth.callerUser.user.role === "specialist") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "متخصص نمی‌تواند پیشنهاد را بپذیرد" },
      { status: 403 }
    );
  }

  try {
    // Atomic accept: offer status + request state must commit together.
    // Lock order (request row → offer row) mirrors the customer request
    // cancellation path, so a concurrent accept-vs-cancel race serializes
    // on the request row instead of deadlocking: exactly one operation
    // wins, the other re-reads the committed state and gets a clean 409.
    const runAcceptTx = () => db.transaction(async (tx) => {
      const [offerPeek] = await tx
        .select({ requestId: offers.requestId })
        .from(offers)
        .where(eq(offers.id, id))
        .limit(1);
      if (!offerPeek) return { kind: "not_found" as const };
      const [requestPeek] = await tx
        .select({ id: requests.id })
        .from(requests)
        .where(eq(requests.id, offerPeek.requestId))
        .for("update")
        .limit(1);
      if (!requestPeek) return { kind: "request_not_found" as const };
      const [offer] = await tx
        .select()
        .from(offers)
        .where(eq(offers.id, id))
        .for("update")
        .limit(1);
      if (!offer) {
        return { kind: "not_found" as const };
      }

      // Load the related request under lock too.
      const [request] = await tx
        .select()
        .from(requests)
        .where(eq(requests.id, offer.requestId))
        .for("update")
        .limit(1);
      if (!request) {
        return { kind: "request_not_found" as const };
      }

      // Ownership: only the request owner (or staff) may accept.
      const isStaff = ["admin", "super_admin"].includes(auth.callerUser.user.role);
      if (!isStaff && request.userId !== auth.callerUser.user.id) {
        return { kind: "forbidden" as const };
      }

      if (offer.status === "accepted") {
        return { kind: "already_accepted" as const };
      }
      // Expired offers (request cancelled/closed without a decision) can
      // never be accepted later, whatever the request state now says.
      if (offer.status === "withdrawn" || offer.status === "rejected" || offer.status === "expired") {
        return { kind: "not_acceptable" as const };
      }

      // The request must still be in an offer-acceptable state.
      if (!["waiting_for_offers", "offers_received"].includes(request.status)) {
        return { kind: "state_conflict" as const };
      }

      const now = new Date();
      await tx
        .update(offers)
        .set({ status: "accepted", updatedAt: now })
        .where(eq(offers.id, id));

      // M14.1: when a specialist is chosen, every OTHER pending offer on the
      // same request is REJECTED atomically (the customer's decision). The
      // `expired` status is reserved for offers whose request left the
      // marketplace without a decision (cancelled, closed, …).
      await tx
        .update(offers)
        .set({ status: "rejected", updatedAt: now })
        .where(
          and(
            eq(offers.requestId, offer.requestId),
            eq(offers.status, "pending"),
            ne(offers.id, id)
          )
        );

      // Marketplace v2: acceptance closes every live invitation on the
      // request so no other invited specialist can still offer afterwards.
      await tx
        .update(specialistInvitations)
        .set({ status: "closed_after_acceptance", updatedAt: now })
        .where(
          and(
            eq(specialistInvitations.requestId, offer.requestId),
            eq(specialistInvitations.status, "pending")
          )
        );
      await tx
        .update(specialistInvitations)
        .set({ status: "closed_after_acceptance", updatedAt: now })
        .where(
          and(
            eq(specialistInvitations.requestId, offer.requestId),
            eq(specialistInvitations.status, "viewed")
          )
        );

      await tx
        .update(requests)
        .set({
          status: "specialist_selected",
          selectedSpecialistId: offer.specialistId,
          selectedOfferId: offer.id,
          updatedAt: now,
        })
        .where(eq(requests.id, offer.requestId));

      // Open the conversation channel as part of the same atomic operation:
      // request lifecycle (specialist_selected) → communication channel.
      //
      // FORENSIC FIX (audit round 2): the previous participantIds was
      // [request.userId, auth.callerUser.user.id]. When a staff member
      // accepts on behalf of a customer, the staff's user id ended up in
      // participantIds and the specialist's was missing — so the specialist
      // could not be authorised for realtime updates on the conversation.
      // Resolve the specialist's userId and include both parties
      // explicitly. The caller (staff or customer) is irrelevant to the
      // conversation; the two parties are the request owner and the
      // selected specialist.
      const [specialistForConv] = await tx
        .select({ userId: specialistProfiles.userId })
        .from(specialistProfiles)
        .where(eq(specialistProfiles.id, offer.specialistId))
        .limit(1);
      const convParticipants = [request.userId, specialistForConv?.userId].filter(
        (id): id is string => Boolean(id)
      );
      await tx
        .insert(conversations)
        .values({
          id: `conv_${offer.requestId}`,
          requestId: offer.requestId,
          customerId: request.userId,
          specialistId: offer.specialistId,
          status: "active",
          participantIds: convParticipants,
        })
        .onConflictDoNothing();

      await createContractFromAcceptance(tx as never, {
        requestId: request.id,
        offerId: offer.id,
        customerUserId: request.userId,
        specialistId: offer.specialistId,
        price: offer.price,
        categoryId: request.categoryId,
        serviceId: request.serviceId,
      });

      return { kind: "ok" as const, offerId: id, specialistId: offer.specialistId };
    });
    // One retry on a serialization deadlock (40P01): the competing
    // transaction (e.g. customer cancellation) has committed by then, so
    // the retry re-reads the winner's state and answers with a clean 409.
    let result: Awaited<ReturnType<typeof runAcceptTx>>;
    try {
      result = await runAcceptTx();
    } catch (err) {
      const code = (err as { code?: string })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
      if (code !== "40P01") throw err;
      result = await runAcceptTx();
    }

    switch (result.kind) {
      case "not_found":
        return NextResponse.json(
          { error: "NOT_FOUND", message: "پیشنهاد یافت نشد" },
          { status: 404 }
        );
      case "request_not_found":
        return NextResponse.json(
          { error: "NOT_FOUND", message: "درخواست مرتبط با این پیشنهاد یافت نشد" },
          { status: 404 }
        );
      case "forbidden":
        return NextResponse.json(
          { error: "FORBIDDEN", message: "این درخواست متعلق به شما نیست" },
          { status: 403 }
        );
      case "already_accepted":
        return NextResponse.json({
          success: true,
          message: "این پیشنهاد قبلاً پذیرفته شده است",
          data: { offerId: id, status: "accepted", nextStep: "workspace" },
        });
      case "not_acceptable":
        return NextResponse.json(
          { error: "OFFER_NOT_ACCEPTABLE", message: "این پیشنهاد دیگر قابل پذیرش نیست" },
          { status: 409 }
        );
      case "state_conflict":
        return NextResponse.json(
          { error: "REQUEST_STATE_CONFLICT", message: "وضعیت درخواست اجازه پذیرش پیشنهاد را نمی‌دهد" },
          { status: 409 }
        );
      case "ok":
        // Notify the accepted specialist + audit the acceptance. Both are
        // best-effort: the transaction already committed, so a side-effect
        // failure must never be reported to the customer as a failed accept.
        try {
          const [specProfile] = await db
            .select({ userId: specialistProfiles.userId })
            .from(specialistProfiles)
            .where(eq(specialistProfiles.id, result.specialistId))
            .limit(1);
          if (specProfile) {
            await createNotification({
              userId: specProfile.userId,
              actorUserId: auth.callerUser.user.id,
              operation: "offer_event",
              type: "offer",
              title: "پیشنهاد شما پذیرفته شد",
              body: "مشتری پیشنهاد شما را پذیرفت و قرارداد خدمت ثبت شد. پروژه در فضای کاری شما فعال است؛ شروع خدمت از همین‌جا انجام می‌شود.",
              link: `/specialist/projects`,
            });
          }
          await logActivity({
            userId: auth.callerUser.user.id,
            action: "offer_accepted",
            entityType: "offer",
            entityId: result.offerId,
          });
        } catch (sideEffectErr) {
          const { sqlstate, detail } = safeDbErrorDetail(sideEffectErr);
          console.error("[offers/accept] post-commit side effect failed", { sqlstate, detail: detail || undefined });
        }
        return NextResponse.json({
          success: true,
          message: "پیشنهاد پذیرفته شد. پروژه در فضای کاری مشترک فعال شد؛ پرداخت مبلغ خدمت مستقیماً با متخصص است و نیازی به پرداخت در کاریکسو نیست.",
          data: { offerId: result.offerId, status: "accepted", nextStep: "workspace" },
        });
    }
  } catch (err) {
    // Never hide the root failure behind ACCEPT_ERROR and never log raw
    // error text (it can embed SQL/bound values): emit only the redacted
    // SQLSTATE/detail plus our own stable business codes, then map known
    // contract-creation refusals to honest 4xx responses.
    const businessCode = err instanceof Error ? err.message : "";
    const { sqlstate, detail } = safeDbErrorDetail(err);
    const knownBusiness = ["PAYMENT_BELOW_MINIMUM", "UNSUPPORTED_PAYMENT_MODE", "UNSUPPORTED_CONTRACT_CURRENCY", "OFFER_CONTRACT_CREATE_CONFLICT"].includes(businessCode);
    console.error("[offers/accept] failed", {
      sqlstate,
      business: knownBusiness ? businessCode : undefined,
      detail: detail || undefined,
    });
    if (businessCode === "PAYMENT_BELOW_MINIMUM") {
      return NextResponse.json(
        { error: "PAYMENT_BELOW_MINIMUM", message: "مبلغ این پیشنهاد کمتر از حداقل مبلغ مجاز برای ثبت قرارداد است" },
        { status: 422 }
      );
    }
    if (businessCode === "UNSUPPORTED_PAYMENT_MODE") {
      return NextResponse.json(
        { error: "UNSUPPORTED_PAYMENT_MODE", message: "روش پرداخت این خدمت در حال حاضر پشتیبانی نمی‌شود" },
        { status: 422 }
      );
    }
    if (businessCode === "UNSUPPORTED_CONTRACT_CURRENCY") {
      return NextResponse.json(
        { error: "UNSUPPORTED_CONTRACT_CURRENCY", message: "واحد پول این پیشنهاد با تنظیمات قرارداد سازگار نیست" },
        { status: 422 }
      );
    }
    // Unique-violation / serialization leftovers after the retry: a racing
    // accept/cancel won — report a clean conflict, not a server error.
    if (businessCode === "OFFER_CONTRACT_CREATE_CONFLICT" || sqlstate === "23505" || sqlstate === "40P01") {
      return NextResponse.json(
        { error: "REQUEST_STATE_CONFLICT", message: "وضعیت درخواست در حال تغییر است؛ لطفاً دوباره تلاش کنید" },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "ACCEPT_ERROR", message: "خطا در پذیرش پیشنهاد" },
      { status: 500 }
    );
  }
  });
}
