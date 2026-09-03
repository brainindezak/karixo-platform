import { test, expect } from "@playwright/test";
import { TEST_USERS, loginViaDevLogin, loginViaDevLoginFresh } from "./helpers/dev-login";
import { seedMarketplaceFlow, closePool } from "./helpers/seed";

// ─── CHAT FLOW (P4) ────────────────────────────────────────────────────────
// The client ↔ specialist conversation is created by the real request
// lifecycle (offer accept), then messages flow through the real REST chat
// API and are rendered in the /chat UI. (P1 swaps the transport for realtime
// while keeping this REST surface as the fallback.)

test.describe("chat flow", () => {
  test.afterAll(async () => {
    await closePool();
  });

  test("conversation is created on offer accept; messages flow both ways and render in the UI", async ({
    request,
    playwright,
    page,
  }) => {
    const client = await loginViaDevLogin(request, TEST_USERS.client.phone);
    const specialist = await loginViaDevLoginFresh(playwright, TEST_USERS.specialist.phone);

    // Offer accept auto-creates the conversation (request lifecycle).
    const flow = await seedMarketplaceFlow(client, specialist);

    const convsRes = await client.get("/api/chat/conversations");
    expect(convsRes.ok()).toBeTruthy();
    const convsBody = (await convsRes.json()) as {
      data: { id: string; relatedRequestId: string | null }[];
    };
    const conversation = convsBody.data.find((c) => c.relatedRequestId === flow.requestId);
    expect(conversation, "conversation must exist for the accepted request").toBeTruthy();
    const conversationId = conversation!.id;

    // Client sends a message; specialist reads it back.
    const content = `سلام، سرویس برای ${new Date().toISOString().slice(0, 10)} هماهنگ شود؟`;
    const sendRes = await client.post("/api/chat/messages", {
      data: { conversationId, content },
    });
    expect(sendRes.ok()).toBeTruthy();

    const msgsRes = await specialist.get(`/api/chat/messages?conversationId=${conversationId}`);
    expect(msgsRes.ok()).toBeTruthy();
    const msgsBody = (await msgsRes.json()) as { data: { senderId: string; content: string }[] };
    expect(msgsBody.data.some((m) => m.content === content)).toBeTruthy();

    // UI: the /chat page (client session) shows the conversation and message.
    const cookies = (await client.storageState()).cookies;
    await page.context().addCookies(cookies);
    await page.goto("/chat");
    await expect(page.getByText(content, { exact: false }).first()).toBeVisible({ timeout: 15_000 });
  });
});
