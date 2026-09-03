// ─── SCHEDULED JOB ORCHESTRATOR (P2) ─────────────────────────────────────
// Platform-agnostic: the Netlify scheduled functions (karixo-scheduler-*)
// and the background worker (karixo-maintenance-worker) are thin wrappers
// around this module, and the test suite drives it directly.
//
// Rules (from the P2 plan):
//   - Jobs run sequentially; one job failing must NOT kill the batch — the
//     error is recorded and the next scheduled tick retries (fail-closed,
//     never partial harm: every underlying service is idempotent).
//   - Every run is recorded in `scheduled_runs` for observability (job name,
//     trigger, timings, processed count, error).
//   - Bounded batches keep each scheduled tick well inside Netlify's 30 s
//     window; the heavy cleanup pass runs in the background worker (15 min).
//   - The orchestrator accepts no user input and performs no authorization
//     itself — the platform (scheduled/background invocation) or the admin
//     route gate (requireStaffAccess) is the entry point.

import { db } from "@/db";
import { scheduledRuns } from "@/db/schema";
import { autoReleaseExpiredConfirmations } from "@/core/booking/autoRelease";
import { expireStaleRequests } from "@/services/maintenance/request-expiry-service";
import { runFullCleanup } from "@/services/maintenance/cleanup-service";
import { cleanupExpiredOtpChallenges } from "@/services/otp/otp-challenge-service";
import { purgeExpiredSlotReservations } from "@/core/booking/slotReservation";

// ── Job registry ───────────────────────────────────────────────────────────

export const HOURLY_JOBS = ["auto_release", "otp_challenge_cleanup", "slot_reservation_cleanup"] as const;
export const DAILY_JOBS = ["request_expiry", "retention_cleanup"] as const;
export const HEAVY_JOBS = ["retention_cleanup_heavy"] as const;

export type ScheduledJobName =
  | (typeof HOURLY_JOBS)[number]
  | (typeof DAILY_JOBS)[number]
  | (typeof HEAVY_JOBS)[number];

// Bounded batch sizes: small on the scheduled tick (< 30 s), larger in the
// 15-minute background worker (still resumable via the same WHERE predicates).
const DAILY_CLEANUP_LIMIT = 200;
const OTP_CLEANUP_LIMIT = 500;
const HEAVY_CLEANUP_LIMIT = 5000;
const SLOT_RESERVATION_CLEANUP_LIMIT = 500;

interface JobOutcome {
  processed: number;
}

const JOB_RUNNERS: Record<ScheduledJobName, () => Promise<JobOutcome>> = {
  auto_release: async () => ({
    processed: (await autoReleaseExpiredConfirmations()).processed,
  }),
  otp_challenge_cleanup: async () => ({
    processed: await cleanupExpiredOtpChallenges(OTP_CLEANUP_LIMIT),
  }),
  slot_reservation_cleanup: async () => ({
    processed: await purgeExpiredSlotReservations(SLOT_RESERVATION_CLEANUP_LIMIT),
  }),
  request_expiry: async () => ({
    processed: (await expireStaleRequests()).expiredCount,
  }),
  retention_cleanup: async () => {
    const results = await runFullCleanup(DAILY_CLEANUP_LIMIT);
    return { processed: results.reduce((n, r) => n + Math.max(r.deletedCount, 0), 0) };
  },
  retention_cleanup_heavy: async () => {
    const results = await runFullCleanup(HEAVY_CLEANUP_LIMIT);
    return { processed: results.reduce((n, r) => n + Math.max(r.deletedCount, 0), 0) };
  },
};

// ── Run records & observability ────────────────────────────────────────────

export interface JobRunRecord {
  job: ScheduledJobName;
  ok: boolean;
  processed: number;
  error?: string;
  durationMs: number;
}

export interface SchedulerRunSummary {
  startedAt: string;
  finishedAt: string;
  jobs: JobRunRecord[];
  failed: number;
}

async function recordScheduledRun(
  job: ScheduledJobName,
  trigger: string,
  startedAt: Date,
  record: JobRunRecord
): Promise<void> {
  try {
    await db.insert(scheduledRuns).values({
      jobName: job,
      trigger,
      startedAt,
      finishedAt: new Date(),
      success: record.ok,
      processedCount: record.processed,
      errorMessage: record.error ?? null,
    });
  } catch (err) {
    // Observability must never take down the job itself.
    console.error(`[scheduler-run] failed to record run for ${job}:`, err);
  }
}

// ── Public API ─────────────────────────────────────────────────────────────

export async function runScheduledJobs(
  names: readonly ScheduledJobName[],
  trigger = "scheduled"
): Promise<SchedulerRunSummary> {
  const startedAt = new Date();
  const jobs: JobRunRecord[] = [];

  for (const job of names) {
    const jobStartedAt = new Date();
    const record: JobRunRecord = { job, ok: true, processed: 0, durationMs: 0 };
    try {
      const outcome = await JOB_RUNNERS[job]();
      record.processed = outcome.processed;
    } catch (err) {
      record.ok = false;
      record.error = err instanceof Error ? err.message : String(err);
    }
    record.durationMs = Date.now() - jobStartedAt.getTime();
    jobs.push(record);
    await recordScheduledRun(job, trigger, jobStartedAt, record);
  }

  return {
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    jobs,
    failed: jobs.filter((j) => !j.ok).length,
  };
}

/** Hourly tick: auto-release + OTP challenge cleanup + slot lease purge (P8). */
export async function runHourlyJobs(): Promise<SchedulerRunSummary> {
  return runScheduledJobs(HOURLY_JOBS);
}

/** Daily tick: request expiry + bounded retention cleanup. */
export async function runDailyJobs(): Promise<SchedulerRunSummary> {
  return runScheduledJobs(DAILY_JOBS);
}

/** Heavy cleanup pass, executed inside the background worker (15 min). */
export async function runHeavyCleanup(): Promise<SchedulerRunSummary> {
  return runScheduledJobs(HEAVY_JOBS, "worker");
}
