import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, commissionInvoices, contractAmountVersions, disputes, feePolicies, requests, serviceContracts, specialistFirstCommissionRedemptions, specialistProfiles } from "@/db/schema";
import { withRlsUserTransaction, type RlsUserIdentity } from "@/db/rls-identity";
import { calculateFinalCommissionInvoice, type ContractAmountVersion } from "@/core/finance/contract-amounts";
import { toMinorAllowZero, type CurrencyCode } from "@/core/finance/money";
import type { FeePolicy } from "@/core/finance/feeEngine";

export type IssueCommissionInvoiceResult =
  | { kind: "created" | "existing"; invoice: typeof commissionInvoices.$inferSelect }
  | { kind: "not_found" }
  | { kind: "not_specialist" }
  | { kind: "pending_or_disputed" }
  | { kind: "not_eligible"; reason: string }
  | { kind: "already_invoiced" }
  | { kind: "exempt"; policyVersion: number; finalAmountMinor: bigint; currency: string };

function mapAmountVersion(row: typeof contractAmountVersions.$inferSelect): ContractAmountVersion {
  return {
    pricingModel: row.pricingModel as ContractAmountVersion["pricingModel"],
    amountKind: row.amountKind as ContractAmountVersion["amountKind"],
    amountMinor: row.amountMinor,
    currency: row.currency as CurrencyCode,
    budgetCapMinor: row.budgetCapMinor,
    visitFeeMinor: row.visitFeeMinor,
    visitFeeTreatment: row.visitFeeTreatment as ContractAmountVersion["visitFeeTreatment"],
    serviceOutcome: row.serviceOutcome as ContractAmountVersion["serviceOutcome"],
    pricingDetails: row.pricingDetails,
    status: row.status as ContractAmountVersion["status"],
    customerApprovedAt: row.customerApprovedAt,
    specialistApprovedAt: row.specialistApprovedAt,
  };
}

export async function issueCommissionInvoice(
  identity: RlsUserIdentity,
  contractId: string,
  // v2 completion finalization: the trigger is an already-authorised
  // participant action (customer confirming the declared final amount, or
  // the specialist's own declaration). The caller route MUST have verified
  // participation before passing allowParticipantTrigger; createdByUserId
  // records the actual trigger actor for audit.
  opts?: { allowParticipantTrigger?: boolean; createdByUserId?: string },
): Promise<IssueCommissionInvoiceResult> {
  return withRlsUserTransaction(db, identity, async (tx) => {
    // Serialize invoice creation with amount-version proposal/approval so no
    // new amount can race between the immutable snapshot check and invoice insert.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`contract-amount:${contractId}`}, 0))`);
    const [contract] = await tx.select({
      id: serviceContracts.id,
      specialistId: serviceContracts.specialistId,
      customerUserId: serviceContracts.customerUserId,
      feePolicyId: serviceContracts.feePolicyId,
      feePolicyVersion: serviceContracts.feePolicyVersion,
      currency: serviceContracts.currency,
      requestId: serviceContracts.requestId,
      bookingId: serviceContracts.bookingId,
      specialistUserId: specialistProfiles.userId,
    }).from(serviceContracts)
      .innerJoin(specialistProfiles, eq(specialistProfiles.id, serviceContracts.specialistId))
      .where(eq(serviceContracts.id, contractId)).limit(1);
    if (!contract) return { kind: "not_found" } as const;
    if (!opts?.allowParticipantTrigger && contract.specialistUserId !== identity.subject) return { kind: "not_specialist" } as const;

    const [existing] = await tx.select().from(commissionInvoices)
      .where(eq(commissionInvoices.contractId, contractId)).limit(1);
    const [latest] = await tx.select().from(contractAmountVersions)
      .where(eq(contractAmountVersions.contractId, contractId))
      .orderBy(desc(contractAmountVersions.revision)).limit(1);
    if (!latest || latest.status === "pending" || latest.status === "disputed") return { kind: "pending_or_disputed" } as const;
    if (existing) {
      const [conflictingRedemption] = await tx.select({ specialistId: specialistFirstCommissionRedemptions.specialistId })
        .from(specialistFirstCommissionRedemptions)
        .where(eq(specialistFirstCommissionRedemptions.contractId, contractId)).limit(1);
      if (conflictingRedemption) return { kind: "not_eligible", reason: "FREE_BENEFIT_INVOICE_CONFLICT" } as const;
      return existing.amountVersionId === latest.id
        ? { kind: "existing", invoice: existing } as const
        : { kind: "already_invoiced" } as const;
    }
    if (contract.requestId) {
      const [workflow] = await tx.select({ status: requests.status, completedAt: requests.completedAt })
        .from(requests).where(eq(requests.id, contract.requestId)).limit(1);
      const [openDispute] = await tx.select({ id: disputes.id }).from(disputes)
        .where(and(eq(disputes.requestId, contract.requestId), sql`${disputes.status} <> 'closed'`)).limit(1);
      if (!workflow || !workflow.completedAt ||
          !["service_completed", "customer_confirmed", "waiting_settlement", "settled"].includes(workflow.status) || openDispute) {
        return { kind: "pending_or_disputed" } as const;
      }
    } else if (contract.bookingId) {
      const [workflow] = await tx.select({ status: bookings.status, completedAt: bookings.completedAt })
        .from(bookings).where(eq(bookings.id, contract.bookingId)).limit(1);
      if (!workflow || !workflow.completedAt ||
          !["customer_confirmed", "waiting_settlement", "settled", "completed"].includes(workflow.status)) {
        return { kind: "pending_or_disputed" } as const;
      }
    } else {
      return { kind: "not_eligible", reason: "CONTRACT_ORIGIN_MISSING" } as const;
    }
    await tx.execute(sql`SELECT public.karixo_try_claim_first_contract_commission(${contractId})`);
    const [redemption] = await tx.select().from(specialistFirstCommissionRedemptions)
      .where(eq(specialistFirstCommissionRedemptions.contractId, contractId)).limit(1);
    if (redemption) {
      if (redemption.amountVersionId !== latest.id || latest.status !== "approved" || latest.amountKind !== "final") {
        return { kind: "not_eligible", reason: "FREE_BENEFIT_SNAPSHOT_MISMATCH" } as const;
      }
      return { kind: "exempt", policyVersion: redemption.policyVersion,
        finalAmountMinor: redemption.finalAmountMinor, currency: redemption.currency } as const;
    }

    const version = mapAmountVersion(latest);
    const [policy] = await tx.select().from(feePolicies).where(and(
      eq(feePolicies.id, contract.feePolicyId ?? ""),
      eq(feePolicies.version, contract.feePolicyVersion),
    )).limit(1);
    if (!policy || !contract.feePolicyId) return { kind: "not_eligible", reason: "FROZEN_FEE_POLICY_MISSING" } as const;

    const feePolicy: FeePolicy = {
      id: policy.id,
      version: policy.version,
      name: policy.name,
      customerFeeType: "percentage",
      customerFeeValue: 0,
      specialistFeeType: policy.specialistFeeType === "fixed" ? "fixed" : "percentage",
      specialistFeeValue: Number(policy.specialistFeeValue),
      minFeeMinor: toMinorAllowZero(policy.minFee),
      maxFeeMinor: policy.maxFee == null ? null : toMinorAllowZero(policy.maxFee),
      currency: policy.currency as CurrencyCode,
    };
    let calculation;
    try {
      calculation = calculateFinalCommissionInvoice({
        version,
        policy: feePolicy,
        visitFeeCommissionable: policy.visitFeeCommissionable,
      });
    } catch (error) {
      return { kind: "not_eligible", reason: error instanceof Error ? error.message : "INVOICE_NOT_ELIGIBLE" } as const;
    }

    const invoiceNumber = `karixo-commission-${contract.id}-${latest.revision}`;
    const idempotencyKey = `commission-invoice:${contract.id}`;
    const issuedAt = new Date();
    const dueAt = new Date(issuedAt.getTime() + policy.commissionInvoiceDueHours * 60 * 60 * 1000);
    const graceUntil = policy.commissionGraceHours == null
      ? null
      : new Date(dueAt.getTime() + policy.commissionGraceHours * 60 * 60 * 1000);
    const [invoice] = await tx.insert(commissionInvoices).values({
      invoiceNumber,
      contractId: contract.id,
      amountVersionId: latest.id,
      specialistId: contract.specialistId,
      specialistUserId: contract.specialistUserId,
      feePolicyId: policy.id,
      feePolicyVersion: policy.version,
      feeType: feePolicy.specialistFeeType,
      feeValue: policy.specialistFeeValue,
      serviceAmountMinor: version.amountMinor,
      visitFeeMinor: version.visitFeeMinor,
      commissionBaseMinor: calculation.baseAmountMinor,
      amountMinor: calculation.quote.specialistFeeMinor,
      currency: contract.currency,
      issuedAt,
      dueAt,
      graceUntil,
      status: "issued",
      createdBy: opts?.createdByUserId ?? identity.subject,
      idempotencyKey,
    }).returning();
    return { kind: "created", invoice } as const;
  });
}
