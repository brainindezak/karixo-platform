// ─── KARIXO FEE ENGINE ─────────────────────────────────────────────────────
// Versioned, snapshot-friendly fee quotes. New contract rates are selected by
// the database-backed versioned policy resolver in contract-service. The
// static commissionEngine rules remain only for legacy compatibility/tests;
// accepted contracts snapshot a policy version so later edits are non-retroactive.

import {
  PLATFORM_CURRENCY,
  type CurrencyCode,
  addMinor,
  clampMinor,
  percentOf,
  subMinor,
  toMinor,
} from "./money";
import {
  calculateCommission,
  DEFAULT_COMMISSION_RULES,
  type CommissionRule,
} from "@/core/finance/commissionEngine";
import {
  PLATFORM_CUSTOMER_FEE_PERCENTAGE,
  PLATFORM_DEFAULT_COMMISSION_PERCENTAGE,
} from "@/core/finance/platformRates";

export type FeeType = "percentage" | "fixed";

export interface FeePolicy {
  id: string;
  version: number;
  name: string;
  customerFeeType: FeeType;
  customerFeeValue: number;
  specialistFeeType: FeeType;
  specialistFeeValue: number;
  minFeeMinor: bigint;
  maxFeeMinor: bigint | null;
  currency: CurrencyCode;
  categoryId?: string;
  serviceId?: string;
  effectiveFrom?: Date | null;
  effectiveUntil?: Date | null;
}

export interface FeeQuote {
  currency: CurrencyCode;
  feePolicyId: string;
  feePolicyVersion: number;
  contractAmountMinor: bigint;
  customerFeeMinor: bigint;
  specialistFeeMinor: bigint;
  platformFeeMinor: bigint;
  customerPayableMinor: bigint;
  specialistNetMinor: bigint;
  appliedRule: string;
  rateLabel: string;
}

/**
 * Code fallback for bootstrap/test cases only. Production contracts resolve
 * the published fee_policies version. Customer commission is always zero.
 */
export const DEFAULT_FEE_POLICY: FeePolicy = {
  id: "fee_policy_default_v1",
  version: 1,
  name: "سیاست کارمزد پیش‌فرض کاریکسو",
  customerFeeType: "percentage",
  customerFeeValue: PLATFORM_CUSTOMER_FEE_PERCENTAGE,
  specialistFeeType: "percentage",
  specialistFeeValue: PLATFORM_DEFAULT_COMMISSION_PERCENTAGE,
  minFeeMinor: 0n,
  maxFeeMinor: null,
  currency: PLATFORM_CURRENCY,
};

function applyFee(amount: bigint, type: FeeType, value: number): bigint {
  if (type === "fixed") return toMinor(value);
  return percentOf(amount, value);
}

export function quoteFees(contractAmountMinor: bigint, policy: FeePolicy): FeeQuote {
  if (policy.currency !== PLATFORM_CURRENCY && policy.currency !== "IRR") {
    throw new Error("UNKNOWN_CURRENCY");
  }

  let customerFee = applyFee(contractAmountMinor, policy.customerFeeType, policy.customerFeeValue);
  let specialistFee = applyFee(contractAmountMinor, policy.specialistFeeType, policy.specialistFeeValue);

  if (policy.minFeeMinor > 0n) {
    specialistFee = specialistFee < policy.minFeeMinor ? policy.minFeeMinor : specialistFee;
  }
  if (policy.maxFeeMinor != null) {
    specialistFee = clampMinor(specialistFee, 0n, policy.maxFeeMinor);
  }
  if (specialistFee > contractAmountMinor) specialistFee = contractAmountMinor;
  if (customerFee < 0n) customerFee = 0n;

  const platformFee = addMinor(customerFee, specialistFee);
  const customerPayable = addMinor(contractAmountMinor, customerFee);
  const specialistNet = subMinor(contractAmountMinor, specialistFee);

  const specialistLabel =
    policy.specialistFeeType === "percentage"
      ? `${policy.specialistFeeValue}%`
      : `${policy.specialistFeeValue.toLocaleString("fa-IR")} تومان ثابت`;

  return {
    currency: policy.currency,
    feePolicyId: policy.id,
    feePolicyVersion: policy.version,
    contractAmountMinor,
    customerFeeMinor: customerFee,
    specialistFeeMinor: specialistFee,
    platformFeeMinor: platformFee,
    customerPayableMinor: customerPayable,
    specialistNetMinor: specialistNet,
    appliedRule: policy.name,
    rateLabel: specialistLabel,
  };
}

/**
 * Resolve the active fee policy for a category using the EXISTING commission
 * rule table (8% facilities, 12% digital, 10% default). No new rates.
 */
export function resolveFeePolicy(input: {
  amountMinor: bigint;
  categoryId?: string;
  specialistId?: string;
  rules?: CommissionRule[];
  defaultPercentage?: number;
}): FeePolicy {
  const amount = Number(input.amountMinor);
  const result = calculateCommission({
    amount,
    categoryId: input.categoryId,
    specialistId: input.specialistId,
    rules: input.rules ?? DEFAULT_COMMISSION_RULES,
    defaultPercentage: input.defaultPercentage ?? DEFAULT_FEE_POLICY.specialistFeeValue,
  });

  const matched = (input.rules ?? DEFAULT_COMMISSION_RULES).find((r) => r.name === result.appliedRule);

  return {
    ...DEFAULT_FEE_POLICY,
    id: matched ? `fee_policy_${matched.id}` : DEFAULT_FEE_POLICY.id,
    name: result.appliedRule,
    specialistFeeType: matched?.type === "fixed" ? "fixed" : "percentage",
    specialistFeeValue: matched
      ? matched.value
      : (input.defaultPercentage ?? DEFAULT_FEE_POLICY.specialistFeeValue),
    categoryId: input.categoryId,
  };
}

export function snapshotFromQuote(quote: FeeQuote) {
  return {
    currency: quote.currency,
    feePolicyId: quote.feePolicyId,
    feePolicyVersion: quote.feePolicyVersion,
    totalAmountMinor: quote.contractAmountMinor,
    customerFeeMinor: quote.customerFeeMinor,
    specialistFeeMinor: quote.specialistFeeMinor,
    platformFeeMinor: quote.platformFeeMinor,
    customerPayableMinor: quote.customerPayableMinor,
    specialistNetMinor: quote.specialistNetMinor,
    rateLabel: quote.rateLabel,
    appliedRule: quote.appliedRule,
  };
}
