// ─── ACCOUNT DELETION CORE (shared: self-service + Super Admin) ─────────────
// One deletion pipeline, two authorized callers:
//   - self-service: the account owner (typed confirmation, own RLS identity)
//   - Super Admin:  platform super-admin enforcing account removal after
//                   step-up + recorded reason (admin RLS identity)
// Semantics are IDENTICAL for both: unresolved obligations block deletion
// (active/accepted projects, active bookings, open disputes, a pending
// contract-cancellation decision, unpaid issued/overdue commission), open
// pre-acceptance requests are cancelled and pending offers/invitations are
// withdrawn so nothing dangling can be accepted later, identity fields
// locked by the 0122 guards are anonymized ONLY through the signed RPC
// (self variant 0138 / admin variant 0140), sessions are revoked, personal
// contact data is anonymized or removed, and financial/contract/audit
// history rows are preserved untouched. Anonymizing the phone number frees
// it for re-registration; suspension (by contrast) never touches the phone,
// so a suspended account's number stays bound to that account.
import { createHash, randomUUID } from "crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { DatabaseTransaction } from "@/db/rls-identity";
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
import { signRlsDatabaseAction } from "@/db/rls-identity";

export const ACCOUNT_DELETION_CONFIRMATION_TEXT = "حذف حساب";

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

export type AccountDeletionOutcome =
  | "missing"
  | "completed"
  | "processing"
  | "commission_due"
  | "open_dispute"
  | "pending_cancellation"
  | "active_project";

export interface PerformAccountDeletionInput {
  userId: string;
  reason: string | null;
  /** Admin deletions record the acting super-admin; self-service leaves null. */
  processedBy?: string | null;
  /**
   * Which signed anonymize RPC may rewrite the locked identity fields:
   * "self" (0138, RLS caller must be the account itself) or "admin"
   * (0140, RLS caller must be an active super-admin).
   */
  anonymizeMode: "self" | "admin";
}

/**
 * Runs the full deletion pipeline inside the caller's transaction (the
 * caller binds the RLS identity: owner for self-service, acting super-admin
 * for admin deletion). Returns the outcome; HTTP mapping stays with routes.
 */
export async function performAccountDeletion(
  tx: DatabaseTransaction,
  input: PerformAccountDeletionInput,
): Promise<AccountDeletionOutcome> {
  const { userId, reason, processedBy = null, anonymizeMode } = input;

  const [locked] = await tx.select({ id: users.id, deletedAt: users.deletedAt }).from(users).where(eq(users.id, userId)).for("update").limit(1);
  if (!locked) return "missing";
  if (locked.deletedAt) return "completed";

  const [existingDeletion] = await tx
    .select({ id: accountDeletions.id, status: accountDeletions.status })
    .from(accountDeletions)
    .where(eq(accountDeletions.userId, userId))
    .limit(1);

  if (existingDeletion?.status === "processing") return "processing";
  if (existingDeletion?.status === "completed") return "completed";

  const [spec] = await tx
    .select({ id: specialistProfiles.id })
    .from(specialistProfiles)
    .where(eq(specialistProfiles.userId, userId))
    .limit(1);

  // ── Unresolved obligations block deletion ──────────────────────────────
  if (spec) {
    const [dueInvoice] = await tx
      .select({ id: commissionInvoices.id })
      .from(commissionInvoices)
      .where(and(
        eq(commissionInvoices.specialistId, spec.id),
        inArray(commissionInvoices.status, ["issued", "overdue"] as never[]),
      ))
      .limit(1);
    if (dueInvoice) return "commission_due";
  }

  const [openDispute] = await tx
    .select({ id: disputes.id })
    .from(disputes)
    .where(and(eq(disputes.filedById, userId), sql`${disputes.status} <> 'closed'`))
    .limit(1);
  if (openDispute) return "open_dispute";

  const [pendingCancellation] = await tx
    .select({ id: contractCancellations.id })
    .from(contractCancellations)
    .where(and(
      sql`(${contractCancellations.customerUserId} = ${userId} or ${contractCancellations.specialistUserId} = ${userId})`,
      eq(contractCancellations.status, "pending"),
    ))
    .limit(1);
  if (pendingCancellation) return "pending_cancellation";

  const [activeRequest] = await tx
    .select({ id: requests.id })
    .from(requests)
    .where(and(eq(requests.userId, userId), inArray(requests.status, [...ACTIVE_REQUEST_STATUSES] as never[])))
    .limit(1);
  if (activeRequest) return "active_project";

  const [activeBooking] = await tx
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.userId, userId), inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES] as never[])))
    .limit(1);
  if (activeBooking) return "active_project";

  if (spec) {
    const [activeAsSpecialist] = await tx
      .select({ id: requests.id })
      .from(requests)
      .where(and(eq(requests.selectedSpecialistId, spec.id), inArray(requests.status, [...ACTIVE_REQUEST_STATUSES] as never[])))
      .limit(1);
    if (activeAsSpecialist) return "active_project";

    const [activeSpecialistBooking] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(eq(bookings.specialistId, spec.id), inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES] as never[])))
      .limit(1);
    if (activeSpecialistBooking) return "active_project";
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
      ...(processedBy ? { processedBy } : {}),
    });
  } else {
    await tx
      .update(accountDeletions)
      .set({ status: "processing", ...(processedBy ? { processedBy } : {}) })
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
  if (anonymizeMode === "self") {
    const signature = signRlsDatabaseAction(
      `karixo.account.deletion.anonymize.v1|${xid}|${nonce}|${userId}|${specialistIdForProof}`,
    );
    await tx.execute(sql`
      SELECT public.karixo_account_deletion_anonymize(
        ${userId}, ${spec?.id ?? null}, ${xid}::bigint, ${nonce}::uuid, ${signature})
    `);
  } else {
    const signature = signRlsDatabaseAction(
      `karixo.account.deletion.anonymize.admin.v1|${xid}|${nonce}|${userId}|${specialistIdForProof}`,
    );
    await tx.execute(sql`
      SELECT public.karixo_account_deletion_anonymize_admin(
        ${userId}, ${spec?.id ?? null}, ${xid}::bigint, ${nonce}::uuid, ${signature})
    `);
  }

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

  return "completed";
}
