// ─── CONTRACT CANCELLATION (staged, evidence-preserving) ────────────────────
// Post-acceptance cancellation process for contracts (0138):
//   pre-start   → mutual request: either party asks with a reason, the
//                 counterpart agrees (contract+project cancelled), rejects,
//                 or the requester withdraws. Nothing is cancelled unilaterally.
//   in-progress → no unilateral cancel: the request escalates to a dispute
//                 (status + disputes row) so support decides with evidence.
//   post-declaration / any non-voided commission invoice → refused outright:
//                 cancellation can never be used to evade the commission
//                 obligation that crystallized at «تأیید پایان خدمت».

import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  bookings,
  contractCancellations,
  requests,
  serviceContracts,
  specialistProfiles,
} from "@/db/schema";
import { sql } from "drizzle-orm";
import type { DatabaseTransaction } from "@/db/rls-identity";

export type CancellationDb = typeof db | DatabaseTransaction;

export type CancellationStage =
  | "pre_start"
  | "in_progress"
  | "post_declaration"
  | "disputed"
  | "terminal"
  | "not_accepted";

const REQUEST_PRE_START = ["specialist_selected", "waiting_payment", "payment_confirmed", "contact_unlocked"];
const REQUEST_IN_PROGRESS = ["service_started"];
const REQUEST_POST_DECLARATION = ["service_completed", "customer_confirmed", "waiting_settlement", "settled"];
const BOOKING_PRE_START = ["pending", "confirmed", "payment_pending", "paid"];
const BOOKING_IN_PROGRESS = ["in_progress"];
const BOOKING_POST_DECLARATION = ["waiting_confirmation", "customer_confirmed", "completed"];

export function stageOfRequestStatus(status: string | null | undefined): CancellationStage {
  if (!status) return "not_accepted";
  if (REQUEST_PRE_START.includes(status)) return "pre_start";
  if (REQUEST_IN_PROGRESS.includes(status)) return "in_progress";
  if (REQUEST_POST_DECLARATION.includes(status)) return "post_declaration";
  if (status === "disputed") return "disputed";
  if (status === "cancelled") return "terminal";
  return "not_accepted"; // created / waiting_for_offers / offers_received
}

export function stageOfBookingStatus(status: string | null | undefined): CancellationStage {
  if (!status) return "not_accepted";
  if (BOOKING_PRE_START.includes(status)) return "pre_start";
  if (BOOKING_IN_PROGRESS.includes(status)) return "in_progress";
  if (BOOKING_POST_DECLARATION.includes(status)) return "post_declaration";
  if (status === "disputed") return "disputed";
  if (status === "cancelled" || status === "expired") return "terminal";
  return "not_accepted";
}

/**
 * Any non-voided commission invoice on the contract is an absolute bar:
 * cancelling afterwards must never erase or dodge the commission debt
 * (issued, overdue or already paid). Admin void remains the only release.
 *
 * commission_invoices RLS hides rows from the customer side, so the check
 * goes through the narrow participant-bound SECURITY DEFINER probe (0138)
 * which returns only the boolean.
 */
export async function contractHasCommissionObligation(
  connection: CancellationDb,
  contractId: string,
): Promise<boolean> {
  const result = await connection.execute(
    sql`SELECT public.karixo_contract_has_commission_obligation(${contractId}) AS has_obligation`,
  );
  const rows = (result as unknown as { rows?: Array<{ has_obligation?: boolean }> }).rows ?? [];
  return rows[0]?.has_obligation === true;
}

export interface CancellationContractContext {
  contract: typeof serviceContracts.$inferSelect;
  request: typeof requests.$inferSelect | null;
  booking: typeof bookings.$inferSelect | null;
  /** Specialist's platform user id (contract.specialistId is the PROFILE id). */
  specialistUserId: string;
  stage: CancellationStage;
}

export async function loadCancellationContext(
  connection: CancellationDb,
  contractId: string,
): Promise<CancellationContractContext | null> {
  const [contract] = await connection
    .select()
    .from(serviceContracts)
    .where(eq(serviceContracts.id, contractId))
    .limit(1);
  if (!contract) return null;
  const [specialist] = await connection
    .select({ userId: specialistProfiles.userId })
    .from(specialistProfiles)
    .where(eq(specialistProfiles.id, contract.specialistId))
    .limit(1);
  if (!specialist) return null;
  let request: typeof requests.$inferSelect | null = null;
  let booking: typeof bookings.$inferSelect | null = null;
  if (contract.requestId) {
    const [r] = await connection.select().from(requests).where(eq(requests.id, contract.requestId)).limit(1);
    request = r ?? null;
  }
  if (contract.bookingId) {
    const [b] = await connection.select().from(bookings).where(eq(bookings.id, contract.bookingId)).limit(1);
    booking = b ?? null;
  }
  const stage = request
    ? stageOfRequestStatus(request.status)
    : booking
      ? stageOfBookingStatus(booking.status)
      : "not_accepted";
  return { contract, request, booking, specialistUserId: specialist.userId, stage };
}

export function isCancellationParticipant(
  ctx: CancellationContractContext,
  userId: string,
): "client" | "specialist" | null {
  if (ctx.contract.customerUserId === userId) return "client";
  if (ctx.specialistUserId === userId) return "specialist";
  return null;
}

export function serializeCancellation(row: typeof contractCancellations.$inferSelect) {
  return {
    id: row.id,
    contractId: row.contractId,
    requestId: row.requestId,
    bookingId: row.bookingId,
    requestedByUserId: row.requestedByUserId,
    requestedByRole: row.requestedByRole,
    reason: row.reason,
    status: row.status,
    decidedByUserId: row.decidedByUserId,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const CANCELLATION_STAGE_MESSAGES: Record<CancellationStage, string> = {
  pre_start: "",
  in_progress: "خدمت آغاز شده است؛ لغو یک‌طرفه ممکن نیست و موضوع برای بررسی و تصمیم پشتیبانی به پرونده اختلاف ارجاع می‌شود.",
  post_declaration: "پایان خدمت اعلام شده و پرونده در مرحله نهایی است؛ لغو قرارداد ممکن نیست. در صورت نارضایتی، اختلاف را از مسیر ثبت اختلاف پیگیری کنید.",
  disputed: "برای این پروژه پرونده اختلاف باز است و لغو جداگانه ممکن نیست؛ نتیجه بررسی پشتیبانی تعیین‌کننده است.",
  terminal: "این قرارداد قبلاً به پایان رسیده یا لغو شده است.",
  not_accepted: "این قرارداد هنوز در مرحله پذیرش پیشنهاد است؛ پیش از پذیرش، لغو طبق قواعد معمول درخواست و پیشنهاد انجام می‌شود.",
};
