import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");

function loadWorker(fetchImpl) {
  const listeners = new Map();
  const calls = [];
  const origin = "https://test.invalid";
  runInNewContext(source, {
    URL,
    Response,
    self: { location: { origin }, addEventListener: (key, cb) => listeners.set(key, cb) },
    fetch: (req) => { calls.push(req); return fetchImpl(req); },
  });
  assert.ok(listeners.has("install"));
  assert.ok(listeners.has("activate"));
  const replies = [];
  const observe = (request) => listeners.get("fetch")({ request, respondWith: (response) => replies.push(response) });
  return { calls, replies, observe, origin };
}

test("install worker leaves API calls and mutations in the browser's network stack", () => {
  const { calls, replies, observe, origin } = loadWorker(() => Promise.resolve("ok"));
  observe({ method: "POST", mode: "cors", url: `${origin}/api/auth/logout` });
  observe({ method: "GET", mode: "cors", url: `${origin}/api/auth/session` });
  observe({ method: "GET", mode: "navigate", url: "https://foreign.invalid/profile" });
  assert.equal(replies.length, 0);
  const navigation = { method: "GET", mode: "navigate", url: `${origin}/profile` };
  observe(navigation);
  assert.deepEqual(calls, [navigation]);
  assert.equal(replies.length, 1);
});

test("a failed navigation fetch resolves to a safe offline response instead of rejecting", async () => {
  const { replies, observe, origin } = loadWorker(() => Promise.reject(new TypeError("Failed to fetch")));
  observe({ method: "GET", mode: "navigate", url: `${origin}/profile` });
  assert.equal(replies.length, 1, "navigation must still be handled by the worker");
  const response = await replies[0];
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-type") ?? "", /^text\/html/);
  assert.match(await response.text(), /اتصال به اینترنت برقرار نیست/);
});
