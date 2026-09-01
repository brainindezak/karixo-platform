import { test, expect } from "@playwright/test";
import { TEST_USERS, loginViaDevLogin, loginViaDevLoginFresh } from "./helpers/dev-login";
import {
  seedMarketplaceFlow,
  completeAndRequestSettlement,
  seedOpenDispute,
  getEscrowByRequest,
  getPayment,
  closePool,
} from "./helpers/seed";

// ─── DISPUTE FLOW (P4) ─────────────────────────────────────────────────────
// The dispute journey protects the money: while an open dispute exists for a
// request, the staff settlement gate MUST refuse to move funds. The admin
// decision then resolves it (release → normal settlement proceeds; refund →
// money returns to the client).
//
// The app's client-facing dispute entry is ticket-based; the authoritative
// `disputes` row (which the settlement gate reads) is seeded directly as a
// test fixture so the financial invariant is exercised end-to-end.

async function seedDisputedEscrow(
  request: import("@playwright/test").APIRequestContext,
  playwright: { request: { newContext(options?: { baseURL?: string }): Promise<import("@playwright/test").APIRequestContext> } }
) {
  const client = await loginViaDevLogin(request, TEST_USERS.client.phone);
  const specialist = await loginViaDevLoginFresh(playwright, TEST_USERS.specialist.phone);
  const flow = await seedMarketplaceFlow(client, specialist);
  await completeAndRequestSettlement(specialist, client, flow.requestId);
  const disputeId = await seedOpenDispute(flow.requestId);
  return { client, specialist, flow, disputeId };
}

test.describe("dispute flow", () => {
  test.afterAll(async () => {
    await closePool();
  });

  test("open dispute blocks staff settlement; refund returns the money", async ({ request, playwright }) => {
    const { flow, disputeId } = await seedDisputedEscrow(request, playwright);
    const admin = await loginViaDevLogin(request, TEST_USERS.admin.phone);

    // Staff tries to settle a disputed request → MUST be refused.
    const blocked = await admin.post(`/api/finance/escrows/${flow.escrowId}/process`, {
      data: { action: "approve" },
    });
    expect(blocked.ok()).toBeFalsy();
    const escrowStill = await getEscrowByRequest(flow.requestId);
    expect(escrowStill?.status).toBe("release_requested");

    // Admin decides: refund the client.
    const decision = await admin.post(`/api/admin/disputes/${disputeId}/decision`, {
      data: { action: "refund", note: "کیفیت مطابق توافق نبود — بازگشت وجه (E2E)" },
    });
    expect(decision.ok()).toBeTruthy();

    const escrowRefunded = await getEscrowByRequest(flow.requestId);
    expect(escrowRefunded?.status).toBe("refunded");
    const paymentRefunded = await getPayment(flow.paymentId);
    expect(paymentRefunded?.status).toBe("refunded");
  });

  test("release decision lets the normal settlement proceed", async ({ request, playwright }) => {
    const { flow, disputeId } = await seedDisputedEscrow(request, playwright);
    const admin = await loginViaDevLogin(request, TEST_USERS.admin.phone);

    // Admin decides: release to the specialist (dispute closed in their favor).
    const decision = await admin.post(`/api/admin/disputes/${disputeId}/decision`, {
      data: { action: "release", note: "شکایت بررسی شد — آزادسازی وجه (E2E)" },
    });
    expect(decision.ok()).toBeTruthy();

    // Settlement is now allowed.
    const settle = await admin.post(`/api/finance/escrows/${flow.escrowId}/process`, {
      data: { action: "approve" },
    });
    expect(settle.ok()).toBeTruthy();
    const escrowSettled = await getEscrowByRequest(flow.requestId);
    expect(escrowSettled?.status).toBe("settled");
  });
});
