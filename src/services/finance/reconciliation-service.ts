// ─── KARIXO FINANCIAL RECONCILIATION SERVICE ──────────────────────────────
// Compares internal financial records against each other to detect:
//   - Missing ledger entries for completed payments
//   - Amount mismatches between payments and escrows
//   - Status inconsistencies between related records
//   - Duplicate provider references
//   - Orphaned records
//
// This is a READ-ONLY audit service. It does NOT:
//   - Modify any financial records
//   - Create fake payments or settlements
//   - Move money between accounts
//   - Auto-correct discrepancies
//
// Discrepancies are recorded in reconciliation_records for human review.

import { and, eq, sql, count, sum, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  payments,
  transactions,
  escrows,
  refunds,
  settlements,
  ledgerEntries,
  reconciliationRecords,
} from "@/db/schema";

export interface Discrepancy {
  type:
    | "missing_ledger"
    | "amount_mismatch"
    | "status_inconsistency"
    | "duplicate_reference"
    | "orphaned_record"
    | "missing_transaction";
  severity: "low" | "medium" | "high" | "critical";
  entityType: string;
  entityId: string;
  details: string;
  metadata?: Record<string, unknown>;
}

export interface ReconciliationReport {
  runAt: string;
  totalChecks: number;
  discrepancies: Discrepancy[];
  summary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
}

/**
 * Runs a full reconciliation check across all financial tables.
 * Returns a report of any discrepancies found.
 */
export async function runReconciliation(): Promise<ReconciliationReport> {
  const discrepancies: Discrepancy[] = [];

  // ── Check 1: Paid payments without corresponding transaction ──────────
  const paidPaymentsWithoutTxn = await db
    .select({
      paymentId: payments.id,
      requestId: payments.requestId,
      amount: payments.amount,
      status: payments.status,
    })
    .from(payments)
    .leftJoin(transactions, eq(transactions.paymentId, payments.id))
    .where(
      and(
        inArray(payments.status, ["paid", "held_in_escrow", "settled"]),
        isNull(transactions.id)
      )
    );

  for (const p of paidPaymentsWithoutTxn) {
    discrepancies.push({
      type: "missing_transaction",
      severity: "critical",
      entityType: "payment",
      entityId: p.paymentId,
      details: `Payment ${p.paymentId} is ${p.status} but has no corresponding transaction record`,
      metadata: { requestId: p.requestId, amount: p.amount },
    });
  }

  // ── Check 2: Escrow amount vs payment amount mismatch ─────────────────
  const escrowPaymentMismatch = await db
    .select({
      escrowId: escrows.id,
      escrowAmount: escrows.amount,
      paymentId: payments.id,
      paymentAmount: payments.amount,
      requestId: escrows.requestId,
    })
    .from(escrows)
    .innerJoin(payments, eq(payments.requestId, escrows.requestId))
    .where(
      and(
        sql`${escrows.amount} != ${payments.amount}`,
        inArray(payments.status, ["paid", "held_in_escrow"])
      )
    );

  for (const m of escrowPaymentMismatch) {
    discrepancies.push({
      type: "amount_mismatch",
      severity: "high",
      entityType: "escrow",
      entityId: m.escrowId,
      details: `Escrow amount (${m.escrowAmount}) does not match payment amount (${m.paymentAmount})`,
      metadata: { paymentId: m.paymentId, requestId: m.requestId },
    });
  }

  // ── Check 3: Duplicate gateway references ─────────────────────────────
  const duplicateRefs = await db
    .select({
      gatewayRef: payments.gatewayRef,
      count: count(),
    })
    .from(payments)
    .where(sql`${payments.gatewayRef} IS NOT NULL AND ${payments.gatewayRef} != ''`)
    .groupBy(payments.gatewayRef)
    .having(sql`count(*) > 1`);

  for (const d of duplicateRefs) {
    discrepancies.push({
      type: "duplicate_reference",
      severity: "high",
      entityType: "payment",
      entityId: d.gatewayRef ?? "unknown",
      details: `Gateway reference "${d.gatewayRef}" is used by ${d.count} payments`,
    });
  }

  // ── Check 4: Settled escrows without settlement record ────────────────
  const settledWithoutSettlement = await db
    .select({
      escrowId: escrows.id,
      requestId: escrows.requestId,
      specialistId: escrows.specialistId,
    })
    .from(escrows)
    .leftJoin(settlements, eq(settlements.transactionId, sql`${escrows.transactionId}`))
    .where(
      and(
        eq(escrows.status, "settled"),
        isNull(settlements.id)
      )
    );

  for (const s of settledWithoutSettlement) {
    discrepancies.push({
      type: "missing_ledger",
      severity: "medium",
      entityType: "escrow",
      entityId: s.escrowId,
      details: `Escrow ${s.escrowId} is settled but has no settlement record`,
      metadata: { requestId: s.requestId, specialistId: s.specialistId },
    });
  }

  // ── Check 5: Completed refunds without ledger entry ────────────────────
  const completedRefunds = await db
    .select({
      refundId: refunds.id,
      requestId: refunds.requestId,
      amount: refunds.amount,
    })
    .from(refunds)
    .where(eq(refunds.status, "completed"));

  for (const r of completedRefunds) {
    // Check if there's a corresponding ledger entry
    const [ledger] = await db
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.refundId, r.refundId),
          eq(ledgerEntries.entryType, "refund_completed")
        )
      )
      .limit(1);

    if (!ledger) {
      discrepancies.push({
        type: "missing_ledger",
        severity: "medium",
        entityType: "refund",
        entityId: r.refundId,
        details: `Completed refund ${r.refundId} has no refund_completed ledger entry`,
        metadata: { requestId: r.requestId, amount: r.amount },
      });
    }
  }

  // ── Summary ───────────────────────────────────────────────────────────
  const summary = {
    critical: discrepancies.filter((d) => d.severity === "critical").length,
    high: discrepancies.filter((d) => d.severity === "high").length,
    medium: discrepancies.filter((d) => d.severity === "medium").length,
    low: discrepancies.filter((d) => d.severity === "low").length,
  };

  return {
    runAt: new Date().toISOString(),
    totalChecks: 5,
    discrepancies,
    summary,
  };
}

/**
 * Records a discrepancy in the reconciliation_records table for audit.
 * Does NOT attempt to fix the issue — human review is required.
 */
export async function recordDiscrepancy(discrepancy: Discrepancy): Promise<void> {
  await db.insert(reconciliationRecords).values({
    provider: "internal",
    karixoRef: `${discrepancy.entityType}:${discrepancy.entityId}`,
    providerRef: null,
    amountMinor: null,
    currency: "TOMAN",
    matchStatus: discrepancy.type,
    notes: JSON.stringify({
      severity: discrepancy.severity,
      details: discrepancy.details,
      metadata: discrepancy.metadata,
    }),
  });
}

/**
 * Runs reconciliation and records all discrepancies.
 * Returns the report for API response.
 */
export async function runAndRecordReconciliation(): Promise<ReconciliationReport> {
  const report = await runReconciliation();

  // Record each discrepancy (non-blocking, best-effort)
  for (const d of report.discrepancies) {
    try {
      await recordDiscrepancy(d);
    } catch (err) {
      console.error("[reconciliation] Failed to record discrepancy:", err);
    }
  }

  return report;
}
