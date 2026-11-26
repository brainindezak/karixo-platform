// ─── KARIXO BACKGROUND FUNCTION — HEAVY MAINTENANCE ─────────────────────
// Runs the heavy retention-cleanup pass with a larger (but still bounded)
// batch, using the full 15-minute background-function window.
//
// Enabled by `background = true` for this function in netlify.toml:
// the platform answers the invoker with an immediate empty 202 and runs this
// handler asynchronously (auto-retry after 1 min, then 2 min on failure).
//
// SECURITY (fail-closed): unlike scheduled functions, a background function
// IS reachable by URL, so this handler rejects any call that does not carry
// the shared secret `KARIXO_MAINTENANCE_SECRET` in the
// `x-karixo-maintenance-secret` header (401). The daily scheduler sends it;
// anyone without the secret gets nothing.
//
// Handler style: v1 `export const handler` (esbuild bundling — see
// karixo-scheduler-hourly.mjs header).

import { createHash, timingSafeEqual } from "node:crypto";
import { runHeavyCleanup } from "@/services/maintenance/scheduler-run";

function secretMatches(expected, received) {
  // Constant-time compare over SHA-256 digests: no length leak, no early
  // exit. Capped so a pathological header cannot do excessive work.
  if (typeof received !== "string" || !expected || received.length > 512 || expected.length > 2048) return false;
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export const handler = async (event) => {
  const expected = process.env.KARIXO_MAINTENANCE_SECRET;
  const headers = (event && event.headers) || {};
  const received =
    headers["x-karixo-maintenance-secret"] ??
    headers["X-Karixo-Maintenance-Secret"];

  // Fail-closed: no secret configured on the worker, or no/mismatched header
  // ⇒ reject. A misconfigured deploy must never expose an open trigger.
  if (!expected || !secretMatches(expected, received)) {
    return { statusCode: 401, body: JSON.stringify({ error: "UNAUTHORIZED" }) };
  }

  const summary = await runHeavyCleanup();
  return { statusCode: 200, body: JSON.stringify({ ok: summary.failed === 0, summary }) };
};
