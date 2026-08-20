// ─── KARIXO LEDGER SERVICE ─────────────────────────────────────────────────
// Append-only financial events. Callers never UPDATE or DELETE a posted row.
// Wallet cache rows are refreshed from SUM(ledger), never via balance +=.

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { ledgerEntries, wallets, financialAuditLogs } from "@/db/schema";
import type { LedgerPost } from "@/core/finance/ledgerTypes";
import {
  PLATFORM_CURRENCY,
  fromMinor,
  toDecimalString,
  toMinorAllowZero,
  type CurrencyCode,
} from "@/core/finance/money";

type Conn = typeof db;

export interface PayableSnapshot {
  userId: string;
  availableMinor: bigint;
  pendingMinor: bigint;
  currency: CurrencyCode;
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

export async function sumAccount(
  conn: Conn,
  userId: string,
  account: string
): Promise<bigint> {
  const res = await conn.execute(sql`
    SELECT COALESCE(SUM(
      CASE WHEN direction = 'credit' THEN amount_minor ELSE -amount_minor END
    ), 0)::bigint AS n
    FROM ledger_entries
    WHERE actor_id = ${userId}
      AND account = ${account}
      AND status = 'posted'
  `);
  const n = (res.rows[0] as { n?: string | number | bigint } | undefined)?.n ?? 0;
  return BigInt(n);
}

export async function computePayables(conn: Conn, userId: string): Promise<PayableSnapshot> {
  const availableMinor = await sumAccount(conn, userId, "specialist_payable_settled");
  const pendingMinor = await sumAccount(conn, userId, "specialist_payable_pending");
  return {
    userId,
    availableMinor: availableMinor < 0n ? 0n : availableMinor,
    pendingMinor: pendingMinor < 0n ? 0n : pendingMinor,
    currency: PLATFORM_CURRENCY,
  };
}

/** Materialize payable cache. SET from ledger sums — never balance += amount. */
export async function refreshPayableCache(conn: Conn, userId: string): Promise<PayableSnapshot> {
  const snap = await computePayables(conn, userId);
  await conn
    .insert(wallets)
    .values({
      id: `wal_${userId}`,
      userId,
      availableBalance: toDecimalString(snap.availableMinor === 0n ? 0n : snap.availableMinor),
      lockedBalance: toDecimalString(snap.pendingMinor === 0n ? 0n : snap.pendingMinor),
      currency: PLATFORM_CURRENCY,
      updatedAt: new Date(),
    })
    .onConflictDoNothing();

  await conn
    .update(wallets)
    .set({
      availableBalance: fromMinor(snap.availableMinor) + ".00",
      lockedBalance: fromMinor(snap.pendingMinor) + ".00",
      currency: PLATFORM_CURRENCY,
      updatedAt: new Date(),
    })
    .where(eq(wallets.userId, userId));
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
