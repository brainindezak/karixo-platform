import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  bookings,
  contractCancellations,
  requests,
} from "@/db/schema";
import { withCallerUser } from "../../../../_lib/slice";
import { archiveConversationForCompletion } from "../../../../_lib/chat-archive";
import { createNotification } from "../../../../_lib/notify";
import { logActivity } from "../../../../_lib/activity";
import {
  CANCELLATION_STAGE_MESSAGES,
  contractHasCommissionObligation,
  isCancellationParticipant,
  loadCancellationContext,
  serializeCancellation,
} from "../../../../_lib/contract-cancellation";

// ─── CANCELLATION DECISION ──────────────────────────────────────────────────
// PATCH { action: "agree" | "reject" | "withdraw", note? }
//   agree    — the COUNTERPART accepts: contract + project are cancelled
//              together, atomically, after re-checking the commission guard
//              and that the project is still pre-start.
//   reject   — the counterpart refuses; the project continues untouched.
//   withdraw — the requester takes the request back.
// Every decision is written to the same evidence row (decided_by/at/note).

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ contractId: string; cancellationId: string }> },
) {
  return withCallerUser(req, async (auth) => {
    const { contractId, cancellationId } = await params;
    const userId = auth.callerUser.user.id;
    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    if (action !== "agree" && action !== "reject" && action !== "withdraw") {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "عملیات تصمیم معتبر نیست" },
        { status: 400 },
      );
    }
    const note = typeof body?.note === "string" ? body.note.trim().slice(0, 1000) : null;

    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${contractId}))`);
      const [locked] = await tx
        .select()
        .from(contractCancellations)
        .where(and(eq(contractCancellations.id, cancellationId), eq(contractCancellations.contractId, contractId)))
        .for("update")
        .limit(1);
      if (!locked) return { kind: "not_found" as const };
      if (locked.status !== "pending") return { kind: "not_pending" as const };

      const ctx = await loadCancellationContext(tx, contractId);
      if (!ctx) return { kind: "not_found" as const };
      const myRole = isCancellationParticipant(ctx, userId);
      if (!myRole) return { kind: "forbidden" as const };
      const isRequester = locked.requestedByUserId === userId;

      if (action === "withdraw" && !isRequester) return { kind: "forbidden" as const };
      if ((action === "agree" || action === "reject") && isRequester) return { kind: "forbidden" as const };

      const now = new Date();
      const counterpartId = isRequester ? locked.specialistUserId === userId ? locked.customerUserId : locked.specialistUserId
        : locked.requestedByUserId;
      const counterpartRole = myRole === "client" ? "specialist" : "client";
      const link = counterpartRole === "specialist"
        ? "/specialist/projects"
        : ctx.request ? `/client/requests/${ctx.request.id}` : "/client/bookings";

      if (action === "reject") {
        const [row] = await tx.update(contractCancellations)
          .set({ status: "rejected", decidedByUserId: userId, decidedAt: now, decisionNote: note, updatedAt: now })
          .where(eq(contractCancellations.id, cancellationId))
          .returning();
        await createNotification({
          userId: counterpartId, actorUserId: userId, operation: "request_lifecycle", type: "request",
          title: "درخواست لغو قرارداد رد شد",
          body: "طرف مقابل درخواست لغو قرارداد را نپذیرفت و همکاری طبق قرارداد ادامه دارد.",
          link,
        }, tx);
        return { kind: "decided" as const, row: serializeCancellation(row), status: "rejected" as const };
      }

      if (action === "withdraw") {
        const [row] = await tx.update(contractCancellations)
          .set({ status: "withdrawn", decidedByUserId: userId, decidedAt: now, decisionNote: note, updatedAt: now })
          .where(eq(contractCancellations.id, cancellationId))
          .returning();
        await createNotification({
          userId: counterpartId, actorUserId: userId, operation: "request_lifecycle", type: "request",
          title: "درخواست لغو قرارداد پس گرفته شد",
          body: "درخواست لغو قرارداد توسط درخواست‌دهنده پس گرفته شد و قرارداد به قوت خود باقی است.",
          link,
        }, tx);
        return { kind: "decided" as const, row: serializeCancellation(row), status: "withdrawn" as const };
      }

      // agree — re-verify both hard guards at decision time.
      if (await contractHasCommissionObligation(tx, contractId)) {
        return { kind: "commission_obligation" as const };
      }
      if (ctx.stage !== "pre_start") {
        return { kind: "stage_changed" as const, stage: ctx.stage };
      }
      const [row] = await tx.update(contractCancellations)
        .set({ status: "cancelled", decidedByUserId: userId, decidedAt: now, decisionNote: note, updatedAt: now })
        .where(eq(contractCancellations.id, cancellationId))
        .returning();
      // Note: service_contracts.status is not a lifecycle field in this
      // codebase (contracts stay "active"; lifecycle lives on the request /
      // booking row, and runtime RLS grants no contract UPDATE). The
      // cancellation record plus the project-row transition below carry the
      // cancelled state authoritatively — same pattern as settlement.
      if (ctx.request) {
        await tx.update(requests)
          .set({ status: "cancelled", updatedAt: now })
          .where(eq(requests.id, ctx.request.id));
      } else if (ctx.booking) {
        await tx.update(bookings)
          .set({ status: "cancelled", cancelledAt: now, cancellationReason: locked.reason, updatedAt: now })
          .where(eq(bookings.id, ctx.booking.id));
      }
      // Definitive cancellation finalizes the project: archive its
      // conversation(s) for both parties in the same transaction (0139;
      // deferred while a dispute is open, history preserved for staff).
      await archiveConversationForCompletion(tx, {
        requestId: ctx.request?.id ?? null,
        bookingId: ctx.booking?.id ?? null,
        contractId,
        reason: "contract_cancelled",
      });
      await createNotification({
        userId: counterpartId, actorUserId: userId, operation: "request_lifecycle", type: "request",
        title: "قرارداد با توافق دو طرف لغو شد",
        body: "لغو قرارداد با توافق طرفین ثبت شد و پروژه پایان‌یافته تلقی می‌شود.",
        link,
      }, tx);
      return { kind: "decided" as const, row: serializeCancellation(row), status: "cancelled" as const };
    });

    switch (outcome.kind) {
      case "not_found":
        return NextResponse.json({ error: "NOT_FOUND", message: "درخواست لغو یافت نشد" }, { status: 404 });
      case "not_pending":
        return NextResponse.json({ error: "ALREADY_DECIDED", message: "این درخواست لغو قبلاً تصمیم‌گیری شده است" }, { status: 409 });
      case "forbidden":
        return NextResponse.json({ error: "FORBIDDEN", message: "شما اجازه تصمیم‌گیری درباره این درخواست لغو را ندارید" }, { status: 403 });
      case "commission_obligation":
        return NextResponse.json({
          error: "COMMISSION_OBLIGATION_ACTIVE",
          message: "برای این قرارداد تعهد کمیسیون ثبت شده است؛ لغو نمی‌تواند آن را از بین ببرد.",
        }, { status: 409 });
      case "stage_changed":
        return NextResponse.json({
          error: "CANCELLATION_NOT_AVAILABLE",
          message: CANCELLATION_STAGE_MESSAGES[outcome.stage] || "وضعیت پروژه تغییر کرده و لغو توافقی دیگر ممکن نیست",
        }, { status: 409 });
      case "decided":
        await logActivity({ userId, action: `contract_cancellation_${outcome.status}`, entityType: "contract_cancellation", entityId: outcome.row.id });
        return NextResponse.json({
          success: true,
          message: outcome.status === "cancelled"
            ? "قرارداد با توافق دو طرف لغو شد"
            : outcome.status === "rejected"
              ? "درخواست لغو رد شد و قرارداد ادامه دارد"
              : "درخواست لغو پس گرفته شد",
          data: { cancellation: outcome.row, status: outcome.status },
        });
    }
  });
}
