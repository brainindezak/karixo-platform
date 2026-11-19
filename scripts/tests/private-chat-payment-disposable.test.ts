import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { realpathSync, statSync } from "node:fs";
import test from "node:test";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";

const socket = process.env.KARIXO_DISPOSABLE_TEST_SOCKET;
const origin = "https://storage.invalid";
const database = "karixo_chat_payment_suite";

test("private-file HTTP handlers and payment confirmation on fixture-free PostgreSQL", { skip: !socket }, async (t) => {
  assert.ok(socket && /^\/tmp\/karixo-pg\.[A-Za-z0-9]+\/sock$/.test(socket));
  assert.equal(realpathSync(socket), socket);
  assert.equal(statSync(socket).uid, process.getuid?.());
  assert.equal(statSync(socket).mode & 0o077, 0);
  assert.ok(statSync(`${socket}/.s.PGSQL.5432`).isSocket());
  assert.equal(process.env.DATABASE_URL, undefined, "Do not inherit a DSN");
  process.env.DATABASE_URL = `postgresql://karixo_test@localhost/${database}?host=${encodeURIComponent(socket)}`;
  process.env.DATABASE_SSL = "false";
  process.env.STORAGE_PROVIDER = "supabase";
  process.env.SUPABASE_URL = origin;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture";

  const { db, pool } = await import("../../src/db/index");
  const schema = await import("../../src/db/schema");
  const { createSession } = await import("../../src/app/api/_lib/session-manager");
  const { POST: upload } = await import("../../src/app/api/files/upload/route");
  const { POST: realtimeToken } = await import("../../src/app/api/realtime/token/route");
  const { GET: fileGet } = await import("../../src/app/api/files/[id]/route");
  const { GET: chatGet, POST: chatSend, PATCH: chatRead } = await import("../../src/app/api/chat/messages/route");
  const { POST: block } = await import("../../src/app/api/chat/block/route");
  const { POST: unblock } = await import("../../src/app/api/chat/unblock/route");
  const { POST: clear } = await import("../../src/app/api/chat/conversations/[id]/clear/route");
  const { GET: inbox, POST: openThread } = await import("../../src/app/api/chat/conversations/route");
  const { GET: chatDownload } = await import("../../src/app/api/chat/attachments/[id]/route");
  const { resolveOwnedPrivateDocumentUrl } = await import("../../src/app/api/_lib/files");
  const { confirmPaymentForRequest } = await import("../../src/app/api/_lib/payments");
  const { paymentGatewayService } = await import("../../src/services/payment/payment-service");
  const { MockPaymentProvider } = await import("../../src/services/payment/payment-provider");

  try {
    const { rows: [identity] } = await pool.query(`SELECT current_database() AS db, current_user AS role,
      inet_server_addr() IS NULL AS unix, (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM public._karixo_migrations) AS tags`);
    assert.deepEqual(identity, { db: database, role: "karixo_test", unix: true, users: 0, tags: 43 });
    const calls: string[] = [];
    let objectStatus = 200;
    t.mock.method(globalThis, "fetch", async (value: string, init?: RequestInit) => {
      const url = new URL(value);
      assert.equal(url.origin, origin, "no outbound calls outside the fake storage adapter");
      calls.push(url.pathname);
      if (url.pathname === "/storage/v1/bucket/documents") return Response.json({ id: "documents", public: false });
      assert.equal(init?.method, "POST");
      if (url.pathname.startsWith("/storage/v1/object/sign/")) {
        return Response.json({ signedURL: `${url.pathname.slice("/storage/v1".length)}?token=fixture` });
      }
      assert.match(url.pathname, /^\/storage\/v1\/object\/documents\//);
      return Response.json({}, { status: objectStatus });
    });

    const identities = await db.insert(schema.users).values([
      { id: "client", phone: "00000000001", role: "client" },
      { id: "specialist", phone: "00000000002", role: "specialist" },
      { id: "outsider", phone: "00000000003", role: "client" },
      { id: "support", phone: "00000000004", role: "support_agent" },
      { id: "reviewer", phone: "00000000005", role: "moderator" },
    ]).returning();
    const cookies: Record<string, string> = {};
    for (const user of identities) cookies[user.id] = `karixo_session=${(await createSession({ userId: user.id })).token}`;
    function req(path: string, user?: string, init?: ConstructorParameters<typeof NextRequest>[1]) {
      const headers = new Headers(init?.headers);
      if (user) headers.set("cookie", cookies[user]);
      return new NextRequest(`https://test.invalid${path}`, { ...init, headers });
    }
    const staleSession = await realtimeToken(req("/api/realtime/token", "client", { method: "POST", headers: { "X-Karixo-Expected-User": "outsider" } }));
    assert.equal(staleSession.status, 409);
    assert.equal(staleSession.headers.get("cache-control"), "private, no-store");
    await db.insert(schema.specialistProfiles).values({ id: "sp", userId: "specialist" });
    await db.insert(schema.conversations).values({ id: "thread", customerId: "client", specialistId: "sp" });
    function send(user: string, attachment?: Record<string, unknown>) {
      return chatSend(req("/api/chat/messages", user, { method: "POST", body: JSON.stringify({ conversationId: "thread", content: "fixture", ...attachment }) }));
    }
    function uploadFile(user: string, folder: string, bytes = 100) {
      const form = new FormData();
      form.append("folder", folder);
      const data = new Uint8Array(bytes);
      data.set([0x25, 0x50, 0x44, 0x46]);
      form.append("file", new Blob([data], { type: "application/pdf" }), "sample.pdf");
      return upload(req("/api/files/upload", user, { method: "POST", body: form }));
    }
    const oversized = await uploadFile("outsider", "chat", 10 * 1024 * 1024 + 128 * 1024);
    assert.equal(oversized.status, 413, "enforce streamed size without a Content-Length header");
    assert.equal(calls.length, 0);
    objectStatus = 504;
    const outcomeUnknown = await uploadFile("client", "chat");
    assert.equal(outcomeUnknown.status, 504);
    assert.equal((await outcomeUnknown.json()).error, "UPLOAD_OUTCOME_UNCONFIRMED");
    assert.equal((await db.select().from(schema.storedFiles)).length, 0);
    assert.equal(calls.length, 2, "policy lookup and one upload, with no replay or delete");
    objectStatus = 200;
    const uploaded = await uploadFile("client", "CHAT");
    assert.equal(uploaded.status, 200);
    const { data: chatFile } = await uploaded.json();
    assert.equal(chatFile.private, true);
    assert.equal(chatFile.bucket, "documents");
    assert.equal(chatFile.key, undefined);
    assert.equal(await resolveOwnedPrivateDocumentUrl(chatFile.url, "client"), null, "chat cannot be submitted as a KYC document");
    assert.equal((await send("client", { expectedSenderId: "outsider" })).status, 409);
    assert.equal((await send("outsider", { attachmentFileId: chatFile.id })).status, 404);
    assert.equal((await send("specialist", { attachmentFileId: chatFile.id })).status, 400);
    assert.equal((await send("client", { attachmentUrl: "https://untrusted.invalid" })).status, 400);
    assert.equal((await send("client", { attachmentFileId: "bad-id" })).status, 400);
    const posted = await send("client", { attachmentFileId: chatFile.id, attachmentType: "image/png" });
    assert.equal(posted.status, 200);
    const { data: message } = await posted.json();
    assert.equal(message.attachmentType, "application/pdf");
    assert.equal(message.attachmentUrl, `/api/chat/attachments/${message.id}`);
    assert.equal((await send("client", { attachmentUrl: chatFile.url })).status, 200, "deployed old client form with the new upload URL remains supported");
    const otherThread = await chatGet(req("/api/chat/messages?conversationId=thread", "specialist"));
    assert.equal(otherThread.headers.get("cache-control"), "private, no-store");
    assert.equal((await otherThread.json()).data[0].attachmentUrl, message.attachmentUrl);
    const params = Promise.resolve({ id: message.id });
    const beforeDownload = calls.length;
    assert.equal((await chatDownload(req(message.attachmentUrl), { params })).status, 401);
    assert.equal((await chatDownload(req(message.attachmentUrl, "outsider"), { params })).status, 404);
    assert.equal((await chatDownload(req(message.attachmentUrl, "reviewer"), { params })).status, 404);
    assert.equal((await fileGet(req(chatFile.url, "specialist"), { params: Promise.resolve({ id: chatFile.id }) })).status, 403);
    assert.equal(calls.length, beforeDownload);
    for (const member of ["client", "specialist"]) {
      const redirect = await chatDownload(req(message.attachmentUrl, member), { params });
      assert.equal(redirect.status, 302);
      assert.equal(redirect.headers.get("cache-control"), "private, no-store");
      assert.match(redirect.headers.get("location") ?? "", /^https:\/\/storage\.invalid\/storage\/v1\/object\/sign\/documents\/chat\//);
    }
    const [legacy] = await db.insert(schema.messages).values({ conversationId: "thread", senderId: "client", attachmentUrl: "https://untrusted.invalid", content: "legacy" }).returning();
    const beforeLegacy = calls.length;
    assert.equal((await chatDownload(req(`/api/chat/attachments/${legacy.id}`, "specialist"), { params: Promise.resolve({ id: legacy.id }) })).status, 404);
    assert.equal(calls.length, beforeLegacy);
    const legacyKey = `chat/${"a".repeat(32)}.pdf`;
    const legacyUrl = `${origin}/storage/v1/object/public/attachments/${legacyKey}`;
    await db.insert(schema.storedFiles).values({ ownerUserId: "client", bucket: "attachments", objectKey: legacyKey, folder: "chat", contentType: "application/pdf", byteSize: 100, visibility: "public" });
    const [registeredLegacy] = await db.insert(schema.messages).values({ conversationId: "thread", senderId: "client", attachmentUrl: legacyUrl }).returning();
    assert.equal((await send("client", { attachmentUrl: legacyUrl })).status, 400, "legacy public uploads cannot be re-shared");
    const historical = await chatDownload(req(`/api/chat/attachments/${registeredLegacy.id}`, "specialist"), { params: Promise.resolve({ id: registeredLegacy.id }) });
    assert.equal(historical.status, 302, "registered legacy chat can still be opened without echoing old URLs");
    await db.insert(schema.userBlocks).values({ blockerId: "specialist", blockedId: "client", conversationId: "thread" });
    assert.equal((await send("client", { attachmentFileId: chatFile.id })).status, 403);
    assert.equal((await send("specialist")).status, 403);

    // Chat contract on the real active schema: pair scope, idempotency,
    // receipt ownership, notification consistency and same-timestamp pages.
    const requestBody = (path: string, user: string, body: object, method = "POST") =>
      req(path, user, { method, body: JSON.stringify(body) });
    const history = (user: string, suffix = "") => chatGet(req(`/api/chat/messages?conversationId=thread${suffix}`, user));
    const read = (user: string, messageIds: string[]) => chatRead(requestBody("/api/chat/messages", user, { conversationId: "thread", messageIds }, "PATCH"));
    assert.equal((await history("support")).status, 404);
    assert.equal((await history("client", "&before=not-a-uuid")).status, 400);
    assert.equal((await history("client", `&before=${randomUUID()}`)).status, 400);
    assert.equal((await clear(req("/api/chat/conversations/thread/clear", "client", { method: "POST" }), { params: Promise.resolve({ id: "thread" }) })).status, 409);
    assert.equal((await unblock(requestBody("/api/chat/unblock", "client", { conversationId: "thread" }))).status, 200);
    assert.equal((await send("client")).status, 403, "cannot remove partner's block");
    const blockedInbox = await (await inbox(req("/api/chat/conversations", "client"))).json();
    assert.equal(blockedInbox.data[0].blockedByMe, false);
    assert.equal(blockedInbox.data[0].canSend, false);
    assert.equal((await unblock(requestBody("/api/chat/unblock", "specialist", { conversationId: "thread" }))).status, 200);
    const clientMessageId = randomUUID();
    const dedupe = await Promise.all([send("client", { clientMessageId, content: "private 100%_marker" }), send("client", { clientMessageId, content: "private 100%_marker" })]);
    for (const r of dedupe) {
      assert.equal(r.status, 200);
      assert.equal((await r.json()).data.id, clientMessageId);
    }
    assert.equal((await send("client", { clientMessageId, content: "different" })).status, 409);
    assert.equal((await send("specialist", { clientMessageId, content: "private 100%_marker" })).status, 409);
    assert.equal((await send("client", { ignored: "x".repeat(16_384) })).status, 400);
    assert.equal((await block(requestBody("/api/chat/block", "specialist", { conversationId: "thread" }))).status, 200);
    assert.equal((await send("client")).status, 403);
    assert.equal((await send("client", { clientMessageId, content: "private 100%_marker" })).status, 200, "an acknowledged replay creates no new message under a block");
    const notification = await pool.query(`SELECT body, link, is_read FROM notifications WHERE metadata->>'messageId' = $1`, [clientMessageId]);
    assert.deepEqual(notification.rows, [{ body: null, link: "/chat?conversation=thread", is_read: false }]);
    const found = await (await history("specialist", "&q=100%25_" )).json();
    assert.deepEqual(found.data.map((m: { id: string }) => m.id), [clientMessageId]);
    assert.equal(found.data[0].isRead, false, "search never generates a receipt");
    assert.equal((await read("support", [clientMessageId])).status, 404);
    assert.equal((await (await read("client", [clientMessageId])).json()).data.updated, 0);
    assert.equal((await (await read("specialist", [clientMessageId, randomUUID()])).json()).data.updated, 1);
    assert.equal((await (await read("specialist", [clientMessageId])).json()).data.updated, 0);
    assert.equal((await pool.query(`SELECT is_read FROM notifications WHERE metadata->>'messageId' = $1`, [clientMessageId])).rows[0].is_read, true);
    await pool.query(`INSERT INTO messages (conversation_id, sender_id, content, created_at)
      SELECT 'thread', 'client', 'same timestamp', '2000-01-01 00:00:00.000123+00'::timestamptz FROM generate_series(1,62)`);
    const first = await (await history("client")).json();
    const second = await (await history("client", `&before=${first.nextCursor}`)).json();
    assert.equal(first.data.length, 50);
    assert.equal(second.nextCursor, null);
    const seen = [...first.data, ...second.data].map((m: { id: string }) => m.id);
    assert.equal(new Set(seen).size, 67);
    assert.equal(seen.length, 67, "no duplicate or skipped row across the cursor boundary");

    const documentUpload = await uploadFile("specialist", "verification");
    assert.equal(documentUpload.status, 200);
    const { data: document } = await documentUpload.json();
    const readDoc = (user: string) => fileGet(req(document.url, user), { params: Promise.resolve({ id: document.id }) });
    assert.equal(await resolveOwnedPrivateDocumentUrl(document.url, "specialist"), document.url);
    assert.equal((await readDoc("reviewer")).status, 403, "staff cannot fetch an unsubmitted file");
    await db.insert(schema.verificationDocuments).values({ specialistId: "sp", documentType: "national_card", fileUrl: document.url });
    assert.equal((await readDoc("support")).status, 403);
    assert.equal((await readDoc("reviewer")).status, 302);
    await db.update(schema.users).set({ mustChangePassword: true }).where(eq(schema.users.id, "reviewer"));
    assert.equal((await readDoc("reviewer")).status, 403);

    await db.insert(schema.clientProfiles).values({ id: "cp", userId: "client" });
    await db.insert(schema.categories).values({ id: "category", name: "Fixture", slug: "fixture" });
    await db.insert(schema.requests).values({ id: "request", clientId: "cp", userId: "client", categoryId: "category", title: "Fixture", description: "Fixture", status: "waiting_payment" });
    const threadInput = (user: string) => requestBody("/api/chat/conversations", user, { requestId: "request" });
    assert.equal((await openThread(threadInput("outsider"))).status, 404);
    assert.equal((await openThread(threadInput("client"))).status, 409);
    await db.update(schema.requests).set({ status: "payment_confirmed", selectedSpecialistId: "sp" }).where(eq(schema.requests.id, "request"));
    const opened = await Promise.all([openThread(threadInput("client")), openThread(threadInput("specialist"))]);
    assert.deepEqual(opened.map((r) => r.status).sort(), [200, 201]);
    assert.equal((await opened[0].json()).data.id, "conv_request");
    const requestThread = async () => (await (await inbox(req("/api/chat/conversations", "client"))).json()).data
      .find((row: { id: string }) => row.id === "conv_request");
    assert.equal((await requestThread()).counterpartPhone, null, "paid status without matching contract must not expose phone");
    await db.insert(schema.serviceContracts).values({ id: "contract", requestId: "request", customerUserId: "client", specialistId: "sp",
      totalAmount: "10000", amountMinor: 10_000, customerFee: "500", specialistFee: "0", platformFee: "500", customerPayable: "10500", specialistNet: "10000" });
    assert.equal((await requestThread()).counterpartPhone, null, "a block applies to all chats for the pair, including contact visibility");
    assert.equal((await unblock(requestBody("/api/chat/unblock", "specialist", { conversationId: "thread" }))).status, 200);
    assert.equal((await requestThread()).counterpartPhone, "00000000002");
    await db.delete(schema.serviceContracts).where(eq(schema.serviceContracts.id, "contract"));
    await db.update(schema.requests).set({ status: "waiting_payment", selectedSpecialistId: null }).where(eq(schema.requests.id, "request"));
    await db.insert(schema.payments).values({ id: "payment", requestId: "request", userId: "client", amount: "10000", customerFeeAmount: "500", provider: "zibal", gatewayRef: "fixture-ref" });
    const user = identities.find((row) => row.id === "client")!;
    const confirm = (provider?: string) => confirmPaymentForRequest({ user, caller: { id: user.id, role: user.role } }, "payment", "fixture-ref", { provider });
    let count = 0;
    let observed: number | undefined;
    const stub = new MockPaymentProvider();
    stub.verifyPayment = async (input) => {
      count++;
      assert.equal(input.amount, 10_500);
      assert.equal(input.gatewayRef, "fixture-ref");
      return { success: true, message: "synthetic", paidAmount: observed };
    };
    paymentGatewayService.setProviderForTesting(stub);
    const errorOf = (result: Awaited<ReturnType<typeof confirm>>) => result.ok ? null : result.error;
    assert.equal(errorOf(await confirm("zarinpal")), "PROVIDER_MISMATCH");
    assert.equal(count, 0);
    assert.equal(errorOf(await confirm("zibal")), "AMOUNT_UNVERIFIED");
    observed = 10_500.5;
    assert.equal(errorOf(await confirm("zibal")), "AMOUNT_UNVERIFIED");
    observed = 10_000;
    assert.equal(errorOf(await confirm("zibal")), "AMOUNT_MISMATCH");
    assert.equal((await db.select().from(schema.payments))[0].status, "created");
    assert.equal((await db.select().from(schema.transactions)).length, 0);
    assert.equal((await db.select().from(schema.ledgerEntries)).length, 0);
    observed = 10_500;
    const parallel = await Promise.all([confirm("zibal"), confirm("zibal")]);
    assert.ok(parallel.every((item) => item.ok));
    assert.equal(parallel.filter((item) => item.ok && item.idempotent).length, 1);
    assert.equal(count, 4);
    assert.equal((await db.select().from(schema.transactions)).length, 1);
    assert.equal((await db.select().from(schema.ledgerEntries)).length, 1, "no duplicate side effect; legacy ledger is not a double-entry acceptance test");
  } finally {
    paymentGatewayService.setProviderForTesting(null);
    await pool.end();
  }
});
