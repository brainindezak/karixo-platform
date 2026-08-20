export type FeeType = "percentage" | "fixed" | "combined";

export interface FeePolicy {
  version: number;
  currency: string;
  customerRateMinor: bigint;
  specialistRateMinor: bigint;
  platformRateBps: number;
  minimumFeeMinor: bigint;
  maximumFeeMinor: bigint | null;
}

export interface FeeBreakdown {
  customerFeeMinor: bigint;
  specialistFeeMinor: bigint;
  platformFeeMinor: bigint;
  totalPayableMinor: bigint;
  specialistNetMinor: bigint;
}

/** Deterministic integer-minor-unit fee calculation. Never accepts a client total. */
export function calculateFees(amountMinor: bigint, policy: FeePolicy): FeeBreakdown {
  if (amountMinor <= BigInt(0)) throw new Error("INVALID_AMOUNT");
  const percentage = (value: bigint, bps: number) => (value * BigInt(bps)) / BigInt(10000);
  const clamp = (value: bigint) =>
    policy.maximumFeeMinor === null
      ? value < policy.minimumFeeMinor ? policy.minimumFeeMinor : value
      : value < policy.minimumFeeMinor
        ? policy.minimumFeeMinor
        : value > policy.maximumFeeMinor ? policy.maximumFeeMinor : value;
  const customerFeeMinor = clamp(policy.customerRateMinor + percentage(amountMinor, policy.platformRateBps));
  const specialistFeeMinor = clamp(policy.specialistRateMinor);
  const platformFeeMinor = customerFeeMinor + specialistFeeMinor;
  return {
    customerFeeMinor,
    specialistFeeMinor,
    platformFeeMinor,
    totalPayableMinor: amountMinor + customerFeeMinor,
    specialistNetMinor: amountMinor - specialistFeeMinor,
  };
}
