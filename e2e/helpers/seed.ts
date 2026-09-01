import { Pool } from "pg";
import type { APIRequestContext } from "@playwright/test";
import { TEST_USERS } from "./dev-login";

// ─── KARIXO E2E SEED HELPERS (P4) ───────────────────────────────────────────
// Idempotent fixtures: every flow creates its OWN unique request (timestamp
// suffix), so parallel specs/shards never collide. No test ever touches real
// money — the mock payment gateway is enabled only because the app runs with
// CONTEXT=deploy-preview + NEXT_PUBLIC_USE_MOCK_API=true (fail-closed
// otherwise, see payment-provider.ts).

const DB_URL =
  process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:5432/karixo_test";
const pool = new Pool({ connectionString: DB_URL, max: 5 });

// ─── DB helpers (financial assertions run against the REAL ledger model) ────

export async function dbQuery<T extends Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const res = await pool.query<T>(text, params);
  return res.rows;
}

export interface PaymentDbRow extends Record<string, unknown> {
  status: string;
  amount: string;
  commission_amount: string;
  settlement_amount: string;
  provider: string;
  gateway_ref: string | null;
}

export interface EscrowDbRow extends Record<string, unknown> {
  id: string;
  status: string;
  amount: string;
  settlement_amount: string;
}

export interface LedgerDbRow extends Record<string, unknown> {
  entry_type: string;
  direction: "debit" | "credit";
  amount_minor: string;
  account: string;
}

export async function getPayment(paymentId: string): Promise<PaymentDbRow | null> {
  const rows = await dbQuery<PaymentDbRow>(
    `SELECT status, amount, commission_amount, settlement_amount, provider, gateway_ref
     FROM payments WHERE id = $1 LIMIT 1`,
    [paymentId]
  );
  return rows[0] ?? null;
}

export async function getEscrowByRequest(requestId: string): Promise<EscrowDbRow | null> {
  // escrows stores `amount` (never had amount_minor; 0020 added amount_minor
  // only to payments/refunds/settlements). Column-name fix only — callers
  // assert on `status`/`id`, which are unchanged.
  const rows = await dbQuery<EscrowDbRow>(
    `SELECT id, status, amount, settlement_amount FROM escrows WHERE request_id = $1 LIMIT 1`,
    [requestId]
  );
  return rows[0] ?? null;
}

export async function getLedgerForPayment(paymentId: string): Promise<LedgerDbRow[]> {
  return dbQuery<LedgerDbRow>(
    `SELECT entry_type, direction, amount_minor, account FROM ledger_entries
     WHERE payment_id = $1 ORDER BY id`,
    [paymentId]
  );
}

export async function getSpecialistLedger(userId: string): Promise<LedgerDbRow[]> {
  return dbQuery<LedgerDbRow>(
    `SELECT entry_type, direction, amount_minor, account FROM ledger_entries
     WHERE actor_id = $1 ORDER BY id`,
    [userId]
  );
}

export async function getSettlementTransactions(requestId: string) {
  return dbQuery<Record<string, unknown>>(
    `SELECT type, status, amount, commission_amount, settlement_amount
     FROM transactions WHERE request_id = $1 ORDER BY created_at`,
    [requestId]
  );
}

export async function getWallet(userId: string) {
  const rows = await dbQuery<Record<string, unknown>>(
    `SELECT available_balance, locked_balance FROM wallets WHERE user_id = $1 LIMIT 1`,
    [userId]
  );
  return rows[0] ?? null;
}

// ─── API flow helpers (real endpoints, real server) ─────────────────────────

export interface FlowResult {
  requestId: string;
  offerId: string;
  paymentId: string;
  gatewayRef: string;
  escrowId: string;
}

async function postOk(
  ctx: APIRequestContext,
  url: string,
  data: Record<string, unknown>,
  label: string
): Promise<Record<string, unknown>> {
  const res = await ctx.post(url, { data });
  const body = await res.json().catch(() => ({}));
  if (!res.ok()) {
    throw new Error(`${label} failed: ${url} -> ${res.status()} ${JSON.stringify(body)}`);
  }
  return body;
}

/**
 * Full marketplace money journey (request → offer → accept → pay → verify).
 * Returns ids needed for financial assertions and downstream steps.
 */
export async function seedMarketplaceFlow(
  client: APIRequestContext,
  specialist: APIRequestContext
): Promise<FlowResult> {
  const stamp = Date.now();
  const title = `تست خودکار کولر گازی ${stamp}`;

  const reqRes = await postOk(
    client,
    "/api/requests",
    {
      title,
      description: "کولر گازی نیاز به سرویس کامل دارد؛ شارژ گاز، شستشو و تست.",
      categoryId: "facilities",
      serviceId: "svc_ac_repair",
      provinceId: "tehran",
      cityId: "tehran-city-0",
      budgetMin: "300000",
      budgetMax: "1500000",
    },
    "create request"
  );
  const requestId = (reqRes.data as { id: string }).id;

  const offerRes = await postOk(
    specialist,
    "/api/offers",
    {
      requestId,
      price: "850000",
      estimatedDays: 3,
      description: "سرویس کامل کولر گازی شامل شارژ، شستشو و تست — پیشنهاد خودکار E2E.",
    },
    "create offer"
  );
  const offerId = (offerRes.data as { id: string }).id;

  await postOk(client, `/api/offers/${offerId}/accept`, {}, "accept offer");

  const payRes = await postOk(
    client,
    "/api/payments/create",
    { requestId },
    "create payment"
  );
  const transaction = (payRes.data as { transaction: { id: string; gatewayRef: string } }).transaction;
  const paymentId = transaction.id;
  const gatewayRef = transaction.gatewayRef;

  await postOk(
    client,
    "/api/payments/verify",
    { transactionId: paymentId, gatewayRef },
    "verify payment (mock)"
  );

  const escrow = await getEscrowByRequest(requestId);
  if (!escrow) throw new Error(`escrow not found for request ${requestId}`);

  return { requestId, offerId, paymentId, gatewayRef, escrowId: escrow.id };
}

/** Request workflow: specialist starts+completes, client confirms, specialist requests settlement. */
export async function completeAndRequestSettlement(
  specialist: APIRequestContext,
  client: APIRequestContext,
  requestId: string
): Promise<void> {
  await postOk(
    specialist,
    "/api/workflows/request-transition",
    { requestId, currentStatus: "payment_confirmed", action: "start_service" },
    "start_service"
  );
  await postOk(
    specialist,
    "/api/workflows/request-transition",
    { requestId, currentStatus: "service_started", action: "complete_service" },
    "complete_service"
  );
  await postOk(
    client,
    "/api/workflows/request-transition",
    { requestId, currentStatus: "service_completed", action: "confirm_completion" },
    "confirm_completion"
  );
  await postOk(
    specialist,
    "/api/specialists/me/escrow-release",
    { requestId },
    "request settlement (escrow release)"
  );
}

/** Staff approves the escrow settlement (the ONLY authorized money-release path). */
export async function settleAsStaff(admin: APIRequestContext, escrowId: string): Promise<Record<string, unknown>> {
  return postOk(
    admin,
    `/api/finance/escrows/${escrowId}/process`,
    { action: "approve" },
    "staff settle approve"
  );
}

/** Seed an OPEN dispute row for a request (fixture; the app's settlement path treats this as the block). */
export async function seedOpenDispute(requestId: string): Promise<string> {
  const rows = await dbQuery<{ id: string }>(
    `INSERT INTO disputes (request_id, filed_by_id, filed_by_role, reason, description, status)
     VALUES ($1, $2, 'client', 'quality_issue', 'کیفیت کار پایین‌تر از توافق بود (فیxture E2E)', 'opened')
     RETURNING id`,
    [requestId, TEST_USERS.client.id]
  );
  return rows[0].id;
}

export async function closePool(): Promise<void> {
  await pool.end();
}
