// ─── KARIXO SERVICE CONTRACT ───────────────────────────────────────────────
// Created when a specialist is selected. Financial fields are a SNAPSHOT:
// later fee-policy edits never rewrite this row.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { serviceContracts, paymentPlans, requests, categories } from "@/db/schema";
import {
  PLATFORM_CURRENCY,
  toDecimalString,
  toMinor,
  fromMinor,
} from "@/core/finance/money";
import { quoteFees, resolveFeePolicy, type FeeQuote } from "@/core/finance/feeEngine";
import {
  DEFAULT_PAYMENT_POLICY,
  type PaymentPolicy,
  resolvePaymentPolicy,
} from "@/core/finance/paymentPolicy";

type Conn = typeof db;

export async function quoteForOffer(input: {
  price: number | string;
  categoryId?: string | null;
}): Promise<{ quote: FeeQuote; policy: PaymentPolicy }> {
  const amountMinor = toMinor(typeof input.price === "number" ? input.price : Number(input.price));
  const feePolicy = resolveFeePolicy({
    amountMinor,
    categoryId: input.categoryId ?? undefined,
  });
  const quote = quoteFees(amountMinor, feePolicy);
  const policy = resolvePaymentPolicy({ categoryId: input.categoryId });
  return { quote, policy };
}

export async function createContractFromAcceptance(
  conn: Conn,
  input: {
    requestId: string;
    offerId: string;
    customerUserId: string;
    specialistId: string;
    price: number | string;
    categoryId?: string | null;
  }
): Promise<{ contractId: string; quote: FeeQuote; policy: PaymentPolicy }> {
  const { quote, policy } = await quoteForOffer({
    price: input.price,
    categoryId: input.categoryId,
  });

  const [existing] = await conn
    .select()
    .from(serviceContracts)
    .where(eq(serviceContracts.requestId, input.requestId))
    .limit(1);
  if (existing) {
    return { contractId: existing.id, quote: quoteFromContractSnapshot(existing), policy };
  }

  const id = `ctr_${input.requestId}`;
  await conn
    .insert(serviceContracts)
    .values({
      id,
      requestId: input.requestId,
      offerId: input.offerId,
      customerUserId: input.customerUserId,
      specialistId: input.specialistId,
      totalAmount: toDecimalString(quote.contractAmountMinor),
      amountMinor: Number(quote.contractAmountMinor),
      currency: quote.currency,
      customerFee: toDecimalString(quote.customerFeeMinor),
      specialistFee: toDecimalString(quote.specialistFeeMinor),
      platformFee: toDecimalString(quote.platformFeeMinor),
      customerPayable: toDecimalString(quote.customerPayableMinor),
      specialistNet: toDecimalString(quote.specialistNetMinor),
      feePolicyId: quote.feePolicyId,
      feePolicyVersion: quote.feePolicyVersion,
      paymentMode: policy.paymentMode,
      contactUnlockRule: policy.contactUnlockRule,
      refundPolicyVersion: policy.refundPolicyVersion,
      disputePolicyVersion: 1,
      paymentTerms: {
        currency: quote.currency,
        rateLabel: quote.rateLabel,
        appliedRule: quote.appliedRule,
      },
      status: "active",
    })
    .onConflictDoNothing();

  await conn.insert(paymentPlans).values({ contractId: id, mode: policy.paymentMode });

  return { contractId: id, quote, policy };
}

export async function getContractByRequest(requestId: string) {
  const [row] = await db
    .select()
    .from(serviceContracts)
    .where(eq(serviceContracts.requestId, requestId))
    .limit(1);
  return row ?? null;
}

export function quoteFromContractSnapshot(row: typeof serviceContracts.$inferSelect): FeeQuote {
  return {
    currency: (row.currency as "TOMAN" | "IRR") || PLATFORM_CURRENCY,
    feePolicyId: row.feePolicyId ?? "fee_policy_default_v1",
    feePolicyVersion: row.feePolicyVersion,
    contractAmountMinor: toMinor(Number(row.totalAmount)),
    customerFeeMinor: BigInt(Math.trunc(Number(row.customerFee))),
    specialistFeeMinor: BigInt(Math.trunc(Number(row.specialistFee))),
    platformFeeMinor: BigInt(Math.trunc(Number(row.platformFee))),
    customerPayableMinor: toMinor(Number(row.customerPayable)),
    specialistNetMinor: toMinor(Number(row.specialistNet)),
    appliedRule: (row.paymentTerms as { appliedRule?: string } | null)?.appliedRule ?? "snapshot",
    rateLabel: (row.paymentTerms as { rateLabel?: string } | null)?.rateLabel ?? "",
  };
}

export { fromMinor };
