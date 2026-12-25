// ─── MARKETPLACE V2 COMPLETION DECLARATION ────────────────────────────────
// The specialist's «تأیید پایان خدمت» for v2_direct contracts: declares the
// final amount actually received directly from the customer and records it as
// a specialist-approved final amount version. The workflow row moves to
// service_completed / completed in the SAME transaction, and the commission
// obligation settles AT DECLARATION: the first-project exemption is claimed
// or the commission invoice is issued atomically with the declaration, so
// the specialist lock activates immediately. The customer's later
// confirmation only records satisfaction / final closure (and enables
// review); it never gates the commission. Money never enters Karixo for the
// service itself — only the specialist's commission obligation is created.
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  bookings,
  commissionInvoices,
  contractAmountVersions,
  disputes,
  requests,
  serviceContracts,
  specialistFirstCommissionRedemptions,
  specialistProfiles,
} from "@/db/schema";
import { withRlsUserTransaction, type RlsUserIdentity } from "@/db/rls-identity";
import { validatePricingBreakdown } from "@/core/finance/contract-amounts";
import { appendFinancialAudit } from "@/services/finance/ledger-service";
import { issueCommissionInvoice, issueCommissionInvoiceInTx, type IssueCommissionInvoiceResult } from "@/services/finance/commission-invoice-service";

export type DeclareV2CompletionInput = {
  identity: RlsUserIdentity;
  /** The exact user pressing «تأیید پایان خدمت» (must be the contract specialist). */
  actorUserId: string;
  origin: "request" | "booking";
  originId: string;
  finalAmountMinor: bigint;
  currency: string;
  note?: string;
};

/** Commission outcome settled atomically with the specialist's declaration. */
export type V2CommissionOutcome =
  | { status: "issued"; invoiceId: string; amountMinor: bigint; currency: string; paid?: boolean }
  | { status: "exempt" }
  | { status: "none_due" }
  | { status: "already_invoiced" };

export type DeclareV2CompletionResult =
  | { kind: "declared"; contractId: string; versionId: string; revision: number; commission: V2CommissionOutcome }
  | { kind: "already_declared"; contractId: string; versionId: string; revision: number; versionStatus: string; invoiced: boolean; commission: V2CommissionOutcome }
  | { kind: "not_found" }
  | { kind: "not_specialist" }
  | { kind: "legacy_contract" }
  | { kind: "already_invoiced"; invoiceId: string }
  | { kind: "amount_disputed" }
  | { kind: "open_dispute" }
  | { kind: "workflow_conflict" }
  | { kind: "invalid_amount"; reason: string };

const REQUEST_TERMINAL = ["cancelled", "disputed", "settled", "customer_confirmed", "waiting_settlement"];
const BOOKING_TERMINAL = ["completed", "cancelled", "customer_confirmed", "waiting_settlement", "settled"];

function isV2Declaration(details: unknown): boolean {
  return (
    typeof details === "object" &&
    details !== null &&
    (details as Record<string, unknown>).source === "v2_completion_declaration"
  );
}

/** JSON-safe shape for route responses (bigint → string). */
export function serializeV2CommissionOutcome(commission: V2CommissionOutcome): Record<string, unknown> {
  return commission.status === "issued"
    ? {
        status: "issued",
        invoiceId: commission.invoiceId,
        amountMinor: commission.amountMinor.toString(),
        currency: commission.currency,
        ...(commission.paid ? { paid: true } : {}),
      }
    : { status: commission.status };
}

function mapCommissionOutcome(result: IssueCommissionInvoiceResult): V2CommissionOutcome | null {
  switch (result.kind) {
    case "created":
    case "existing":
      return {
        status: "issued",
        invoiceId: result.invoice.id,
        amountMinor: result.invoice.amountMinor,
        currency: result.invoice.currency,
        ...(result.invoice.status === "paid" ? { paid: true } : {}),
      };
    case "exempt":
      return { status: "exempt" };
    case "already_invoiced":
      return { status: "already_invoiced" };
    case "not_eligible":
      return result.reason === "NO_COMMISSION_DUE" ? { status: "none_due" } : null;
    default:
      return null;
  }
}

export async function declareV2Completion(input: DeclareV2CompletionInput): Promise<DeclareV2CompletionResult> {
  // Breakdown validity is pure computation — fail before opening the tx.
  try {
    validatePricingBreakdown({
      pricingModel: "fixed",
      amountKind: "final",
      amountMinor: input.finalAmountMinor,
      budgetCapMinor: null,
      visitFeeMinor: 0n,
      visitFeeTreatment: "included",
      serviceOutcome: "completed",
      pricingDetails: {
        source: "v2_completion_declaration",
        directReceiptConfirmed: true,
        note: input.note ?? null,
      },
    });
  } catch (error) {
    return { kind: "invalid_amount", reason: error instanceof Error ? error.message : "INVALID_AMOUNT" };
  }

  return withRlsUserTransaction(db, input.identity, async (tx) => {
    const originColumn = input.origin === "request" ? serviceContracts.requestId : serviceContracts.bookingId;
    const [contract] = await tx
      .select({
        id: serviceContracts.id,
        specialistId: serviceContracts.specialistId,
        specialistUserId: specialistProfiles.userId,
        customerUserId: serviceContracts.customerUserId,
        currency: serviceContracts.currency,
        workflowVersion: serviceContracts.workflowVersion,
        requestId: serviceContracts.requestId,
        bookingId: serviceContracts.bookingId,
      })
      .from(serviceContracts)
      .innerJoin(specialistProfiles, eq(specialistProfiles.id, serviceContracts.specialistId))
      .where(eq(originColumn, input.originId))
      .limit(1);
    if (!contract) return { kind: "not_found" as const };
    if (contract.specialistUserId !== input.actorUserId || contract.specialistUserId !== input.identity.subject) {
      return { kind: "not_specialist" as const };
    }
    if (contract.workflowVersion !== "v2_direct") return { kind: "legacy_contract" as const };
    if (input.currency !== contract.currency) return { kind: "invalid_amount", reason: "CURRENCY_MISMATCH" } as const;

    // Serialize with amount-version proposals/approvals and invoice issuance.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`contract-amount:${contract.id}`}, 0))`);

    // A PAID commission settles this contract for good: no new declaration
    // (and no second obligation) is possible. An unpaid invoice tied to an
    // older amount is NOT a blocker — the ensure step after stamping this
    // declaration voids and replaces it when the amount was revised.
    const [paidInvoice] = await tx
      .select({ id: commissionInvoices.id })
      .from(commissionInvoices)
      .where(and(eq(commissionInvoices.contractId, contract.id), eq(commissionInvoices.status, "paid")))
      .limit(1);
    if (paidInvoice) return { kind: "already_invoiced", invoiceId: paidInvoice.id } as const;

    const versions = await tx
      .select()
      .from(contractAmountVersions)
      .where(eq(contractAmountVersions.contractId, contract.id))
      .orderBy(desc(contractAmountVersions.revision));
    const latest = versions[0];
    if (latest?.status === "disputed") return { kind: "amount_disputed" as const };

    // Idempotent retry: this specialist already declared completion (latest
    // revision is their declaration), or the final amount already reached
    // bilateral approval through the amount-version decision route. Either
    // way the commission outcome is ensured (never duplicated) and reported.
    const declared = versions.find(
      (v) => v.amountKind === "final" && isV2Declaration(v.pricingDetails) && v.revision === latest?.revision
        && (v.status === "pending" || v.status === "approved"),
    );
    const approvedFinal = latest?.status === "approved" && latest.amountKind === "final" ? latest : undefined;
    const settled = declared ?? approvedFinal;
    if (settled) {
      const ensured = await issueCommissionInvoiceInTx(tx, input.identity.subject, contract.id, {
        v2Declaration: true,
        replaceStaleUnpaid: true,
      });
      let commission = mapCommissionOutcome(ensured);
      if (!commission) {
        const [row] = await tx.select().from(commissionInvoices)
          .where(and(eq(commissionInvoices.contractId, contract.id), eq(commissionInvoices.amountVersionId, settled.id)))
          .limit(1);
        const [redemption] = await tx.select({ specialistId: specialistFirstCommissionRedemptions.specialistId })
          .from(specialistFirstCommissionRedemptions)
          .where(eq(specialistFirstCommissionRedemptions.contractId, contract.id)).limit(1);
        commission = row && row.status !== "voided"
          ? { status: "issued", invoiceId: row.id, amountMinor: row.amountMinor, currency: row.currency, ...(row.status === "paid" ? { paid: true } : {}) }
          : redemption
            ? { status: "exempt" as const }
            : row
              ? { status: "already_invoiced" as const }
              : { status: "none_due" as const };
      }
      return {
        kind: "already_declared" as const,
        contractId: contract.id,
        versionId: settled.id,
        revision: settled.revision,
        versionStatus: settled.status,
        invoiced: commission.status === "issued",
        commission,
      };
    }

    // Workflow guards: no open dispute, workflow not terminal/cancelled.
    if (contract.requestId) {
      const [workflow] = await tx
        .select({ status: requests.status, completedAt: requests.completedAt })
        .from(requests)
        .where(eq(requests.id, contract.requestId))
        .limit(1);
      const [openDispute] = await tx
        .select({ id: disputes.id })
        .from(disputes)
        .where(and(eq(disputes.requestId, contract.requestId), sql`${disputes.status} <> 'closed'`))
        .limit(1);
      if (openDispute) return { kind: "open_dispute" as const };
      if (!workflow || REQUEST_TERMINAL.includes(workflow.status)) return { kind: "workflow_conflict" as const };
    } else if (contract.bookingId) {
      const [workflow] = await tx
        .select({ status: bookings.status })
        .from(bookings)
        .where(eq(bookings.id, contract.bookingId))
        .limit(1);
      if (!workflow || BOOKING_TERMINAL.includes(workflow.status)) return { kind: "workflow_conflict" as const };
    }

    const now = new Date();
    const revision = (latest?.revision ?? 0) + 1;

    // Advance the workflow row FIRST, in the same transaction: the
    // contract_amount_versions guard trigger requires a completed-family
    // workflow status before a final amount version may exist, and requires
    // approval stamps to be applied by UPDATE (never at INSERT). No escrow
    // deadline is created for v2. Bookings move straight to `completed`
    // (the guard's completed-family list); the customer confirmation action
    // still transitions completed → customer_confirmed.
    if (contract.requestId) {
      const [updated] = await tx
        .update(requests)
        .set({
          status: "service_completed",
          completedAt: now,
          ...(input.note ? { completionNote: input.note.slice(0, 2000) } : {}),
          updatedAt: now,
        })
        .where(eq(requests.id, contract.requestId))
        .returning({ id: requests.id });
      if (!updated) throw new Error("V2_REQUEST_COMPLETION_UPDATE_FAILED");
    } else if (contract.bookingId) {
      const [updated] = await tx
        .update(bookings)
        .set({ status: "completed", completedAt: now, updatedAt: now })
        .where(eq(bookings.id, contract.bookingId))
        .returning({ id: bookings.id });
      if (!updated) throw new Error("V2_BOOKING_COMPLETION_UPDATE_FAILED");
    }

    // One pending version per contract: supersede the previous pending
    // (e.g. a booking's revision-1 estimate) exactly like the
    // amount-versions POST route does.
    const pending = versions.find((v) => v.status === "pending");
    if (pending) {
      await tx
        .update(contractAmountVersions)
        .set({ status: "superseded", supersededByRevision: revision })
        .where(eq(contractAmountVersions.id, pending.id));
    }

    // Insert with NULL approval stamps (guard-enforced), then stamp the
    // specialist's approval by UPDATE — the declaration itself.
    const [inserted] = await tx
      .insert(contractAmountVersions)
      .values({
        contractId: contract.id,
        revision,
        pricingModel: "fixed",
        amountKind: "final",
        amountMinor: input.finalAmountMinor,
        currency: contract.currency,
        budgetCapMinor: null,
        visitFeeMinor: 0n,
        visitFeeTreatment: "included",
        serviceOutcome: "completed",
        pricingDetails: {
          source: "v2_completion_declaration",
          directReceiptConfirmed: true,
          note: input.note ?? null,
          declaredAt: now.toISOString(),
        },
        proposedByUserId: input.actorUserId,
        status: "pending",
      })
      .returning({ id: contractAmountVersions.id });
    if (!inserted) return { kind: "workflow_conflict" as const };
    const [stamped] = await tx
      .update(contractAmountVersions)
      .set({ specialistApprovedAt: now })
      .where(and(eq(contractAmountVersions.id, inserted.id), eq(contractAmountVersions.status, "pending")))
      .returning({ id: contractAmountVersions.id });
    if (!stamped) throw new Error("V2_DECLARATION_STAMP_FAILED");

    // Settle the commission obligation atomically with the declaration:
    // claim the first-project exemption or issue the invoice right now, so
    // the specialist lock activates the moment the declaration commits.
    // A hard issuance failure rolls the whole declaration back — a declared
    // completion without its commission outcome must never persist.
    const issued = await issueCommissionInvoiceInTx(tx, input.identity.subject, contract.id, {
      v2Declaration: true,
      replaceStaleUnpaid: true,
    });
    const commission = mapCommissionOutcome(issued);
    if (!commission) {
      throw new Error(`V2_COMMISSION_ISSUANCE_FAILED:${issued.kind}`);
    }

    await appendFinancialAudit(tx, {
      actorId: input.actorUserId,
      actorRole: "specialist",
      action: "v2_completion_declared",
      entityType: "contract",
      entityId: contract.id,
      amountMinor: input.finalAmountMinor,
      currency: contract.currency,
      reason: input.note ?? undefined,
      afterState: { revision, amountKind: "final", directReceiptConfirmed: true, commission: commission.status },
    });
    if ((issued.kind === "created") && commission.status === "issued") {
      await appendFinancialAudit(tx, {
        actorId: input.actorUserId,
        actorRole: "specialist",
        action: "v2_commission_invoice_issued_at_declaration",
        entityType: "commission_invoice",
        entityId: commission.invoiceId,
        amountMinor: commission.amountMinor,
        currency: commission.currency,
        afterState: {
          contractId: contract.id,
          revision,
          trigger: "specialist_declaration",
          replacedInvoiceIds: issued.replacedInvoiceIds ?? [],
        },
      });
    }

    return { kind: "declared" as const, contractId: contract.id, versionId: inserted.id, revision, commission };
  });
}

export type FinalizeV2CompletionResult =
  | { kind: "finalized"; contractId: string; versionId: string; invoice: IssueCommissionInvoiceResult }
  | { kind: "not_found" }
  | { kind: "not_participant" }
  | { kind: "legacy_contract" }
  | { kind: "no_declaration" }
  | { kind: "already_finalized"; contractId: string; versionId: string; invoice: IssueCommissionInvoiceResult };

/**
 * Customer confirmation of a v2 completion: records satisfaction by stamping
 * the customer's approval on the declared final amount (final closure +
 * review eligibility). The commission obligation already settled at the
 * specialist's declaration (0137); the issuance step here is an idempotent
 * ensure that only fires for rows declared before that change (or not at
 * all exempt/invoiced), replacing a stale unpaid invoice if the amount was
 * revised in the meantime. It runs in its own transaction after the
 * approval commits and is safely retryable.
 */
export async function finalizeV2Completion(
  identity: RlsUserIdentity,
  contractId: string,
): Promise<FinalizeV2CompletionResult> {
  const approved = await withRlsUserTransaction(db, identity, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`contract-amount:${contractId}`}, 0))`);
    const [contract] = await tx
      .select({
        id: serviceContracts.id,
        customerUserId: serviceContracts.customerUserId,
        workflowVersion: serviceContracts.workflowVersion,
        specialistUserId: specialistProfiles.userId,
      })
      .from(serviceContracts)
      .innerJoin(specialistProfiles, eq(specialistProfiles.id, serviceContracts.specialistId))
      .where(eq(serviceContracts.id, contractId))
      .limit(1);
    if (!contract) return { kind: "not_found" as const };
    if (contract.workflowVersion !== "v2_direct") return { kind: "legacy_contract" as const };
    const isParticipant = identity.subject === contract.customerUserId || identity.subject === contract.specialistUserId;
    if (!isParticipant) return { kind: "not_participant" as const };

    const versions = await tx
      .select()
      .from(contractAmountVersions)
      .where(eq(contractAmountVersions.contractId, contractId))
      .orderBy(desc(contractAmountVersions.revision));
    const latest = versions[0];
    if (!latest) return { kind: "no_declaration" as const };

    if (latest.status === "approved" && latest.amountKind === "final" && isV2Declaration(latest.pricingDetails)) {
      // Approval already recorded (e.g. the amount-version decision route);
      // invoice issuance below is the retryable step.
      return { kind: "already_finalized" as const, versionId: latest.id, specialistUserId: contract.specialistUserId };
    }
    if (
      latest.status !== "pending" ||
      latest.amountKind !== "final" ||
      !isV2Declaration(latest.pricingDetails) ||
      !latest.specialistApprovedAt
    ) {
      return { kind: "no_declaration" as const };
    }
    if (latest.customerApprovedAt) {
      return { kind: "already_finalized" as const, versionId: latest.id, specialistUserId: contract.specialistUserId };
    }
    const [updated] = await tx
      .update(contractAmountVersions)
      .set({ customerApprovedAt: new Date(), status: "approved" })
      .where(and(eq(contractAmountVersions.id, latest.id), eq(contractAmountVersions.status, "pending")))
      .returning({ id: contractAmountVersions.id });
    if (!updated) {
      // Lost a concurrent approval race — treat as already finalized and let
      // the idempotent issuance below settle the outcome.
      return { kind: "already_finalized" as const, versionId: latest.id, specialistUserId: contract.specialistUserId };
    }
    return { kind: "approved" as const, versionId: latest.id, specialistUserId: contract.specialistUserId };
  });

  if (approved.kind === "not_found" || approved.kind === "legacy_contract" || approved.kind === "not_participant" || approved.kind === "no_declaration") {
    return approved;
  }

  // The INSERT policy + guard trigger on commission_invoices require the
  // specialist's own bound identity and created_by (the obligation is the
  // specialist's); participation was verified above. The real trigger actor
  // (the confirming customer) is recorded in the financial audit trail.
  const invoice = await issueCommissionInvoice(
    { kind: "user", subject: approved.specialistUserId },
    contractId,
    { allowParticipantTrigger: true, replaceStaleUnpaid: true },
  );
  if (invoice.kind === "created" && identity.subject !== approved.specialistUserId) {
    try {
      await withRlsUserTransaction(db, identity, async (tx) => {
        await appendFinancialAudit(tx, {
          actorId: identity.subject,
          actorRole: "client",
          action: "v2_completion_confirmed_invoice_issued",
          entityType: "commission_invoice",
          entityId: invoice.invoice.id,
          amountMinor: invoice.invoice.amountMinor,
          currency: invoice.invoice.currency,
          afterState: { contractId, attemptTrigger: "customer_confirmation_fallback" },
        });
      });
    } catch (error) {
      console.error("[v2-finalize] trigger audit failed", error);
    }
  }
  return {
    kind: approved.kind === "approved" ? "finalized" : "already_finalized",
    contractId,
    versionId: approved.versionId,
    invoice,
  };
}

/** Parse a client-supplied final amount into integer minor units (Toman). */
export function parseFinalAmountMinor(value: unknown): bigint | null {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    return BigInt(value);
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    try {
      const parsed = BigInt(value.trim());
      return parsed > 0n ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Unused-import guard for status lists referenced by future additions. */
export const _v2TerminalStatuses = { REQUEST_TERMINAL, BOOKING_TERMINAL } as const;
/** Re-exported for route-side existence checks that need a fresh invoice read. */
export { inArray };
