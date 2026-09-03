// ─── KARIXO SCHEDULED FUNCTION — HOURLY TICK ─────────────────────────────
// Runs the hourly maintenance jobs (auto-release after the safety window +
// OTP challenge cleanup) with bounded batches, keeping this tick well inside
// Netlify's 30 s scheduled-function limit.
//
// Platform facts (P2 GO/NO-GO, verified):
//   - Invoked by Netlify on the `@hourly` schedule declared in netlify.toml;
//     NOT URL-invocable, so no CRON_SECRET gate is needed here.
//   - Only runs for published deploys; deploy previews don't tick (fine —
//     production-only behavior).
//   - `node_bundler = "esbuild"` in netlify.toml is what lets this module
//     resolve the repo's `@/*` tsconfig alias (the default nft bundler cannot
//     — verified in the P2 function-bundling spike).
//
// Handler style: v1 `export const handler` (NOT `export default`) so
// runtimeAPIVersion stays 1 and esbuild (not nft) is used.

import { runHourlyJobs } from "@/services/maintenance/scheduler-run";

export const handler = async () => {
  const summary = await runHourlyJobs();
  return {
    statusCode: 200,
    body: JSON.stringify({ ok: summary.failed === 0, summary }),
  };
};
