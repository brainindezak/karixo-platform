import { test, expect } from "@playwright/test";
import { TEST_USERS, loginViaDevLogin, loginViaDevLoginFresh } from "./helpers/dev-login";
import {
  seedMarketplaceFlow,
  completeAndRequestSettlement,
  settleAsStaff,
  getPayment,
  getEscrowByRequest,
  getLedgerForPayment,
  getSpecialistLedger,
  getSettlementTransactions,
  closePool,
} from "./helpers/seed";

// ─── MARKETPLACE + PAYMENT FLOW (P4) ───────────────────────────────────────
// The full money journey against the REAL built app + real DB:
//   request → offer → accept → mock gateway payment (UI!) → escrow held →
//   service completion → customer confirmation → staff settlement.
// Financial assertions run against the real ledger/escrow/payment model:
// append-only ledger rows, commission math (850000 → 68000 fee → 782000 net),
// escrow state machine, and the staff-only settlement gate.
//
// This spec is the safety net for future financial changes — it never touches
// real money (mock gateway is dev-only, fail-closed in production).

test.describe("marketplace payment flow", () => {
  test.afterAll(async () => {
    await closePool();
  });

  test("request → offer → accept → pay (mock gateway UI) → escrow → settle", async ({ request, playwright, page }) => {
    const client = await loginViaDevLogin(request, TEST_USERS.client.phone);
    const specialist = await loginViaDevLoginFresh(playwright, TEST_USERS.specialist.phone);

    // Seed through the real API up to "payment created" (NOT verified yet).
    const flow = await seedMarketplaceFlow(client, specialist);

    // UI: pay through the mock gateway page with the client browser session.
    const cookies = (await client.storageState()).cookies;
    await page.context().addCookies(cookies);
    // The session cookie is httpOnly; the client RouteGuard additionally reads
    // the UI identity from localStorage ("karixo_user") and bounces guests
    // without it — seed it before navigating (same as the other specs).
    const userRes = await client.post("/api/auth/dev-login", { data: { phone: TEST_USERS.client.phone } });
    expect(userRes.ok()).toBeTruthy();
    const user = ((await userRes.json()).data as { user: Record<string, unknown> }).user;
    await page.addInitScript((u) => {
      window.localStorage.setItem("karixo_user", JSON.stringify({ ...u, avatarUrl: null }));
    }, user);
    await page.goto(
      `/payment-gateway?txn=${flow.gatewayRef}&amount=850000&request=${flow.requestId}`
    );
    await page.getByLabel("شماره کارت ۱۶ رقمی").fill("0000000000000000");
    await page.getByLabel("ماه").fill("12");
    await page.getByLabel("سال").fill("28");
    await page.getByLabel("CVV2").fill("123");
    await page.getByLabel("رمز پویا (دوم)").fill("123456");
    await page.getByRole("button", { name: /تایید و پرداخت امن/ }).click();

    // Gateway success state → redirect to the request page with ?payment=success.
    await expect(page.getByRole("heading", { name: /پرداخت با موفقیت انجام شد/ })).toBeVisible();
    await expect(page).toHaveURL(/\/client\/requests\/.+\?payment=success/, { timeout: 20_000 });

    // ── Financial state 1: paid + escrow held + append-only ledger ──
    const payment = await getPayment(flow.paymentId);
    expect(payment?.status).toBe("paid");
    expect(payment?.provider).toBe("mock");
    expect(Number(payment?.amount)).toBe(850000);
    expect(Number(payment?.commission_amount)).toBe(68000);
    expect(Number(payment?.settlement_amount)).toBe(782000);

    const escrow = await getEscrowByRequest(flow.requestId);
    expect(escrow?.status).toBe("held_in_escrow");

    const ledger = await getLedgerForPayment(flow.paymentId);
    const succeeded = ledger.find((l) => l.entry_type === "payment_succeeded");
    const fee = ledger.find((l) => l.entry_type === "platform_fee");
    expect(succeeded?.direction).toBe("credit");
    expect(Number(succeeded?.amount_minor)).toBe(850000);
    expect(fee?.direction).toBe("credit");
    expect(Number(fee?.amount_minor)).toBe(68000);
    expect(ledger.length).toBe(2); // append-only: exactly the two expected rows

    // ── Complete the service and request settlement (API) ──
    await completeAndRequestSettlement(specialist, client, flow.requestId);

    const escrowAfterRelease = await getEscrowByRequest(flow.requestId);
    expect(escrowAfterRelease?.status).toBe("release_requested");

    // ── Financial state 2: staff settle → escrow settled + ledger + transaction ──
    const admin = await loginViaDevLogin(request, TEST_USERS.admin.phone);
    await settleAsStaff(admin, flow.escrowId);

    const escrowSettled = await getEscrowByRequest(flow.requestId);
    expect(escrowSettled?.status).toBe("settled");

    const specLedger = await getSpecialistLedger(TEST_USERS.specialist.id);
    const released = specLedger.find((l) => l.entry_type === "settlement_completed");
    expect(released).toBeTruthy();
    expect(Number(released?.amount_minor)).toBe(782000);

    // The append-only transactions table holds one row per financial event
    // (payment success + settlement) — target the settlement row.
    const txns = await getSettlementTransactions(flow.requestId);
    const settlementTxn = txns.find((t) => t.type === "settlement");
    expect(settlementTxn).toBeTruthy();
    expect(settlementTxn?.type).toBe("settlement");
    expect(settlementTxn?.status).toBe("settled");
    expect(Number(settlementTxn?.settlement_amount)).toBe(782000);

    // Ledger rows for the payment are unchanged (append-only invariant).
    const ledgerAfter = await getLedgerForPayment(flow.paymentId);
    expect(ledgerAfter.length).toBe(2);
  });
});
