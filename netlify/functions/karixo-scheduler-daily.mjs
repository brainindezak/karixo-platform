// ─── KARIXO SCHEDULED FUNCTION — DAILY TICK ──────────────────────────────
// Runs the daily maintenance jobs (request expiry + bounded retention
// cleanup) with resumable batches (< 30 s), then delegates the HEAVY cleanup
// pass to the background function (15-min limit) per Netlify guidance —
// scheduled functions cap at 30 s.
//
// The worker is URL-reachable, so it is protected by the
// `KARIXO_MAINTENANCE_SECRET` shared secret (fail-closed 401); this function
// sends it in the `x-karixo-maintenance-secret` header. If the secret (or
// the site URL) is not configured, the worker trigger is skipped and logged —
// the core daily jobs still run.
//
// Handler style: v1 `export const handler` (esbuild bundling — see
// karixo-scheduler-hourly.mjs header).

import { runDailyJobs } from "@/services/maintenance/scheduler-run";

export const handler = async () => {
  const summary = await runDailyJobs();

  let workerTriggered = false;
  const baseUrl = process.env.URL;
  const secret = process.env.KARIXO_MAINTENANCE_SECRET;
  if (baseUrl && secret) {
    try {
      const res = await fetch(
        `${baseUrl}/.netlify/functions/karixo-maintenance-worker`,
        {
          method: "POST",
          headers: { "x-karixo-maintenance-secret": secret },
        }
      );
      // Background functions return 202 immediately (async invocation).
      workerTriggered = res.status === 202 || res.ok;
    } catch (err) {
      console.error("[karixo-scheduler-daily] worker trigger failed:", err);
    }
  } else {
    console.warn(
      "[karixo-scheduler-daily] worker trigger skipped: URL or KARIXO_MAINTENANCE_SECRET missing"
    );
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ ok: summary.failed === 0, summary, workerTriggered }),
  };
};
