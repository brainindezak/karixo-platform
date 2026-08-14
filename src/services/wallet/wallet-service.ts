// ─── KARIXO WALLET SERVICE ─────────────────────────────────────────────────
// The ONLY layer that mutates wallet balances. Routes never do direct wallet
// SQL. Every mutation is server-side and pairs with the ledger in the caller
// (payment confirm wraps credit/lock inside its DB transaction).
//
// Model: available balance (spendable) + locked balance (held in escrow).
//
// All methods accept an optional drizzle transaction (`tx`) so callers can
// compose wallet mutations atomically with other writes (e.g. payment
// confirmation). When `tx` is omitted, a standalone statement runs on `db`.

import { eq, sql, type SQL } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import { db } from "@/db";
import { wallets } from "@/db/schema";

type Tx = PgTransaction<NodePgQueryResultHKT, typeof import("@/db/schema"), Record<string, never>>;

export interface WalletSnapshot {
  userId: string;
  availableBalance: number;
  lockedBalance: number;
}

function toSnapshot(row: typeof wallets.$inferSelect): WalletSnapshot {
  return {
    userId: row.userId,
    availableBalance: Number(row.availableBalance),
    lockedBalance: Number(row.lockedBalance),
  };
}

/** Ensures a wallet row exists for the user. */
async function ensureWallet(userId: string, tx?: Tx): Promise<void> {
  const conn = tx ?? db;
  await conn
    .insert(wallets)
    .values({
      id: `wal_${userId}`,
      userId,
      availableBalance: "0",
      lockedBalance: "0",
    })
    .onConflictDoNothing();
}

function assertPositiveAmount(amount: number) {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
    throw new Error("INVALID_AMOUNT");
  }
}

export class WalletService {
  /** Credits the available balance (e.g. refunds, deposits). */
  async credit(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot> {
    assertPositiveAmount(amount);
    await ensureWallet(userId, tx);
    const conn = tx ?? db;
    const [row] = await conn
      .update(wallets)
      .set({
        availableBalance: sql`${wallets.availableBalance} + ${amount.toFixed(2)}`,
        updatedAt: new Date(),
      })
      .where(eq(wallets.userId, userId))
      .returning();
    return toSnapshot(row);
  }

  /** Debits the available balance (must not go negative — check first). */
  async debit(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot | null> {
    assertPositiveAmount(amount);
    await ensureWallet(userId, tx);
    const conn = tx ?? db;
    const [row] = await conn
      .update(wallets)
      .set({
        availableBalance: sql`${wallets.availableBalance} - ${amount.toFixed(2)}`,
        updatedAt: new Date(),
      })
      .where(
        sql`${wallets.userId} = ${userId} and ${wallets.availableBalance} >= ${amount.toFixed(2)}`
      )
      .returning();
    return row ? toSnapshot(row) : null;
  }

  /** Locks funds into escrow (available → locked). */
  async lock(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot | null> {
    assertPositiveAmount(amount);
    await ensureWallet(userId, tx);
    const conn = tx ?? db;
    const [row] = await conn
      .update(wallets)
      .set({
        availableBalance: sql`${wallets.availableBalance} - ${amount.toFixed(2)}`,
        lockedBalance: sql`${wallets.lockedBalance} + ${amount.toFixed(2)}`,
        updatedAt: new Date(),
      })
      .where(
        sql`${wallets.userId} = ${userId} and ${wallets.availableBalance} >= ${amount.toFixed(2)}`
      )
      .returning();
    return row ? toSnapshot(row) : null;
  }

  /**
   * Locks funds into escrow from the CUSTOMER side of a payment. In the
   * current flow the customer pays the gateway (money enters escrow), so we
   * credit the specialist's LOCKED balance directly (funds held for them).
   */
  async creditLocked(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot> {
    assertPositiveAmount(amount);
    await ensureWallet(userId, tx);
    const conn = tx ?? db;
    const [row] = await conn
      .update(wallets)
      .set({
        lockedBalance: sql`${wallets.lockedBalance} + ${amount.toFixed(2)}`,
        updatedAt: new Date(),
      })
      .where(eq(wallets.userId, userId))
      .returning();
    return toSnapshot(row);
  }

  /** Releases locked funds (escrow → available, e.g. after completion). */
  async release(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot> {
    assertPositiveAmount(amount);
    await ensureWallet(userId, tx);
    const conn = tx ?? db;
    const [row] = await conn
      .update(wallets)
      .set({
        lockedBalance: sql`${wallets.lockedBalance} - ${amount.toFixed(2)}`,
        availableBalance: sql`${wallets.availableBalance} + ${amount.toFixed(2)}`,
        updatedAt: new Date(),
      })
      .where(eq(wallets.userId, userId))
      .returning();
    return toSnapshot(row);
  }

  /** Refund path: removes locked funds entirely (escrow → customer). */
  async refund(userId: string, amount: number, tx?: Tx): Promise<WalletSnapshot> {
    assertPositiveAmount(amount);
    await ensureWallet(userId, tx);
    const conn = tx ?? db;
    const [row] = await conn
      .update(wallets)
      .set({
        lockedBalance: sql`GREATEST(0, ${wallets.lockedBalance} - ${amount.toFixed(2)})`,
        updatedAt: new Date(),
      })
      .where(eq(wallets.userId, userId))
      .returning();
    return toSnapshot(row);
  }

  async getBalance(userId: string): Promise<WalletSnapshot> {
    await ensureWallet(userId);
    const [row] = await db
      .select()
      .from(wallets)
      .where(eq(wallets.userId, userId))
      .limit(1);
    return toSnapshot(row);
  }
}

export const walletService = new WalletService();
export type { SQL };
