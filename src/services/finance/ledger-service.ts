// ─── KARIXO LEDGER SERVICE ─────────────────────────────────────────────────
// Append-only financial events. Callers never UPDATE or DELETE a posted row.
// Wallet cache rows are refreshed from SUM(ledger), never via balance +=.

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { ledgerEntries, wallets, financialAuditLogs } from "@/db/schema";
import type { LedgerPost } from "@/core/finance/ledgerTypes";
import {
  PLATFORM_CURRENCY,
  toDecimalString,
  toMinorAllowZero,
  type CurrencyCode,
} from "@/core/finance/money";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Conn = typeof db | Tx;

export interface PayableSnapshot {
  userId: string;
  availableMinor: bigint;
  pendingMinor: bigint;
  currency: CurrencyCode;
}

export class PayableLedgerIntegrityError extends Error {
  constructor(readonly code: "PAYABLE_LEDGER_INVALID" | "PAYABLE_LEDGER_NEGATIVE") {
    super(code);
    this.name = "PayableLedgerIntegrityError";
  }
}

function newGroupId(): string {
  return crypto.randomUUID();
}

export async function postLedgerEntry(conn: Conn, post: LedgerPost): Promise<string> {
  const amountMinor = post.amountMinor;
  if (amountMinor <= 0n) throw new Error("INVALID_AMOUNT");
  const [row] = await conn
    .insert(ledgerEntries)
    .values({
      transactionId: post.transactionId ?? newGroupId(),
      contractId: post.contractId ?? null,
      requestId: post.requestId ?? null,
      paymentId: post.paymentId ?? null,
      refundId: post.refundId ?? null,
      settlementId: post.settlementId ?? null,
      actorId: post.actorId,
      entryType: post.entryType,
      amount: toDecimalString(amountMinor),
      amountMinor: Number(amountMinor),
      currency: post.currency,
      direction: post.direction,
      account: post.account,
      reference: post.reference ?? null,
      providerReference: post.providerReference ?? null,
      status: post.status ?? "posted",
      metadata: post.metadata ?? {},
    })
    .returning({ id: ledgerEntries.id });
  return row.id;
}

export async function computePayables(conn: Conn, userId: string): Promise<PayableSnapshot> {
  // One statement snapshot for both accounts. Mixed currency, legacy invalid
  // amounts, and negative balances are review cases, not spendable balances.
  const { rows: [row] } = await conn.execute(sql`
    SELECT coalesce(sum(n) FILTER (WHERE account = 'specialist_payable_settled'), 0)::text AS available,
           coalesce(sum(n) FILTER (WHERE account = 'specialist_payable_pending'), 0)::text AS pending,
           coalesce(bool_or(currency <> 'TOMAN' OR amount_minor <= 0 OR amount <> amount_minor), false) AS invalid
    FROM (
      SELECT account, CASE WHEN direction = 'credit' THEN amount_minor::numeric ELSE -amount_minor::numeric END AS n,
             currency, amount, amount_minor
      FROM public.ledger_entries
      WHERE actor_id = ${userId} AND status = 'posted'
        AND account IN ('specialist_payable_settled', 'specialist_payable_pending')
    ) entries
  `);
  if (!row || row.invalid !== false || typeof row.available !== "string" || typeof row.pending !== "string") {
    throw new PayableLedgerIntegrityError("PAYABLE_LEDGER_INVALID");
  }
  const availableMinor = BigInt(row.available);
  const pendingMinor = BigInt(row.pending);
  if (availableMinor < 0n || pendingMinor < 0n) throw new PayableLedgerIntegrityError("PAYABLE_LEDGER_NEGATIVE");
  return { userId, availableMinor, pendingMinor, currency: PLATFORM_CURRENCY };
}

/** Called under the shared wallet row lock; write the cache once per operation. */
export async function refreshPayableCache(tx: Tx, userId: string): Promise<PayableSnapshot> {
  const snap = await computePayables(tx, userId);
  const [updated] = await tx.update(wallets).set({
    availableBalance: toDecimalString(snap.availableMinor),
    lockedBalance: toDecimalString(snap.pendingMinor),
    currency: PLATFORM_CURRENCY,
    updatedAt: new Date(),
  }).where(eq(wallets.userId, userId)).returning({ id: wallets.id });
  if (!updated) throw new Error("PAYABLE_CACHE_MISSING");
  return snap;
}

export async function writeFinancialAudit(input: {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeState?: unknown;
  afterState?: unknown;
  amountMinor?: bigint;
  currency?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(financialAuditLogs).values({
      actorId: input.actorId ?? null,
      actorRole: input.actorRole ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      beforeState: input.beforeState ?? null,
      afterState: input.afterState ?? null,
      amountMinor: input.amountMinor != null ? Number(input.amountMinor) : null,
      currency: input.currency ?? PLATFORM_CURRENCY,
      reason: input.reason ?? null,
      metadata: input.metadata ?? {},
    });
  } catch {
    // Audit must never break the originating operation.
  }
}

export { toMinorAllowZero };
