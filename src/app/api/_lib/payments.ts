// ─── KARIXO PAYMENTS DB SLICE HELPERS ──────────────────────────────────────
// Financial persistence layer for the payment → ledger → wallet slice.
//
// Rules enforced here (never in client code):
//   - amount is ALWAYS derived from the persisted accepted offer
//   - payment/ledger/wallet mutations happen inside ONE DB transaction
//   - confirmation is idempotent: repeated/parallel confirms produce exactly
//     one ledger entry and one escrow record (gateway_ref unique constraint
//     is the DB-level backstop)
//   - wallet balances are only mutated server-side, paired with a ledger row

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  payments,
  transactions,
  escrows,
  offers,
  requests,
  clientProfiles,
  specialistProfiles,
  feePolicies,
  serviceOrders,
  transactionEntries,
  paymentAttempts,
} from "@/db/schema";
import type { CallerUser } from "./slice";
import { createNotification } from "./notify";
import { logActivity } from "./activity";
import { walletService } from "@/services/wallet/wallet-service";
import { calculateFees } from "@/core/finance/fee-engine";

export interface PaymentOutput {
  id: string;
  requestId: string;
  userId: string;
  amount: number;
  commissionAmount: number;
  settlementAmount: number;
  status: string;
  gatewayRef: string | null;
  paidAt: string | null;
  createdAt: string;
}

function serializePayment(p: typeof payments.$inferSelect): PaymentOutput {
  return {
    id: p.id,
    requestId: p.requestId,
    userId: p.userId,
    amount: Number(p.amount),
    commissionAmount: Number(p.commissionAmount),
    settlementAmount: Number(p.settlementAmount),
    status: p.status,
    gatewayRef: p.gatewayRef,
    paidAt: p.paidAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  };
}

/** Compatibility export; authoritative rates now come from fee_policies. */
export const COMMISSION_RATE = 0.1;

/**
 * Creates a payment record for a request.
 * - the caller must own the request
 * - the request must have a selected offer (specialist_selected)
 * - the amount is derived from the accepted offer's price — a client-supplied
 *   amount is never stored
 */
export async function createPaymentForRequest(
  callerUser: CallerUser,
  requestId: string,
  idempotencyKey: string
): Promise<
  | { ok: true; payment: PaymentOutput; gatewayUrl: string }
  | { ok: false; status: number; error: string; message: string }
> {
  if (!idempotencyKey || idempotencyKey.length > 255) {
    return { ok: false, status: 400, error: "IDEMPOTENCY_KEY_REQUIRED", message: "شناسه یکتای پرداخت الزامی است" };
  }
  const [existingAttempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.idempotencyKey, idempotencyKey)).limit(1);
  if (existingAttempt) {
    const [existingPayment] = await db.select().from(payments).where(eq(payments.id, existingAttempt.paymentId)).limit(1);
    if (existingPayment) return { ok: true, payment: serializePayment(existingPayment), gatewayUrl: `/payment-gateway?txn=${existingPayment.id}` };
  }
  const [request] = await db
    .select()
    .from(requests)
    .where(eq(requests.id, requestId))
    .limit(1);
  if (!request) {
    return { ok: false, status: 404, error: "NOT_FOUND", message: "درخواست یافت نشد" };
  }

  // Ownership: only the request owner may create a payment.
  const isStaff = ["admin", "super_admin"].includes(callerUser.user.role);
  if (!isStaff && request.userId !== callerUser.user.id) {
    return { ok: false, status: 403, error: "FORBIDDEN", message: "این درخواست متعلق به شما نیست" };
  }

  // The request must have reached specialist_selected with an accepted offer.
  if (request.status !== "specialist_selected" || !request.selectedOfferId) {
    return {
      ok: false,
      status: 409,
      error: "REQUEST_STATE_CONFLICT",
      message: "پیش از پرداخت باید متخصص انتخاب شده باشد",
    };
  }

  const [offer] = await db
    .select()
    .from(offers)
    .where(eq(offers.id, request.selectedOfferId))
    .limit(1);
  if (!offer || offer.status !== "accepted") {
    return {
      ok: false,
      status: 409,
      error: "OFFER_NOT_ACCEPTED",
      message: "پیشنهاد پذیرفته‌شده‌ای برای این درخواست یافت نشد",
    };
  }

  // Server-derived amount — never trust a client amount. The policy is loaded
  // from the immutable versioned table; no fee is calculated from request data.
  const [order] = await db.select().from(serviceOrders).where(eq(serviceOrders.offerId, offer.id)).limit(1);
  const [feePolicy] = await db.select().from(feePolicies).where(eq(feePolicies.version, order?.feePolicyVersion ?? 1)).limit(1);
  if (!order || !feePolicy) {
    return { ok: false, status: 409, error: "SERVICE_ORDER_REQUIRED", message: "قرارداد مالی این پیشنهاد آماده نیست" };
  }
  const amount = Number(order.amountMinor);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return { ok: false, status: 422, error: "INVALID_CONTRACT_AMOUNT", message: "مبلغ قرارداد معتبر نیست" };
  }
  const fee = calculateFees(order.amountMinor, {
    version: feePolicy.version, currency: feePolicy.currency,
    customerRateMinor: BigInt(0), specialistRateMinor: BigInt(0),
    platformRateBps: feePolicy.specialistRateBps,
    minimumFeeMinor: feePolicy.minimumFeeMinor, maximumFeeMinor: feePolicy.maximumFeeMinor,
  });
  const commissionAmount = Number(fee.specialistFeeMinor);
  const settlementAmount = Number(fee.specialistNetMinor);

  // A timestamp alone collides under concurrent requests; payment IDs must be
  // unique before the database is reached as well as at the database boundary.
  const id = `pay_${crypto.randomUUID()}`;
  try {
    const payment = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(payments)
        .values({
          id,
          requestId: request.id,
          serviceOrderId: order.id,
          userId: callerUser.user.id,
          amount: amount.toFixed(2),
          commissionAmount: commissionAmount.toFixed(2),
          settlementAmount: settlementAmount.toFixed(2),
          status: "created",
        })
        .returning();
      await tx.insert(paymentAttempts).values({
        paymentId: created.id, idempotencyKey, provider: process.env.PAYMENT_GATEWAY || "configured",
        amountMinor: BigInt(amount), currency: feePolicy.currency, status: "created",
      });
      return created;
    });

    return {
      ok: true,
      payment: serializePayment(payment),
      gatewayUrl: `/payment-gateway?txn=${id}&amount=${amount}&request=${request.id}`,
    };
  } catch {
    return {
      ok: false,
      status: 500,
      error: "PAYMENT_ERROR",
      message: "خطا در ایجاد پرداخت",
    };
  }
}

/**
 * Confirms a payment (mock gateway success) and atomically:
 *  1. locks the payment + request rows
 *  2. re-validates ownership and request state
 *  3. marks the payment paid (idempotent — an already-paid payment returns ok)
 *  4. inserts ONE ledger transaction
 *  5. creates the escrow record
 *  6. credits the specialist wallet (locked balance = held in escrow)
 *  7. advances the request to payment_confirmed
 * Any failure rolls back everything.
 */
export async function confirmPaymentForRequest(
  callerUser: CallerUser,
  paymentId: string,
  gatewayRef: string
): Promise<
  | {
      ok: true;
      idempotent: boolean;
      message: string;
      payment: PaymentOutput;
      specialistUserId?: string | null;
      requestId?: string;
      requestTitle?: string | null;
    }
  | { ok: false; status: number; error: string; message: string }
> {
  try {
    return await db.transaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, paymentId))
        .for("update")
        .limit(1);
      if (!payment) {
        return { ok: false, status: 404, error: "NOT_FOUND", message: "پرداخت یافت نشد" };
      }

      // Ownership: only the paying customer (or staff) may confirm.
      const isStaff = ["admin", "super_admin"].includes(callerUser.user.role);
      if (!isStaff && payment.userId !== callerUser.user.id) {
        return { ok: false, status: 403, error: "FORBIDDEN", message: "این پرداخت متعلق به شما نیست" };
      }

      // Idempotent path: an already-confirmed payment is a no-op success.
      if (payment.status === "paid") {
        return {
          ok: true,
          idempotent: true,
          message: "این پرداخت قبلاً تایید شده است",
          payment: serializePayment(payment),
          specialistUserId: null,
          requestId: payment.requestId,
          requestTitle: null,
        };
      }
      if (payment.status !== "created") {
        return {
          ok: false,
          status: 409,
          error: "PAYMENT_STATE_CONFLICT",
          message: "وضعیت پرداخت اجازه تایید را نمی‌دهد",
        };
      }

      const [request] = await tx
        .select()
        .from(requests)
        .where(eq(requests.id, payment.requestId))
        .for("update")
        .limit(1);
      if (!request) {
        return { ok: false, status: 404, error: "NOT_FOUND", message: "درخواست یافت نشد" };
      }
      if (request.status !== "specialist_selected" && request.status !== "waiting_payment") {
        return {
          ok: false,
          status: 409,
          error: "REQUEST_STATE_CONFLICT",
          message: "وضعیت درخواست اجازه تایید پرداخت را نمی‌دهد",
        };
      }

      // The gateway ref must be unique — the DB constraint backstops races.
      if (payment.gatewayRef && payment.gatewayRef !== gatewayRef) {
        return {
          ok: false,
          status: 409,
          error: "PAYMENT_CONFLICT",
          message: "این پرداخت با ارجاع دیگری تایید شده است",
        };
      }

      const now = new Date();
      await tx
        .update(payments)
        .set({ status: "paid", gatewayRef, paidAt: now, updatedAt: now })
        .where(eq(payments.id, paymentId));

      // Ledger entry (append-only semantics: one payment → one ledger row).
      const [txn] = await tx
        .insert(transactions)
        .values({
          userId: payment.userId,
          requestId: payment.requestId,
          offerId: request.selectedOfferId,
          paymentId: payment.id,
          amount: payment.amount,
          commissionAmount: payment.commissionAmount,
          settlementAmount: payment.settlementAmount,
          type: "payment",
          method: "online_gateway",
          status: "paid",
          gatewayRef,
          paidAt: now,
          description: "پرداخت امن صندوق امانت",
        })
        .returning();

      // Append the event to the immutable ledger. Aggregate transaction rows
      // remain for compatibility, while entries are the audit authority.
      await tx.insert(transactionEntries).values({
        transactionId: txn.id,
        serviceOrderId: payment.serviceOrderId,
        actorId: callerUser.user.id,
        entryType: "payment_succeeded",
        amountMinor: BigInt(Math.trunc(Number(payment.amount))),
        currency: "IRR",
        direction: "in",
        reference: `payment:${payment.id}:succeeded`,
        providerReference: gatewayRef,
        status: "posted",
        metadata: { paymentId: payment.id },
      });

      // Escrow record — funds are held until service completion.
      const [clientProfile] = await tx
        .select({ id: clientProfiles.id })
        .from(clientProfiles)
        .where(eq(clientProfiles.userId, payment.userId))
        .limit(1);
      // selectedSpecialistId stores the specialist PROFILE id (e.g. spc_001);
      // resolve the profile (and its owning user) by profile id.
      const [specialistProfile] = await tx
        .select({ id: specialistProfiles.id, userId: specialistProfiles.userId })
        .from(specialistProfiles)
        .where(eq(specialistProfiles.id, request.selectedSpecialistId ?? ""))
        .limit(1);

      if (clientProfile && specialistProfile) {
        await tx
          .insert(escrows)
          .values({
            transactionId: txn.id,
            requestId: payment.requestId,
            clientId: clientProfile.id,
            specialistId: specialistProfile.id,
            amount: payment.amount,
            commissionRate: String(COMMISSION_RATE * 100),
            commissionAmount: payment.commissionAmount,
            settlementAmount: payment.settlementAmount,
            status: "held_in_escrow",
          })
          .onConflictDoNothing();
      }

      // Wallet: credit the specialist's locked balance (held in escrow) via
      // the wallet service — no direct SQL in the payment layer.
      if (specialistProfile) {
        await walletService.creditLocked(specialistProfile.userId, Number(payment.settlementAmount), tx as never);
      }

      // Request workflow state.
      await tx
        .update(requests)
        .set({ status: "payment_confirmed", updatedAt: now })
        .where(eq(requests.id, payment.requestId));

      const [fresh] = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, paymentId))
        .limit(1);

      return {
        ok: true,
        idempotent: false,
        message: "پرداخت با موفقیت تایید شد. اطلاعات تماس متخصص اکنون قابل مشاهده است.",
        payment: serializePayment(fresh),
        specialistUserId: specialistProfile?.userId ?? null,
        requestTitle: request.title,
      };
    });
  } catch (err) {
    // 23505 on idx_payments_gateway_ref_unique = a parallel confirm won.
    const dbErr = err as { code?: string; cause?: { code?: string } };
    if (dbErr.code === "23505" || dbErr.cause?.code === "23505") {
      const [payment] = await db
        .select()
        .from(payments)
        .where(eq(payments.id, paymentId))
        .limit(1);
      if (payment && payment.status === "paid") {
        return {
          ok: true,
          idempotent: true,
          message: "این پرداخت قبلاً تایید شده است",
          payment: serializePayment(payment),
        };
      }
    }
    return {
      ok: false,
      status: 500,
      error: "CONFIRM_ERROR",
      message: "خطا در تایید پرداخت",
    };
  }
}

/** Post-commit notifications for a confirmed payment (non-fatal). */
export async function notifyPaymentConfirmed(input: {
  paymentId: string;
  customerUserId: string;
  specialistUserId: string | null;
  requestId: string;
  requestTitle: string;
}) {
  await createNotification({
    userId: input.customerUserId,
    type: "payment",
    title: "پرداخت با موفقیت انجام شد",
    body: `مبلغ در صندوق امانت برای درخواست «${input.requestTitle}» ذخیره شد`,
    link: `/client/requests/${input.requestId}`,
  });
  if (input.specialistUserId) {
    await createNotification({
      userId: input.specialistUserId,
      type: "payment",
      title: "پرداخت تایید شد",
      body: "مشتری پرداخت را انجام داد. اطلاعات تماس آزاد شد.",
      link: `/specialist/offers`,
    });
  }
  await logActivity({
    userId: input.customerUserId,
    action: "payment_confirmed",
    entityType: "payment",
    entityId: input.paymentId,
    metadata: { requestId: input.requestId },
  });
}
