// ─── KARIXO PAYABLE CACHE ──────────────────────────────────────────────────
// Historical name: WalletService. KARIXO is not a custodial wallet.
// These methods record specialist PAYABLES (amounts associated with
// marketplace transactions) via the immutable ledger. The `wallets` row is
// a materialized cache refreshed from SUM(ledger) — never `balance += n`.
//
// Admin cannot set a balance. There is no setBalance API.

import { eq } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import { db } from "@/db";
import { wallets } from "@/db/schema";
import { PLATFORM_CURRENCY, toMinor } from "@/core/finance/money";
import {
  computePayables,
  postLedgerEntry,
  refreshPayableCache,
} from "@/services/finance/ledger-service";
import type { LedgerAccount, LedgerEntryType } from "@/core/finance/ledgerTypes";

type Tx = PgTransaction<NodePgQueryResultHKT, typeof import("@/db/schema"), Record<string, never>>;
type Conn = typeof db;

export interface WalletSnapshot {
  userId: string;
  availableBalance: number;
  lockedBalance: number;
}

function toSnapshot(userId: string, availableMinor: bigint, pendingMinor: bigint): WalletSnapshot {
  return {
    userId,
    availableBalance: Number(availableMinor),
    lockedBalance: Number(pendingMinor),
  };
}

async function ensureWallet(userId: string, conn: Conn): Promise<void> {
  await conn
    .insert(wallets)
    .values({
      id: `wal_${userId}`,
      userId,
      availableBalance: "0",
      lockedBalance: "0",
      currency: PLATFORM_CURRENCY,
    })
    .onConflictDoNothing();
}

function assertPositiveAmount(amount: number) {
  toMinor(amount);
}

async function postPayable(
  conn: Conn,
  input: {
    userId: string;
    amount: number;
    entryType: LedgerEntryType;
    account: LedgerAccount;
    direction: "debit" | "credit";
    reference?: string;
    refundId?: string;
  }
) {
  const amountMinor = toMinor(input.amount);
  await postLedgerEntry(conn, {
    actorId: input.userId,
    entryType: input.entryType,
    amountMinor,
    currency: PLATFORM_CURRENCY,
    direction: input.direction,
    account: input.account,
    refundId: input.refundId ?? null,
    reference: input.reference ?? null,
    status: "posted",
  });
  return refreshPayableCache(conn, input.userId);
}

export class WalletService {
  /**
   * Records a settled payable (e.g. completed settlement credit, rejected
   * payout reversal). Not a bank deposit.
   */
  async credit(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot> {
    assertPositiveAmount(amount);
    const conn = (tx ?? db) as Conn;
    await ensureWallet(userId, conn);
    const snap = await postPayable(conn, {
      userId,
      amount,
      entryType: "payout_reversed",
      account: "specialist_payable_settled",
      direction: "credit",
    });
    return toSnapshot(userId, snap.availableMinor, snap.pendingMinor);
  }

  /**
   * Records a payout of a settled payable. Fails (null) if the ledger sum
   * is insufficient — never drives the cache negative.
   */
  async debit(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot | null> {
    assertPositiveAmount(amount);
    const conn = (tx ?? db) as Conn;
    await ensureWallet(userId, conn);
    const current = await computePayables(conn, userId);
    const amountMinor = toMinor(amount);
    if (current.availableMinor < amountMinor) return null;
    const snap = await postPayable(conn, {
      userId,
      amount,
      entryType: "payout_requested",
      account: "specialist_payable_settled",
      direction: "debit",
    });
    return toSnapshot(userId, snap.availableMinor, snap.pendingMinor);
  }

  /** Move a settled payable into pending (unused in the current marketplace flow). */
  async lock(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot | null> {
    assertPositiveAmount(amount);
    const conn = (tx ?? db) as Conn;
    await ensureWallet(userId, conn);
    const current = await computePayables(conn, userId);
    if (current.availableMinor < toMinor(amount)) return null;
    await postPayable(conn, {
      userId,
      amount,
      entryType: "reversal",
      account: "specialist_payable_settled",
      direction: "debit",
      reference: "lock",
    });
    const snap = await postPayable(conn, {
      userId,
      amount,
      entryType: "specialist_payable",
      account: "specialist_payable_pending",
      direction: "credit",
      reference: "lock",
    });
    return toSnapshot(userId, snap.availableMinor, snap.pendingMinor);
  }

  /** Record a pending specialist payable after a protected customer payment. */
  async creditLocked(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot> {
    assertPositiveAmount(amount);
    const conn = (tx ?? db) as Conn;
    await ensureWallet(userId, conn);
    const snap = await postPayable(conn, {
      userId,
      amount,
      entryType: "specialist_payable",
      account: "specialist_payable_pending",
      direction: "credit",
    });
    return toSnapshot(userId, snap.availableMinor, snap.pendingMinor);
  }

  /** Pending payable becomes settlement-eligible. */
  async release(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot> {
    assertPositiveAmount(amount);
    const conn = (tx ?? db) as Conn;
    await ensureWallet(userId, conn);
    await postPayable(conn, {
      userId,
      amount,
      entryType: "settlement_completed",
      account: "specialist_payable_pending",
      direction: "debit",
    });
    const snap = await postPayable(conn, {
      userId,
      amount,
      entryType: "settlement_completed",
      account: "specialist_payable_settled",
      direction: "credit",
    });
    return toSnapshot(userId, snap.availableMinor, snap.pendingMinor);
  }

  /** Cancel a pending payable (refund path). */
  async refund(userId: string, amount: number, tx?: Tx, refundId?: string): Promise<WalletSnapshot> {
    assertPositiveAmount(amount);
    const conn = (tx ?? db) as Conn;
    await ensureWallet(userId, conn);
    const current = await computePayables(conn, userId);
    const amountMinor = toMinor(amount);
    const debitAmount = current.pendingMinor < amountMinor ? Number(current.pendingMinor) : amount;
    if (debitAmount <= 0) {
      return toSnapshot(userId, current.availableMinor, current.pendingMinor);
    }
    const snap = await postPayable(conn, {
      userId,
      amount: debitAmount,
      entryType: "refund_completed",
      account: "specialist_payable_pending",
      direction: "debit",
      refundId,
    });
    return toSnapshot(userId, snap.availableMinor, snap.pendingMinor);
  }

  async getBalance(userId: string): Promise<WalletSnapshot> {
    await ensureWallet(userId, db);
    try {
      const snap = await computePayables(db, userId);
      return toSnapshot(userId, snap.availableMinor, snap.pendingMinor);
    } catch {
      const [row] = await db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
      return {
        userId,
        availableBalance: Number(row?.availableBalance ?? 0),
        lockedBalance: Number(row?.lockedBalance ?? 0),
      };
    }
  }

  /** Forbidden: there is no API to assign an arbitrary balance. */
  setBalance(_userId: string, _amount: number): never {
    throw new Error("MANUAL_BALANCE_EDIT_FORBIDDEN");
  }
}

export const walletService = new WalletService();
