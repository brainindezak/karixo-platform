import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  calculateFinalCommissionInvoice,
  commissionBaseForVersion,
  commissionInvoiceEligibility,
  validatePricingBreakdown,
  type ContractAmountVersion,
} from "@/core/finance/contract-amounts";
import type { FeePolicy } from "@/core/finance/feeEngine";

const approved: ContractAmountVersion = {
  pricingModel: "fixed",
  amountKind: "final",
  amountMinor: 1_000_000n,
  currency: "TOMAN",
  budgetCapMinor: 1_200_000n,
  visitFeeMinor: 100_000n,
  visitFeeTreatment: "additional",
  serviceOutcome: "completed",
  pricingDetails: {},
  status: "approved",
  customerApprovedAt: new Date("2026-12-03T10:00:00Z"),
  specialistApprovedAt: new Date("2026-12-03T10:01:00Z"),
};
const policy: FeePolicy = {
  id: "fee_policy_v2", version: 2, name: "5 percent",
  customerFeeType: "percentage", customerFeeValue: 0,
  specialistFeeType: "percentage", specialistFeeValue: 5,
  minFeeMinor: 0n, maxFeeMinor: null, currency: "TOMAN",
};

assert.equal(commissionInvoiceEligibility({ ...approved, specialistApprovedAt: null }).eligible, false,
  "invoice requires explicit approval from both participants");
assert.deepEqual(commissionInvoiceEligibility({ ...approved, status: "disputed" }),
  { eligible: false, reason: "AMOUNT_DISPUTED" });
assert.deepEqual(commissionInvoiceEligibility({ ...approved, amountKind: "estimate" }),
  { eligible: false, reason: "ESTIMATE_NOT_BILLABLE" });
assert.deepEqual(commissionInvoiceEligibility({ ...approved, serviceOutcome: "cancelled" }),
  { eligible: false, reason: "CANCELLED_SERVICE_NOT_BILLABLE" });
assert.equal(commissionBaseForVersion({ ...approved, visitFeeTreatment: "included" }, true), 1_000_000n,
  "included visit fee is not added twice");
assert.equal(commissionBaseForVersion(approved, false), 1_000_000n,
  "non-commissionable additional visit fee does not enter the base");
assert.equal(commissionBaseForVersion(approved, true), 1_100_000n,
  "commissionable additional visit fee enters exactly once");
const invoice = calculateFinalCommissionInvoice({ version: approved, policy, visitFeeCommissionable: true });
assert.equal(invoice.baseAmountMinor, 1_100_000n);
assert.equal(invoice.quote.specialistFeeMinor, 55_000n);
assert.equal(invoice.quote.customerFeeMinor, 0n);

assert.throws(() => validatePricingBreakdown({
  pricingModel: "estimate", amountKind: "final", amountMinor: 100n, budgetCapMinor: 200n,
  visitFeeMinor: 0n, visitFeeTreatment: "waived", serviceOutcome: "completed", pricingDetails: {},
}), /FINAL_AMOUNT_REQUIRED/);
assert.throws(() => validatePricingBreakdown({
  pricingModel: "fixed", amountKind: "estimate", amountMinor: 100n, budgetCapMinor: 90n,
  visitFeeMinor: 0n, visitFeeTreatment: "waived", serviceOutcome: "planned", pricingDetails: {},
}), /BUDGET_CAP_EXCEEDED/);
assert.throws(() => validatePricingBreakdown({
  pricingModel: "hourly", amountKind: "final", amountMinor: 1_000n, budgetCapMinor: null,
  visitFeeMinor: 0n, visitFeeTreatment: "waived", serviceOutcome: "completed",
  pricingDetails: { ratePerHourMinor: 600, durationMinutes: 60 },
}), /HOURLY_TOTAL_MISMATCH/);
validatePricingBreakdown({
  pricingModel: "hourly", amountKind: "final", amountMinor: 1_200n, budgetCapMinor: null,
  visitFeeMinor: 0n, visitFeeTreatment: "waived", serviceOutcome: "completed",
  pricingDetails: { ratePerHourMinor: 600, durationMinutes: 120 },
});
validatePricingBreakdown({
  pricingModel: "variable", amountKind: "final", amountMinor: 900n, budgetCapMinor: 1_000n,
  visitFeeMinor: 0n, visitFeeTreatment: "waived", serviceOutcome: "partial",
  pricingDetails: { lineItems: [{ description: "مواد", amountMinor: 300 }, { description: "کار", amountMinor: "600" }] },
});
assert.throws(() => validatePricingBreakdown({
  pricingModel: "milestone", amountKind: "final", amountMinor: 900n, budgetCapMinor: null,
  visitFeeMinor: 0n, visitFeeTreatment: "waived", serviceOutcome: "completed",
  pricingDetails: { lineItems: [{ description: "مرحله اول", amountMinor: 400 }] },
}), /LINE_ITEM_TOTAL_MISMATCH/);

const api = readFileSync("src/app/api/contracts/[contractId]/amount-versions/[versionId]/decision/route.ts", "utf8");
const migration = readFileSync("drizzle/0115_contract_amount_versions_commission_invoices.sql", "utf8");
assert.match(api, /withRlsUserTransaction/);
assert.match(migration, /contract_amount_versions_one_pending_per_contract/);
assert.match(migration, /commission_invoice_insert_guard/);
assert.match(migration, /service completion is required before final amount approval/);
assert.match(migration, /amount version terms are immutable/);
console.log("Contract amount and commission invoice eligibility: 17 assertions passed");
