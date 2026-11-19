// Specialist payable accounting, not a bank/custodial wallet. The legacy
// wallets table is a cache. All known payable writers serialize on its row
// BEFORE balance checks or posting ledger entries, inside their transaction.
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { ledgerEntries, wallets } from "@/db/schema";
import { minorToNumber, PLATFORM_CURRENCY, toMinor } from "@/core/finance/money";
import { computePayables, postLedgerEntry, refreshPayableCache } from "@/services/finance/ledger-service";
import type { LedgerAccount, LedgerEntryType } from "@/core/finance/ledgerTypes";

export type PayableTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface WalletSnapshot {
  userId: string;
  availableBalance: number;
  lockedBalance: number;
}

function toSnapshot(snap: Awaited<ReturnType<typeof computePayables>>): WalletSnapshot {
  return { userId: snap.userId, availableBalance: minorToNumber(snap.availableMinor), lockedBalance: minorToNumber(snap.pendingMinor) };
}

// Acquiring this twice in the same transaction (e.g. shadow budget check
// followed by a debit) is safe. Do not hold the lock during a provider call.
export async function lockPayableAccount(tx: PayableTransaction, userId: string): Promise<void> {
  await tx.insert(wallets).values({ id: `wal_${userId}`, userId, currency: PLATFORM_CURRENCY }).onConflictDoNothing();
  if (!(await lockExistingPayableAccount(tx, userId))) throw new Error("PAYABLE_LOCK_UNAVAILABLE");
}

async function lockExistingPayableAccount(tx: PayableTransaction, userId: string): Promise<boolean> {
  const [row] = await tx.select({ id: wallets.id }).from(wallets).where(eq(wallets.userId, userId)).for("update").limit(1);
  return !!row;
}

function withPayableWrite<T>(userId: string, tx: PayableTransaction | undefined, write: (tx: PayableTransaction) => Promise<T>): Promise<T> {
  const run = async (conn: PayableTransaction) => {
    await lockPayableAccount(conn, userId);
    return write(conn);
  };
  return tx ? run(tx) : db.transaction(run);
}

const settled = "specialist_payable_settled";
const pending = "specialist_payable_pending";

export type CapturedPayable = Readonly<{
  userId: string;
  paymentId: string;
  requestId: string;
  captureTransactionId: string;
  amountMinor: bigint;
}>;

type Line = { account: LedgerAccount; direction: "debit" | "credit"; entryType: LedgerEntryType; refundId?: string };
type Group = { transactionId: string; requestId?: string; paymentId?: string };
async function apply(tx: PayableTransaction, userId: string, amountMinor: bigint, lines: readonly Line[],
  group: Group = { transactionId: crypto.randomUUID() }): Promise<WalletSnapshot> {
  for (const line of lines) {
    await postLedgerEntry(tx, { ...line, ...group, actorId: userId, amountMinor, currency: PLATFORM_CURRENCY });
  }
  return toSnapshot(await refreshPayableCache(tx, userId));
}

function validatedAmount(capture: CapturedPayable): bigint {
  if (!capture.paymentId || !capture.requestId || !capture.userId || !capture.captureTransactionId) {
    throw new Error("PAYABLE_CAPTURE_BINDING_INVALID");
  }
  return toMinor(capture.amountMinor.toString());
}

function readCaptureLines(tx: PayableTransaction, capture: CapturedPayable) {
  // Include rows with a conflicting subject or request so they cannot be
  // ignored to obtain an apparently valid amount. At most one initial line
  // is valid, so duplicates and any terminal posting can fail early.
  return tx.select().from(ledgerEntries).where(and(
    inArray(ledgerEntries.account, [pending, settled]),
    or(eq(ledgerEntries.paymentId, capture.paymentId), eq(ledgerEntries.transactionId, capture.captureTransactionId)),
  )).limit(2);
}

/** Read the same capture-specific gate used by the writer. This alone does
 * not authorize an outcome; the operational path also locks and checks funds. */
export async function inspectCaptureLedger(tx: PayableTransaction, capture: CapturedPayable) {
  const n = validatedAmount(capture);
  const lines = await readCaptureLines(tx, capture);
  if (lines.length === 0) return "capture_line_missing" as const;
  if (lines.length !== 1) return "capture_lines_conflict" as const;
  const [line] = lines;
  if (line.account !== pending || line.direction !== "credit" ||
      line.entryType !== "specialist_payable" || line.status !== "posted" || line.currency !== PLATFORM_CURRENCY ||
      line.actorId !== capture.userId || line.paymentId !== capture.paymentId || line.requestId !== capture.requestId ||
      line.transactionId !== capture.captureTransactionId || line.refundId !== null || line.settlementId !== null ||
      BigInt(line.amountMinor) !== n || line.amount !== `${n}.00`) return "capture_line_mismatch" as const;
  return "capture_line_verified" as const;
}

export class WalletService {
  /** Reverse a previously reserved payout. Not a bank deposit. */
  async credit(userId: string, amount: number, tx?: PayableTransaction): Promise<WalletSnapshot> {
    const n = toMinor(amount);
    return withPayableWrite(userId, tx, async (conn) => {
      await computePayables(conn, userId);
      return apply(conn, userId, n, [{ account: settled, direction: "credit", entryType: "payout_reversed" }]);
    });
  }

  async debit(userId: string, amount: number, tx?: PayableTransaction): Promise<WalletSnapshot | null> {
    const n = toMinor(amount);
    return withPayableWrite(userId, tx, async (conn) => {
      if ((await computePayables(conn, userId)).availableMinor < n) return null;
      return apply(conn, userId, n, [{ account: settled, direction: "debit", entryType: "payout_requested" }]);
    });
  }

  /** Initial specialist payable, in the same transaction as verified capture. */
  async recordCapture(capture: CapturedPayable, tx: PayableTransaction): Promise<WalletSnapshot> {
    const n = validatedAmount(capture);
    return withPayableWrite(capture.userId, tx, async (conn) => {
      if ((await readCaptureLines(conn, capture)).length !== 0) throw new Error("PAYABLE_CAPTURE_ALREADY_RECORDED");
      await computePayables(conn, capture.userId);
      return apply(conn, capture.userId, n, [{ account: pending, direction: "credit", entryType: "specialist_payable" }], {
        transactionId: capture.captureTransactionId, paymentId: capture.paymentId, requestId: capture.requestId,
      });
    });
  }

  /** Claim-time check; does not reserve funds outside the caller's transaction. */
  async hasCapturedPayable(capture: CapturedPayable, tx: PayableTransaction): Promise<boolean> {
    return await lockExistingPayableAccount(tx, capture.userId) &&
      await inspectCaptureLedger(tx, capture) === "capture_line_verified" &&
      (await computePayables(tx, capture.userId)).pendingMinor >= capture.amountMinor;
  }

  async release(capture: CapturedPayable, tx: PayableTransaction): Promise<WalletSnapshot | null> {
    return this.consume(capture, tx, [
      { account: pending, direction: "debit", entryType: "settlement_completed" },
      { account: settled, direction: "credit", entryType: "settlement_completed" },
    ]);
  }

  async refund(capture: CapturedPayable, refundId: string, tx: PayableTransaction): Promise<WalletSnapshot | null> {
    return this.consume(capture, tx, [{ account: pending, direction: "debit", entryType: "refund_completed", refundId }]);
  }

  private async consume(capture: CapturedPayable, tx: PayableTransaction, lines: readonly Line[]) {
    if (!(await this.hasCapturedPayable(capture, tx))) return null;
    return apply(tx, capture.userId, capture.amountMinor, lines, {
      transactionId: crypto.randomUUID(), paymentId: capture.paymentId, requestId: capture.requestId,
    });
  }

  async getBalance(userId: string): Promise<WalletSnapshot> {
    return toSnapshot(await computePayables(db, userId));
  }

  setBalance(_userId: string, _amount: number): never {
    throw new Error("MANUAL_BALANCE_EDIT_FORBIDDEN");
  }
}

export const walletService = new WalletService();
