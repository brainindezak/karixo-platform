import { expect, test } from "@playwright/test";
import { TEST_USERS, loginViaDevLogin, loginViaDevLoginFresh } from "./helpers/dev-login";
import { closePool, dbQuery, seedMarketplaceFlow } from "./helpers/seed";

// An explicit opt-in probe on the isolated runner; never against a deployment.
test("local HTTP chat probe: concurrent paginated history", async ({ request, playwright }) => {
  test.skip(process.env.KARIXO_CHAT_LOAD_PROBE !== "1" || process.env.KARIXO_E2E_ISOLATED !== "1", "local isolated probe only");
  const [identity] = await dbQuery(`SELECT current_user AS role, current_setting('listen_addresses') AS listen,
    inet_server_addr() IS NULL AS local_socket`);
  expect(identity).toEqual({ role: "karixo_qa", listen: "", local_socket: true });
  const client = await loginViaDevLogin(request, TEST_USERS.client.phone);
  const specialist = await loginViaDevLoginFresh(playwright, TEST_USERS.specialist.phone);
  try {
    const flow = await seedMarketplaceFlow(client, specialist);
    const thread = await client.get(`/api/chat/conversations?request=${encodeURIComponent(flow.requestId)}`);
    expect(thread.ok()).toBe(true);
    const { data: [{ id }] } = await thread.json();
    await dbQuery(`INSERT INTO messages (conversation_id, sender_id, content, is_read, created_at)
      SELECT $1, $2, 'synthetic history', true, TIMESTAMPTZ '2020-01-01 00:00:00.123456+00' + i * INTERVAL '1 microsecond'
      FROM generate_series(1, 20000) i`, [id, TEST_USERS.client.id]);
    const path = `/api/chat/messages?conversationId=${encodeURIComponent(id)}`;
    const latest = await specialist.get(path);
    expect(latest.ok()).toBe(true);
    const { data: newest, nextCursor } = await latest.json();
    expect(newest).toHaveLength(50);
    expect(nextCursor).toBeTruthy();
    const newestIds = new Set(newest.map((row: { id: string }) => row.id));
    const times: number[] = [];
    const start = performance.now();
    for (let window = 0; window < 3; window++) {
      await Promise.all(Array.from({ length: 24 }, async (_, i) => {
        const sent = performance.now();
        const priorPage = i % 2 === 0;
        const response = await specialist.get(priorPage ? `${path}&before=${encodeURIComponent(nextCursor)}` : path, { timeout: 15_000 });
        expect(response.status()).toBe(200);
        const { data } = await response.json();
        expect(data).toHaveLength(50);
        expect(data.every((row: { id: string }) => newestIds.has(row.id) !== priorPage)).toBe(true);
        times.push(performance.now() - sent);
        await response.dispose();
      }));
    }
    const elapsedMs = performance.now() - start;
    times.sort((a, b) => a - b);
    const [db] = await dbQuery(`SELECT pg_database_size(current_database())::text AS bytes,
      numbackends AS connections FROM pg_stat_database WHERE datname = current_database()`);
    const result = { requests: times.length, concurrency: 24, historicalRows: 20000,
      p50Ms: +times[35].toFixed(1), p95Ms: +times[68].toFixed(1), maxMs: +times.at(-1)!.toFixed(1),
      throughputPerSecond: +(1000 * times.length / elapsedMs).toFixed(1), db };
    console.log("Isolated chat HTTP probe:", JSON.stringify(result));
    await test.info().attach("local-chat-http-probe", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
  } finally {
    await specialist.dispose();
    await closePool();
  }
});
