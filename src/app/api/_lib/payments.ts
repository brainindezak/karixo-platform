// ─── KARIXO PAYMENTS DB SLICE ──────────────────────────────────────────────
// Amount, currency and fees are ALWAYS server-derived from the contract
// snapshot (or the accepted offer). Client amounts are ignored.
// Confirmation is idempotent (gateway_ref unique + status short-circuit).
// Specialist payables are ledger-posted; KARIXO does not hold a custodial wallet.

import { and, eq, inArray } from "drizzle-orm";
import { randomBytes } from "crypto";
import { db } from "@/db";
import {
  payments,
  transactions,
  escrows,
  offers,
  requests,
  clientProfiles,
  specialistProfiles,
  serviceContracts,
} from "@/db/schema";
import type { CallerUser } from "./slice";
import { createNotification } from "./notify";
import { logActivity } from "./activity";
import { walletService } from "@/services/wallet/wallet-service";
import { paymentGatewayService } from "@/services/payment/payment-service";
import {
  PLATFORM_CURRENCY,
  assertCurrency,
  requireSameCurrency,
  toDecimalString,
  toMinor,
  toMinorAllowZero,
} from "@/core/finance/money";
import { quoteFees, resolveFeePolicy } from "@/core/finance/feeEngine";
import {
  createContractFromAcceptance,
  getContractByRequest,
  quoteFromContractSnapshot,
} from "@/services/finance/contract-service";
import { postLedgerEntry, writeFinancialAudit } from "@/services/finance/ledger-service";
import { fromDbPaymentStatus, transitionPayment } from "@/core/finance/paymentStateMachine";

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
  currency?: string;
  customerFeeAmount?: number;
  specialistFeeAmount?: number;
  platformFeeAmount?: number;
  customerPayable?: number;
  specialistNet?: number;
}

function serializePayment(p: typeof payments.$inferSelect): PaymentOutput {
  const amount = Number(p.amount);
  const commission = Number(p.commissionAmount);
  return {
    id: p.id,
    requestId: p.requestId,
    userId: p.userId,
    amount,
    commissionAmount: commission,
    settlementAmount: Number(p.settlementAmount),
    status: p.status,
    gatewayRef: p.gatewayRef,
    paidAt: p.paidAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    currency: p.currency ?? PLATFORM_CURRENCY,
    customerFeeAmount: Number(p.customerFeeAmount ?? 0),
    specialistFeeAmount: Number(p.specialistFeeAmount ?? commission),
    platformFeeAmount: Number(p.platformFeeAmount ?? commission),
    customerPayable: amount + Number(p.customerFeeAmount ?? 0),
    specialistNet: Number(p.settlementAmount),
  };
}

const PAYABLE_REQUEST_STATUSES = [
  "specialist_selected",
  "waiting_payment",
  "service_started",
  "service_completed",
  "customer_confirmed",
  "contact_unlocked",
];

export async function buildQuoteForRequest(requestId: string) {
  const [request] = await db.select().from(requests).where(eq(requests.id, requestId)).limit(1);
  if (!request) return null;
  const contract = await getContractByRequest(requestId);
  if (contract) {
    const quote = quoteFromContractSnapshot(contract);
    return { request, contract, quote, currency: quote.currency };
  }
  if (!request.selectedOfferId) return { request, contract: null, quote: null, currency: PLATFORM_CURRENCY };
  const [offer] = await db.select().from(offers).where(eq(offers.id, request.selectedOfferId)).limit(1);
  if (!offer) return { request, contract: null, quote: null, currency: PLATFORM_CURRENCY };
  const amountMinor = toMinor(Number(offer.price));
  const policy = resolveFeePolicy({ amountMinor, categoryId: request.categoryId });
  const quote = quoteFees(amountMinor, policy);
  return { request, contract: null, quote, currency: quote.currency };
}

export async function createPaymentForRequest(
  callerUser: CallerUser,
  requestId: string
): Promise<
  | { ok: true; payment: PaymentOutput; gatewayUrl: string }
  | { ok: false; status: number; error: string; message: string }
> {
  const [request] = await db.select().from(requests).where(eq(requests.id, requestId)).limit(1);
  if (!request) {
    return { ok: false, status: 404, error: "NOT_FOUND", message: "درخواست یافت نشد" };
  }

  const isStaff = ["admin", "super_admin"].includes(callerUser.user.role);
  if (!isStaff && request.userId !== callerUser.user.id) {
    return { ok: false, status: 403, error: "FORBIDDEN", message: "این درخواست متعلق به شما نیست" };
  }

  if (!PAYABLE_REQUEST_STATUSES.includes(request.status) || !request.selectedOfferId) {
    return {
      ok: false,
      status: 409,
      error: "REQUEST_STATE_CONFLICT",
      message: "در وضعیت فعلی امکان ایجاد پرداخت وجود ندارد",
    };
  }

  const [offer] = await db.select().from(offers).where(eq(offers.id, request.selectedOfferId)).limit(1);
  if (!offer || offer.status !== "accepted") {
    return {
      ok: false,
      status: 409,
      error: "OFFER_NOT_ACCEPTED",
      message: "پیشنهاد پذیرفته‌شده‌ای برای این درخواست یافت نشد",
    };
  }

  let contract = await getContractByRequest(request.id);
  if (!contract && request.selectedSpecialistId) {
    const created = await createContractFromAcceptance(db, {
      requestId: request.id,
      offerId: offer.id,
      customerUserId: request.userId,
      specialistId: request.selectedSpecialistId,
      price: offer.price,
      categoryId: request.categoryId,
    });
    contract = await getContractByRequest(request.id);
    if (!contract) {
      // Snapshot still available from the just-computed quote.
      const quote = created.quote;
      return persistPayment(callerUser, request, offer, quote, created.contractId);
    }
  }

  const quote = contract
    ? quoteFromContractSnapshot(contract)
    : quoteFees(toMinor(Number(offer.price)), resolveFeePolicy({ amountMinor: toMinor(Number(offer.price)), categoryId: request.categoryId }));

  return persistPayment(callerUser, request, offer, quote, contract?.id ?? null);
}

async function persistPayment(
  callerUser: CallerUser,
  request: typeof requests.$inferSelect,
  offer: typeof offers.$inferSelect,
  quote: ReturnType<typeof quoteFees>,
  contractId: string | null
) {
  const idempotencyKey = `pay:${request.id}:full`;

  const [existing] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.requestId, request.id), inArray(payments.status, ["created", "payment_pending"])))
    .limit(1);
  if (existing) {
    return {
      ok: true as const,
      payment: serializePayment(existing),
      gatewayUrl: existing.gatewayRef
        ? `/payment-gateway?txn=${existing.gatewayRef}&amount=${Number(existing.amount)}&request=${request.id}`
        : `/payment-gateway?txn=${existing.id}&amount=${Number(existing.amount)}&request=${request.id}`,
    };
  }

  const [alreadyPaid] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.requestId, request.id), inArray(payments.status, ["paid", "held_in_escrow", "settled"])))
    .limit(1);
  if (alreadyPaid) {
    return {
      ok: false as const,
      status: 409,
      error: "ALREADY_PAID",
      message: "برای این قرارداد پرداخت موفقی ثبت شده است",
    };
  }

  const gateway = await paymentGatewayService.createPayment({
    amount: Number(quote.customerPayableMinor),
    requestId: request.id,
    description: `KARIXO ${request.id}`,
  });
  if (!gateway.success) {
    return {
      ok: false as const,
      status: 502,
      error: gateway.errorCode ?? "PROVIDER_ERROR",
      message: gateway.message || "درگاه پرداخت در دسترس نیست",
    };
  }

  // FORENSIC FIX (audit round 3): a pure `Date.now()` ID can collide for two
  // concurrent payment creations in the same millisecond, and the DB-level
  // unique constraint is on `idempotencyKey` (per request, not per call) and
  // `gatewayRef` — a same-ms id collision would surface as a 500 with no
  // actionable client message. Adopt the repo's established convention
  // (timestamp + 4 random bytes hex) so the primary key is collision-free.
  const id = `pay_${Date.now()}_${randomBytes(4).toString("hex")}`;
  try {
    const [payment] = await db
      .insert(payments)
      .values({
        id,
        requestId: request.id,
        userId: callerUser.user.id,
        amount: toDecimalString(quote.contractAmountMinor),
        commissionAmount: toDecimalString(quote.specialistFeeMinor),
        settlementAmount: toDecimalString(quote.specialistNetMinor),
        status: "created",
        gatewayRef: gateway.gatewayRef || null,
        currency: quote.currency,
        amountMinor: Number(quote.contractAmountMinor),
        idempotencyKey,
        contractId,
        provider: paymentGatewayService.mockProvider ? "mock" : "gateway",
        feePolicyVersion: quote.feePolicyVersion,
        customerFeeAmount: toDecimalString(quote.customerFeeMinor),
        specialistFeeAmount: toDecimalString(quote.specialistFeeMinor),
        platformFeeAmount: toDecimalString(quote.platformFeeMinor),
      })
      .returning();

    await writeFinancialAudit({
      actorId: callerUser.user.id,
      actorRole: callerUser.user.role,
      action: "payment_created",
      entityType: "payment",
      entityId: payment.id,
      amountMinor: quote.customerPayableMinor,
      currency: quote.currency,
      metadata: { requestId: request.id, offerId: offer.id },
    });

    const gatewayUrl =
      gateway.redirectUrl ||
      `/payment-gateway?txn=${payment.gatewayRef ?? payment.id}&amount=${Number(quote.customerPayableMinor)}&request=${request.id}`;

    return { ok: true as const, payment: serializePayment(payment), gatewayUrl };
  } catch (err) {
    const dbErr = err as { code?: string; cause?: { code?: string } };
    if (dbErr.code === "23505" || dbErr.cause?.code === "23505") {
      const [dup] = await db.select().from(payments).where(eq(payments.idempotencyKey, idempotencyKey)).limit(1);
      if (dup) {
        return {
          ok: true as const,
          payment: serializePayment(dup),
          gatewayUrl: `/payment-gateway?txn=${dup.gatewayRef ?? dup.id}&amount=${Number(dup.amount)}&request=${request.id}`,
        };
      }
    }
    return { ok: false as const, status: 500, error: "PAYMENT_ERROR", message: "خطا در ایجاد پرداخت" };
  }
}

export async function confirmPaymentForRequest(
  callerUser: CallerUser,
  paymentId: string,
  gatewayRef: string,
  opts?: { paidAmount?: number; currency?: string; skipProviderVerify?: boolean }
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
      const [payment] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update").limit(1);
      if (!payment) {
        return { ok: false, status: 404, error: "NOT_FOUND", message: "پرداخت یافت نشد" };
      }

      const isStaff = ["admin", "super_admin", "financial_manager"].includes(callerUser.user.role);
      if (!isStaff && payment.userId !== callerUser.user.id) {
        return { ok: false, status: 403, error: "FORBIDDEN", message: "این پرداخت متعلق به شما نیست" };
      }

      if (payment.status === "paid" || payment.status === "held_in_escrow") {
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

      const lifecycle = fromDbPaymentStatus(payment.status);
      const jump = transitionPayment(lifecycle, "succeed");
      if (!jump.allowed && payment.status !== "created") {
        return {
          ok: false,
          status: 409,
          error: "PAYMENT_STATE_CONFLICT",
          message: "وضعیت پرداخت اجازه تایید را نمی‌دهد",
        };
      }

      const expectedMinor = toMinorAllowZero(payment.amountMinor ?? Number(payment.amount));
      const currency = payment.currency || PLATFORM_CURRENCY;
      try {
        assertCurrency(currency);
        if (opts?.currency) requireSameCurrency(currency, opts.currency);
      } catch {
        return { ok: false, status: 409, error: "CURRENCY_MISMATCH", message: "واحد پول با قرارداد یکسان نیست" };
      }

      if (!opts?.skipProviderVerify) {
        const verified = await paymentGatewayService.verifyPayment({
          gatewayRef,
          amount: Number(expectedMinor),
        });
        if (!verified.success) {
          await tx
            .update(payments)
            .set({ status: "failed", updatedAt: new Date() })
            .where(eq(payments.id, paymentId));
          await writeFinancialAudit({
            actorId: callerUser.user.id,
            actorRole: callerUser.user.role,
            action: "payment_failed",
            entityType: "payment",
            entityId: paymentId,
            amountMinor: expectedMinor,
            currency,
            reason: verified.errorCode ?? "VERIFICATION_FAILED",
            metadata: { gatewayRef },
          });
          return {
            ok: false,
            status: 400,
            error: verified.errorCode ?? "VERIFICATION_FAILED",
            message: verified.message || "تایید پرداخت در درگاه ناموفق بود",
          };
        }
        if (verified.paidAmount != null) {
          const paidMinor = toMinorAllowZero(verified.paidAmount);
          if (paidMinor !== expectedMinor) {
            return {
              ok: false,
              status: 409,
              error: "AMOUNT_MISMATCH",
              message: "مبلغ تاییدشده با مبلغ قرارداد یکسان نیست",
            };
          }
        }
      } else if (opts.paidAmount != null) {
        if (toMinorAllowZero(opts.paidAmount) !== expectedMinor) {
          return {
            ok: false,
            status: 409,
            error: "AMOUNT_MISMATCH",
            message: "مبلغ تاییدشده با مبلغ قرارداد یکسان نیست",
          };
        }
      }

      const [request] = await tx.select().from(requests).where(eq(requests.id, payment.requestId)).for("update").limit(1);
      if (!request) {
        return { ok: false, status: 404, error: "NOT_FOUND", message: "درخواست یافت نشد" };
      }
      if (!PAYABLE_REQUEST_STATUSES.includes(request.status) && request.status !== "waiting_payment") {
        return {
          ok: false,
          status: 409,
          error: "REQUEST_STATE_CONFLICT",
          message: "وضعیت درخواست اجازه تایید پرداخت را نمی‌دهد",
        };
      }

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
          description: "پرداخت محافظت‌شده کاریکسو",
        })
        .returning();

      const groupId = txn.id;
      await postLedgerEntry(tx as never, {
        transactionId: groupId,
        contractId: payment.contractId,
        requestId: payment.requestId,
        paymentId: payment.id,
        actorId: payment.userId,
        entryType: "payment_succeeded",
        amountMinor: expectedMinor,
        currency,
        direction: "credit",
        account: "customer_payment",
        providerReference: gatewayRef,
        status: "posted",
      });
      const feeMinor = toMinorAllowZero(Number(payment.platformFeeAmount ?? payment.commissionAmount));
      if (feeMinor > 0n) {
        await postLedgerEntry(tx as never, {
          transactionId: groupId,
          contractId: payment.contractId,
          requestId: payment.requestId,
          paymentId: payment.id,
          actorId: payment.userId,
          entryType: "platform_fee",
          amountMinor: feeMinor,
          currency,
          direction: "credit",
          account: "platform_revenue",
          providerReference: gatewayRef,
          status: "posted",
        });
      }

      const [clientProfile] = await tx
        .select({ id: clientProfiles.id })
        .from(clientProfiles)
        .where(eq(clientProfiles.userId, payment.userId))
        .limit(1);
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
            commissionRate: String(
              expectedMinor > 0n
                ? Number((feeMinor * 10000n) / expectedMinor) / 100
                : 10
            ),
            commissionAmount: payment.commissionAmount,
            settlementAmount: payment.settlementAmount,
            status: "held_in_escrow",
          })
          .onConflictDoNothing();
      }

      if (specialistProfile) {
        await walletService.creditLocked(
          specialistProfile.userId,
          Number(payment.settlementAmount),
          tx as never
        );
      }

      const [contract] = payment.contractId
        ? await tx.select().from(serviceContracts).where(eq(serviceContracts.id, payment.contractId)).limit(1)
        : [null];
      const unlockOnPayment = !contract || contract.contactUnlockRule === "on_payment" || contract.contactUnlockRule === "on_first_milestone";

      if (request.status === "specialist_selected" || request.status === "waiting_payment") {
        await tx
          .update(requests)
          .set({
            status: unlockOnPayment ? "payment_confirmed" : request.status,
            updatedAt: now,
          })
          .where(eq(requests.id, payment.requestId));
      }

      const [fresh] = await tx.select().from(payments).where(eq(payments.id, paymentId)).limit(1);

      await writeFinancialAudit({
        actorId: callerUser.user.id,
        actorRole: callerUser.user.role,
        action: "payment_succeeded",
        entityType: "payment",
        entityId: paymentId,
        amountMinor: expectedMinor,
        currency,
        metadata: { requestId: payment.requestId, gatewayRef },
      });

      return {
        ok: true,
        idempotent: false,
        message: unlockOnPayment
          ? "پرداخت با موفقیت تایید شد. اطلاعات تماس طبق سیاست قرارداد قابل مشاهده است."
          : "پرداخت با موفقیت تایید شد.",
        payment: serializePayment(fresh),
        specialistUserId: specialistProfile?.userId ?? null,
        requestId: payment.requestId,
        requestTitle: request.title,
      };
    });
  } catch (err) {
    const dbErr = err as { code?: string; cause?: { code?: string } };
    if (dbErr.code === "23505" || dbErr.cause?.code === "23505") {
      const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
      if (payment && (payment.status === "paid" || payment.status === "held_in_escrow")) {
        return {
          ok: true,
          idempotent: true,
          message: "این پرداخت قبلاً تایید شده است",
          payment: serializePayment(payment),
        };
      }
    }
    return { ok: false, status: 500, error: "CONFIRM_ERROR", message: "خطا در تایید پرداخت" };
  }
}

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
    body: `پرداخت محافظت‌شده برای درخواست «${input.requestTitle}» ثبت شد`,
    link: `/client/requests/${input.requestId}`,
  });
  if (input.specialistUserId) {
    await createNotification({
      userId: input.specialistUserId,
      type: "payment",
      title: "پرداخت مشتری تایید شد",
      body: "پرداخت مشتری ثبت شد. پروژه طبق قرارداد فعال است.",
      link: `/specialist/projects`,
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
