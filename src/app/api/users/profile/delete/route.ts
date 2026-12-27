import { NextRequest, NextResponse } from "next/server";
import { createHash, randomUUID } from "crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  sessions,
  clientProfiles,
  specialistProfiles,
  notifications,
  favorites,
  accountDeletions,
  requests,
  bookings,
  offers,
  specialistInvitations,
  specialistBankCards,
  specialistPortfolio,
  specialistPersonnelPhotos,
  verificationDocuments,
  commissionInvoices,
  contractCancellations,
  disputes,
} from "@/db/schema";
import { requireCallerUser } from "@/app/api/_lib/slice";
import { logActivity } from "@/app/api/_lib/activity";
import { signRlsDatabaseAction, withRlsUserTransaction } from "@/db/rls-identity";

// ─── ACCOUNT DELETION ───────────────────────────────────────────────────────
// Real, usable deletion for clients and specialists:
//   - explicit typed confirmation is required server-side ("حذف حساب")
//   - blocked while obligations are unresolved: active/accepted projects
//     (including the v2 `specialist_selected` state), active bookings, open
//     disputes, a pending contract-cancellation decision, or an unpaid
//     (issued/overdue) commission invoice — deletion can never evade them
//   - open own requests are cancelled, the specialist's pending offers and
//     invitations are withdrawn, so nothing dangling can be accepted later
//   - the identity fields locked by the 0122 immutability guards are nulled
//     ONLY through the signed karixo_account_deletion_anonymize RPC (0138),
//     which requires the account to already be marked deleted
//   - financial/contract/audit history is preserved (rows stay, FKs intact);
//     personal contact data is anonymized or removed, sessions revoked
//   - best-effort PII cleanup (bank cards, portfolio, personnel photos,
//     verification documents) runs under savepoints so a column-grant
//     boundary on an auxiliary table can never abort the core deletion

const CONFIRMATION_TEXT = "حذف حساب";

const ACTIVE_REQUEST_STATUSES = [
  "specialist_selected",
  "waiting_payment",
  "payment_confirmed",
  "contact_unlocked",
  "service_started",
  "service_completed",
  "customer_confirmed",
  "waiting_settlement",
  "disputed",
] as const;

const ACTIVE_BOOKING_STATUSES = [
  "pending",
  "confirmed",
  "payment_pending",
  "paid",
  "in_progress",
  "waiting_confirmation",
  "customer_confirmed",
  "waiting_settlement",
  "disputed",
] as const;

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json().catch(() => ({}));
    const reason = body?.reason ? String(body.reason).trim().slice(0, 500) : null;
    // Typed intent is verified HERE, not only in the UI: a bare authenticated
    // POST (or a stray fetch) must never delete an account.
    if (body?.confirmation !== CONFIRMATION_TEXT) {
      return NextResponse.json(
        { error: "CONFIRMATION_REQUIRED", message: "برای حذف حساب، عبارت تأیید را دقیق وارد کنید" },
        { status: 400 },
      );
    }
    const userId = auth.callerUser.user.id;

    const result = await withRlsUserTransaction(db, { kind: "user", subject: userId }, async (tx) => {
      const [locked] = await tx.select({ id: users.id, deletedAt: users.deletedAt }).from(users).where(eq(users.id, userId)).for("update").limit(1);
      if (!locked) {
        return { status: "missing" as const };
      }
      if (locked.deletedAt) {
        return { status: "completed" as const };
      }

      const [existingDeletion] = await tx
        .select({ id: accountDeletions.id, status: accountDeletions.status })
        .from(accountDeletions)
        .where(eq(accountDeletions.userId, userId))
        .limit(1);

      if (existingDeletion?.status === "processing") {
        return { status: "processing" as const };
      }
      if (existingDeletion?.status === "completed") {
        return { status: "completed" as const };
      }

      const [spec] = await tx
        .select({ id: specialistProfiles.id })
        .from(specialistProfiles)
        .where(eq(specialistProfiles.userId, userId))
        .limit(1);

      // ── Unresolved obligations block deletion ──────────────────────────
      if (spec) {
        const [dueInvoice] = await tx
          .select({ id: commissionInvoices.id })
          .from(commissionInvoices)
          .where(and(
            eq(commissionInvoices.specialistId, spec.id),
            inArray(commissionInvoices.status, ["issued", "overdue"] as never[]),
          ))
          .limit(1);
        if (dueInvoice) return { status: "commission_due" as const };
      }

      const [openDispute] = await tx
        .select({ id: disputes.id })
        .from(disputes)
        .where(and(eq(disputes.filedById, userId), sql`${disputes.status} <> 'closed'`))
        .limit(1);
      if (openDispute) return { status: "open_dispute" as const };

      const [pendingCancellation] = await tx
        .select({ id: contractCancellations.id })
        .from(contractCancellations)
        .where(and(
          sql`(${contractCancellations.customerUserId} = ${userId} or ${contractCancellations.specialistUserId} = ${userId})`,
          eq(contractCancellations.status, "pending"),
        ))
        .limit(1);
      if (pendingCancellation) return { status: "pending_cancellation" as const };

      const [activeRequest] = await tx
        .select({ id: requests.id })
        .from(requests)
        .where(and(eq(requests.userId, userId), inArray(requests.status, [...ACTIVE_REQUEST_STATUSES] as never[])))
        .limit(1);
      if (activeRequest) return { status: "active_project" as const };

      const [activeBooking] = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(eq(bookings.userId, userId), inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES] as never[])))
        .limit(1);
      if (activeBooking) return { status: "active_project" as const };

      if (spec) {
        const [activeAsSpecialist] = await tx
          .select({ id: requests.id })
          .from(requests)
          .where(and(eq(requests.selectedSpecialistId, spec.id), inArray(requests.status, [...ACTIVE_REQUEST_STATUSES] as never[])))
          .limit(1);
        if (activeAsSpecialist) return { status: "active_project" as const };

        const [activeSpecialistBooking] = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(and(eq(bookings.specialistId, spec.id), inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES] as never[])))
          .limit(1);
        if (activeSpecialistBooking) return { status: "active_project" as const };
      }

      // ── Determine open items so nothing dangling survives the account ──
      // Own unpublished/open requests are cancelled.
      await tx.update(requests)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(and(
          eq(requests.userId, userId),
          inArray(requests.status, ["created", "waiting_for_offers", "offers_received"] as never[]),
        ));
      if (spec) {
        // The specialist's pending offers can never be accepted afterwards.
        await tx.update(offers)
          .set({ status: "withdrawn", updatedAt: new Date() })
          .where(and(eq(offers.specialistId, spec.id), eq(offers.status, "pending")));
      }
      // Invitations in flight (either direction) are withdrawn.
      await tx.update(specialistInvitations)
        .set({ status: "withdrawn", updatedAt: new Date() })
        .where(and(
          sql`(${specialistInvitations.customerUserId} = ${userId} or ${specialistInvitations.specialistUserId} = ${userId})`,
          inArray(specialistInvitations.status, ["pending", "viewed"] as never[]),
        ));

      if (!existingDeletion) {
        await tx.insert(accountDeletions).values({
          userId,
          reason,
          status: "processing",
        });
      } else {
        await tx
          .update(accountDeletions)
          .set({ status: "processing" })
          .where(eq(accountDeletions.userId, userId));
      }

      const now = new Date();
      const phoneHash = createHash("sha256").update(userId).digest("hex").slice(0, 14);
      const anonymizedPhone = `d${phoneHash}`;

      // Mark deleted FIRST (names intentionally untouched here): the signed
      // anonymize RPC below requires deleted_at and is the only path allowed
      // to rewrite the lifetime-locked identity fields (0122 guards).
      await tx
        .update(users)
        .set({
          email: null,
          username: null,
          avatarUrl: null,
          phone: anonymizedPhone.slice(0, 15),
          isActive: false,
          deletedAt: now,
          updatedAt: now,
        })
        .where(eq(users.id, userId));

      const xidResult = await tx.execute(sql`SELECT txid_current()::text AS xid`);
      const xid = (xidResult as unknown as { rows: Array<{ xid: string }> }).rows[0]?.xid;
      if (!xid) throw new Error("Unable to bind deletion anonymize proof to the active transaction");
      const nonce = randomUUID();
      const specialistIdForProof = spec?.id ?? "";
      const signature = signRlsDatabaseAction(
        `karixo.account.deletion.anonymize.v1|${xid}|${nonce}|${userId}|${specialistIdForProof}`,
      );
      await tx.execute(sql`
        SELECT public.karixo_account_deletion_anonymize(
          ${userId}, ${spec?.id ?? null}, ${xid}::bigint, ${nonce}::uuid, ${signature})
      `);

      await tx.update(sessions).set({ revokedAt: now }).where(eq(sessions.userId, userId));
      await tx.delete(notifications).where(eq(notifications.userId, userId));
      await tx.delete(favorites).where(eq(favorites.userId, userId));

      await tx
        .update(clientProfiles)
        .set({
          nationalCode: null,
          birthDate: null,
          address: null,
          postalCode: null,
          updatedAt: now,
        })
        .where(eq(clientProfiles.userId, userId));

      if (spec) {
        // Public profile is withdrawn from the marketplace and its free-text
        // history cleared; counters/history rows stay for audit.
        await tx.update(specialistProfiles)
          .set({ bio: null, workHistory: [], isAvailable: false, updatedAt: now })
          .where(eq(specialistProfiles.userId, userId));

        // Best-effort PII cleanup under savepoints: auxiliary tables have
        // narrower runtime grants, and a grant boundary there must never
        // abort the core deletion (the account is already anonymized and
        // revoked; unreachable rows carry no login path back in).
        const auxCleanups: Array<() => Promise<unknown>> = [
          () => tx.delete(specialistBankCards).where(eq(specialistBankCards.specialistId, spec.id)),
          () => tx.delete(specialistPortfolio).where(eq(specialistPortfolio.specialistId, spec.id)),
          () => tx.delete(specialistPersonnelPhotos).where(eq(specialistPersonnelPhotos.specialistId, spec.id)),
          () => tx.delete(verificationDocuments).where(eq(verificationDocuments.specialistId, spec.id)),
        ];
        for (const cleanup of auxCleanups) {
          await tx.execute(sql`SAVEPOINT account_deletion_aux`);
          try {
            await cleanup();
            await tx.execute(sql`RELEASE SAVEPOINT account_deletion_aux`);
          } catch {
            await tx.execute(sql`ROLLBACK TO SAVEPOINT account_deletion_aux`);
          }
        }
      }

      await tx
        .update(accountDeletions)
        .set({ status: "completed", processedAt: now })
        .where(eq(accountDeletions.userId, userId));

      return { status: "completed" as const };
    });

    if (result.status === "active_project") {
      return NextResponse.json(
        {
          error: "ACTIVE_PROJECT",
          message:
            "شما پروژه فعال یا قراردادی در جریان دارید. لطفاً ابتدا پروژه‌های فعال را تکمیل یا طبق قرارداد لغو کنید؛ سپس حذف حساب ممکن است.",
        },
        { status: 409 }
      );
    }
    if (result.status === "commission_due") {
      return NextResponse.json(
        {
          error: "COMMISSION_DUE",
          message:
            "کمیسیون پرداخت‌نشده دارید و تا تعیین تکلیف آن حذف حساب ممکن نیست. پس از پرداخت کمیسیون از صفحه کمیسیون، می‌توانید حساب را حذف کنید.",
        },
        { status: 409 }
      );
    }
    if (result.status === "open_dispute") {
      return NextResponse.json(
        {
          error: "OPEN_DISPUTE",
          message:
            "اختلاف بازی در پشتیبانی دارید. پس از بسته‌شدن پرونده اختلاف، حذف حساب ممکن است.",
        },
        { status: 409 }
      );
    }
    if (result.status === "pending_cancellation") {
      return NextResponse.json(
        {
          error: "PENDING_CANCELLATION",
          message:
            "درخواست لغو قرارداد در جریان تصمیم‌گیری دارید. ابتدا نتیجه آن را مشخص کنید؛ سپس حذف حساب ممکن است.",
        },
        { status: 409 }
      );
    }

    if (result.status === "processing") {
      return NextResponse.json({
        success: true,
        message: "درخواست حذف حساب شما در حال پردازش است.",
        data: { status: "processing" },
      });
    }

    await logActivity({
      userId,
      action: "account_deleted",
      entityType: "user",
      entityId: userId,
      metadata: { reason },
    });

    const response = NextResponse.json({
      success: true,
      message:
        "حساب شما با موفقیت حذف شد. اطلاعات مالی طبق مقررات نگهداری می‌شود. امیدواریم دوباره شما را ببینیم.",
      data: { status: "completed" },
    });
    response.cookies.set("karixo_session", "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (err) {
    console.error("[account-deletion] Error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "DELETION_ERROR", message: "خطا در حذف حساب" },
      { status: 500 }
    );
  }
}
