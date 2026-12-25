import { and, desc, eq, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, commissionInvoices, contractAmountVersions, disputes, feePolicies, requests, serviceContracts, specialistFirstCommissionRedemptions, specialistProfiles } from "@/db/schema";
import { withRlsUserTransaction, type DatabaseTransaction, type RlsUserIdentity } from "@/db/rls-identity";
import { calculateFinalCommissionInvoice, type ContractAmountVersion } from "@/core/finance/contract-amounts";
import { toMinorAllowZero, type CurrencyCode } from "@/core/finance/money";
import type { FeePolicy } from "@/core/finance/feeEngine";

export type IssueCommissionInvoiceResult =
  | { kind: "created" | "existing"; invoice: typeof commissionInvoices.$inferSelect; replacedInvoiceIds?: string[] }
  | { kind: "not_found" }
  | { kind: "not_specialist" }
  | { kind: "pending_or_disputed" }
  | { kind: "not_eligible"; reason: string }
  | { kind: "already_invoiced" }
  | { kind: "exempt"; policyVersion: number; finalAmountMinor: bigint; currency: string };

export type IssueCommissionInvoiceOptions = {
  // v2 completion: the trigger is an already-authorised participant action
  // (customer confirming completion, or the specialist's own declaration).
  // The caller MUST have verified participation before passing this;
  // createdByUserId records the actual trigger actor for audit.
  allowParticipantTrigger?: boolean;
  createdByUserId?: string;
  // Marketplace v2 (0137): settle the commission at the specialist's
  // completion declaration, before the customer's confirmation. The latest
  // final version may be specialist-approved + pending (customer stamp
  // outstanding); the DB guards accept exactly that state for v2_direct.
  v2Declaration?: boolean;
  // When an active unpaid invoice exists for an older amount version (the
  // final amount was revised after issuance), void it and issue a fresh
  // per-version invoice instead of reporting already_invoiced. Voided rows
  // are preserved; only the specialist's own bound identity may replace.
  replaceStaleUnpaid?: boolean;
};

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

const ACTIVE_INVOICE_STATUSES = ["issued", "overdue"] as const;

/**
 * Core issuance inside a caller-owned RLS transaction whose bound identity
 * is `subject`. The declaration path runs this in the SAME transaction as
 * the specialist's completion declaration, so the invoice (or the
 * first-project exemption claim) commits atomically with the declaration.
 */
export async function issueCommissionInvoiceInTx(
  tx: DatabaseTransaction,
  subject: string,
  contractId: string,
  opts?: IssueCommissionInvoiceOptions,
): Promise<IssueCommissionInvoiceResult> {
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
    workflowVersion: serviceContracts.workflowVersion,
    specialistUserId: specialistProfiles.userId,
  }).from(serviceContracts)
    .innerJoin(specialistProfiles, eq(specialistProfiles.id, serviceContracts.specialistId))
    .where(eq(serviceContracts.id, contractId)).limit(1);
  if (!contract) return { kind: "not_found" } as const;
  if (!opts?.allowParticipantTrigger && contract.specialistUserId !== subject) return { kind: "not_specialist" } as const;

  const invoices = await tx.select().from(commissionInvoices)
    .where(eq(commissionInvoices.contractId, contractId));
  const [latest] = await tx.select().from(contractAmountVersions)
    .where(eq(contractAmountVersions.contractId, contractId))
    .orderBy(desc(contractAmountVersions.revision)).limit(1);
  if (!latest || latest.status === "disputed") return { kind: "pending_or_disputed" } as const;

  // Issuability of the latest version. Legacy mode keeps the historical
  // pending-or-disputed rejection; v2 declaration mode additionally accepts
  // the specialist-approved pending final awaiting customer confirmation.
  if (opts?.v2Declaration) {
    const issuable = latest.amountKind === "final" && !!latest.specialistApprovedAt
      && ((latest.status === "pending" && !latest.customerApprovedAt)
        || (latest.status === "approved" && !!latest.customerApprovedAt));
    if (!issuable) return { kind: "pending_or_disputed" } as const;
  } else if (latest.status === "pending") {
    return { kind: "pending_or_disputed" } as const;
  }

  const sameVersion = invoices.find((invoice) => invoice.amountVersionId === latest.id);
  if (sameVersion && sameVersion.status !== "voided") {
    return { kind: "existing", invoice: sameVersion } as const;
  }
  if (sameVersion) {
    // Voided for this exact version (e.g. administrative waiver): terminal.
    // A waived obligation is never silently resurrected by a later ensure.
    return { kind: "already_invoiced" } as const;
  }
  if (invoices.some((invoice) => invoice.status === "paid")) {
    // Commission already settled for an earlier final amount; a later
    // amount revision does not create a second obligation.
    return { kind: "already_invoiced" } as const;
  }
  const activeStale = invoices.filter(
    (invoice) => invoice.amountVersionId !== latest.id
      && (ACTIVE_INVOICE_STATUSES as readonly string[]).includes(invoice.status),
  );
  if (invoices.length > 0) {
    const [conflictingRedemption] = await tx.select({ specialistId: specialistFirstCommissionRedemptions.specialistId })
      .from(specialistFirstCommissionRedemptions)
      .where(eq(specialistFirstCommissionRedemptions.contractId, contractId)).limit(1);
    if (conflictingRedemption) return { kind: "not_eligible", reason: "FREE_BENEFIT_INVOICE_CONFLICT" } as const;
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
    if (opts?.v2Declaration) {
      // The claim may have been recorded at declaration against the first
      // declared revision; a later dispute-driven revision stays exempt.
      if (latest.amountKind !== "final" || !latest.specialistApprovedAt) {
        return { kind: "not_eligible", reason: "FREE_BENEFIT_SNAPSHOT_MISMATCH" } as const;
      }
    } else if (redemption.amountVersionId !== latest.id || latest.status !== "approved" || latest.amountKind !== "final") {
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
      allowSpecialistApprovedOnly: opts?.v2Declaration === true,
    });
  } catch (error) {
    return { kind: "not_eligible", reason: error instanceof Error ? error.message : "INVOICE_NOT_ELIGIBLE" } as const;
  }

  // Replace stale active invoices (amount revised after issuance). Only the
  // specialist's own bound identity may void+reissue; everyone else sees the
  // historical already_invoiced outcome.
  const replacedInvoiceIds: string[] = [];
  if (activeStale.length > 0) {
    if (!opts?.replaceStaleUnpaid || subject !== contract.specialistUserId) {
      return { kind: "already_invoiced" } as const;
    }
    const voidedAt = new Date();
    for (const stale of activeStale) {
      await tx.update(commissionInvoices)
        .set({ status: "voided", voidedAt, voidReason: "amount_revised", voidedBy: subject })
        .where(and(
          eq(commissionInvoices.id, stale.id),
          inArray(commissionInvoices.status, [...ACTIVE_INVOICE_STATUSES]),
        ));
      replacedInvoiceIds.push(stale.id);
    }
  }

  const invoiceNumber = `karixo-commission-${contract.id}-${latest.revision}`;
  // First issuance keeps the legacy per-contract key; replacements (and any
  // issuance after a voided row exists) use the per-revision key the 0137
  // guard also accepts, so the preserved voided row never collides.
  const idempotencyKey = opts?.v2Declaration || invoices.length > 0
    ? `commission-invoice:${contract.id}:${latest.revision}`
    : `commission-invoice:${contract.id}`;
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
    createdBy: opts?.createdByUserId ?? subject,
    idempotencyKey,
  }).returning();
  return replacedInvoiceIds.length > 0
    ? { kind: "created", invoice, replacedInvoiceIds } as const
    : { kind: "created", invoice } as const;
}

export async function issueCommissionInvoice(
  identity: RlsUserIdentity,
  contractId: string,
  opts?: IssueCommissionInvoiceOptions,
): Promise<IssueCommissionInvoiceResult> {
  return withRlsUserTransaction(db, identity, (tx) =>
    issueCommissionInvoiceInTx(tx, identity.subject, contractId, opts));
}
