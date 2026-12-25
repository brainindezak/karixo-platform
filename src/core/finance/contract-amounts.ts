import { toMinor, type CurrencyCode } from "@/core/finance/money";
import { quoteFees, type FeePolicy, type FeeQuote } from "@/core/finance/feeEngine";

export type PricingModel = "fixed" | "estimate" | "variable" | "hourly" | "milestone" | "inspection";
export type AmountKind = "estimate" | "final";
export type VisitFeeTreatment = "included" | "additional" | "waived";
export type ServiceOutcome = "planned" | "completed" | "partial" | "cancelled";

export type ContractAmountVersion = {
  pricingModel: PricingModel;
  amountKind: AmountKind;
  amountMinor: bigint;
  currency: CurrencyCode;
  budgetCapMinor: bigint | null;
  visitFeeMinor: bigint;
  visitFeeTreatment: VisitFeeTreatment;
  serviceOutcome: ServiceOutcome;
  pricingDetails: Record<string, unknown>;
  status: "pending" | "approved" | "rejected" | "disputed" | "superseded";
  customerApprovedAt: Date | null;
  specialistApprovedAt: Date | null;
};

function plainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInteger(value: unknown, label: string): bigint {
  if (typeof value !== "number" && typeof value !== "string") throw new Error(`INVALID_${label}`);
  return toMinor(value);
}

function validateLineItems(details: Record<string, unknown>, expected: bigint): void {
  const rows = details.lineItems;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) throw new Error("INVALID_LINE_ITEMS");
  let total = 0n;
  for (const row of rows) {
    if (!plainObject(row) || typeof row.description !== "string" || row.description.trim().length < 1 || row.description.length > 300) {
      throw new Error("INVALID_LINE_ITEMS");
    }
    total += positiveInteger(row.amountMinor, "LINE_ITEM_AMOUNT");
  }
  if (total !== expected) throw new Error("LINE_ITEM_TOTAL_MISMATCH");
}

/** Reject inconsistent pricing details before any amount version is persisted. */
export function validatePricingBreakdown(input: {
  pricingModel: PricingModel;
  amountKind: AmountKind;
  amountMinor: bigint;
  budgetCapMinor: bigint | null;
  visitFeeMinor: bigint;
  visitFeeTreatment: VisitFeeTreatment;
  serviceOutcome: ServiceOutcome;
  pricingDetails: Record<string, unknown>;
}): void {
  if (input.amountMinor < 0n || input.visitFeeMinor < 0n) throw new Error("INVALID_AMOUNT");
  if (input.serviceOutcome !== "cancelled" && input.amountMinor === 0n) throw new Error("INVALID_AMOUNT");
  if (input.budgetCapMinor !== null && (input.budgetCapMinor < input.amountMinor || input.budgetCapMinor <= 0n)) {
    throw new Error("BUDGET_CAP_EXCEEDED");
  }
  if (input.visitFeeTreatment === "waived" && input.visitFeeMinor !== 0n) throw new Error("VISIT_FEE_WAIVED_MUST_BE_ZERO");
  if (input.amountKind === "estimate" && input.serviceOutcome !== "planned") throw new Error("ESTIMATE_CANNOT_BE_FINAL_OUTCOME");
  if (input.amountKind === "final" && (input.pricingModel === "estimate" || !["completed", "partial", "cancelled"].includes(input.serviceOutcome))) {
    throw new Error("FINAL_AMOUNT_REQUIRED");
  }
  if (!plainObject(input.pricingDetails) || JSON.stringify(input.pricingDetails).length > 12_000) throw new Error("INVALID_PRICING_DETAILS");

  if (input.amountKind !== "final" || input.serviceOutcome === "cancelled") return;
  if (input.pricingModel === "variable" || input.pricingModel === "milestone") {
    validateLineItems(input.pricingDetails, input.amountMinor);
  } else if (input.pricingModel === "hourly") {
    const rate = positiveInteger(input.pricingDetails.ratePerHourMinor, "HOURLY_RATE");
    const minutes = input.pricingDetails.durationMinutes;
    if (!Number.isSafeInteger(minutes) || Number(minutes) <= 0 || Number(minutes) > 525_600) throw new Error("INVALID_DURATION");
    const numerator = rate * BigInt(minutes as number);
    if (numerator % 60n !== 0n || numerator / 60n !== input.amountMinor) throw new Error("HOURLY_TOTAL_MISMATCH");
  } else if (input.pricingModel === "fixed" || input.pricingModel === "inspection") {
    // A fixed or inspection total is itself the approved amount; visit fees are
    // tracked separately and have an explicit included/additional/waived mode.
  } else {
    throw new Error("ESTIMATE_CANNOT_BE_FINALIZED");
  }
}

export type InvoiceEligibility = { eligible: true } | { eligible: false; reason: string };

export function commissionInvoiceEligibility(
  version: ContractAmountVersion,
  // Marketplace v2 (0137): at the specialist's completion declaration the
  // final amount is specialist-approved but the customer has not confirmed
  // yet. The commission obligation settles at declaration, so a pending,
  // specialist-approved final version is issuable in that mode only. The
  // customer amount must still be absent (a stamped customer approval
  // without final bilateral status is not a recognised state).
  opts?: { allowSpecialistApprovedOnly?: boolean },
): InvoiceEligibility {
  if (version.status === "disputed") return { eligible: false, reason: "AMOUNT_DISPUTED" };
  const bilateral = version.status === "approved" && version.customerApprovedAt && version.specialistApprovedAt;
  const declaration = opts?.allowSpecialistApprovedOnly
    && version.status === "pending" && version.specialistApprovedAt && !version.customerApprovedAt;
  if (!bilateral && !declaration) {
    return { eligible: false, reason: "BILATERAL_APPROVAL_REQUIRED" };
  }
  if (version.amountKind !== "final") return { eligible: false, reason: "ESTIMATE_NOT_BILLABLE" };
  if (version.serviceOutcome === "cancelled") return { eligible: false, reason: "CANCELLED_SERVICE_NOT_BILLABLE" };
  if (version.serviceOutcome !== "completed" && version.serviceOutcome !== "partial") {
    return { eligible: false, reason: "SERVICE_NOT_FINALIZED" };
  }
  return { eligible: true };
}

/**
 * Commission base semantics: included visit fees are already in amountMinor;
 * additional visit fees are counted exactly once only when the frozen policy
 * marks them commissionable; waived fees cannot enter the base.
 */
export function commissionBaseForVersion(
  version: Pick<ContractAmountVersion, "amountMinor" | "visitFeeMinor" | "visitFeeTreatment">,
  visitFeeCommissionable: boolean,
): bigint {
  if (version.amountMinor <= 0n) throw new Error("INVALID_FINAL_AMOUNT");
  if (version.visitFeeTreatment === "waived" && version.visitFeeMinor !== 0n) throw new Error("VISIT_FEE_WAIVED_MUST_BE_ZERO");
  return version.amountMinor + (version.visitFeeTreatment === "additional" && visitFeeCommissionable ? version.visitFeeMinor : 0n);
}

export function calculateFinalCommissionInvoice(input: {
  version: ContractAmountVersion;
  policy: FeePolicy;
  visitFeeCommissionable: boolean;
  allowSpecialistApprovedOnly?: boolean;
}): { baseAmountMinor: bigint; quote: FeeQuote } {
  const eligibility = commissionInvoiceEligibility(input.version, {
    allowSpecialistApprovedOnly: input.allowSpecialistApprovedOnly,
  });
  if (!eligibility.eligible) throw new Error(eligibility.reason);
  if (input.version.currency !== input.policy.currency) throw new Error("CURRENCY_MISMATCH");
  const baseAmountMinor = commissionBaseForVersion(input.version, input.visitFeeCommissionable);
  const quote = quoteFees(baseAmountMinor, {
    ...input.policy,
    customerFeeType: "percentage",
    customerFeeValue: 0,
  });
  if (quote.specialistFeeMinor <= 0n) throw new Error("NO_COMMISSION_DUE");
  return { baseAmountMinor, quote };
}
