// ─── KARIXO SCHEDULED JOBS SUITE (P2) ─────────────────────────────────────
// Integration tests for the scheduled/background maintenance pipeline:
//   - auto-release idempotency, concurrency safety, disputed/future guards
//     (the financial-adjacent job — hardened in P2 with a status-predicate
//     UPDATE so overlapping runs cannot double-release or double-audit)
//   - orchestrator failure isolation (one job throws ⇒ others still run and
//     the error is recorded in `scheduled_runs`)
//   - bounded cleanup resumability (limit deletes only N rows per pass)
//   - background worker fail-closed auth (no/mismatched secret ⇒ 401)
//   - netlify.toml regression guard (esbuild bundler + schedules present)
//
// Talks to a real database (same pattern as the other suites): requires
// DATABASE_URL and migration 0028 applied.

import { db } from "@/db";
import { sql, eq, gt } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  bookings,
  bookingEvents,
  users,
  categories,
  services,
  clientProfiles,
  specialistProfiles,
  sessions,
  scheduledRuns,
} from "@/db/schema";
import { autoReleaseExpiredConfirmations } from "@/core/booking/autoRelease";
import {
  runScheduledJobs,
  runHourlyJobs,
} from "@/services/maintenance/scheduler-run";
import { cleanupExpiredSessions } from "@/services/maintenance/cleanup-service";
// The Netlify function is ESM (.mjs) with no TS declarations; tsx loads it at
// runtime. `@ts-expect-error` stays armed — if declarations are ever added,
// this line starts failing and the import should be typed properly.
// @ts-expect-error .mjs Netlify function has no type declarations
import { handler as maintenanceWorkerHandler } from "../../netlify/functions/karixo-maintenance-worker.mjs";

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) {
    passed++;
    console.log(`✅ ${name}`);
  } else {
    failed++;
    console.log(`❌ ${name}`, extra ?? "");
  }
}

/** Deterministic pseudo-phone from an id — unique per seed (no stamp-tail collisions). */
function phoneFromId(id: string, prefix: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 1_000_000;
  return `${prefix}${String(h).padStart(7, "0")}`;
}

async function countBookingEvents(bookingId: string): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(bookingEvents)
    .where(eq(bookingEvents.bookingId, bookingId));
  return rows[0]?.count ?? 0;
}

async function getBookingStatus(bookingId: string): Promise<string | undefined> {
  const rows = await db
    .select({ status: bookings.status, autoReleaseAt: bookings.autoReleaseAt })
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1);
  return rows[0]?.status;
}

async function seedBooking(opts: {
  id: string;
  clientUserId: string;
  specUserId: string;
  categoryId: string;
  serviceId: string;
  clientId: string;
  specId: string;
  status: "waiting_confirmation" | "disputed";
  autoReleaseAt: Date;
}): Promise<void> {
  await db.insert(users).values([
    { id: opts.clientUserId, phone: phoneFromId(opts.clientUserId, "0917"), role: "client", isActive: true, isVerified: true },
    { id: opts.specUserId, phone: phoneFromId(opts.specUserId, "0935"), role: "specialist", isActive: true, isVerified: true },
  ]);
  await db.insert(categories).values({ id: opts.categoryId, name: "تست", slug: opts.categoryId, sortOrder: 0 });
  await db.insert(services).values({ id: opts.serviceId, categoryId: opts.categoryId, name: "خدمت تست", slug: opts.serviceId, sortOrder: 0 });
  await db.insert(clientProfiles).values({ id: opts.clientId, userId: opts.clientUserId });
  await db.insert(specialistProfiles).values({ id: opts.specId, userId: opts.specUserId });
  await db.insert(bookings).values({
    id: opts.id,
    specialistId: opts.specId,
    clientId: opts.clientId,
    userId: opts.clientUserId,
    serviceId: opts.serviceId,
    bookingDate: "2026-08-24",
    startTime: "10:00",
    endTime: "11:00",
    status: opts.status as any,
    price: "100000",
    autoReleaseAt: opts.autoReleaseAt,
  } as any);
}

async function main() {
  console.log("\n⏰ Karixo Scheduled Jobs Suite");
  console.log("==================================================");

  if (!process.env.DATABASE_URL) {
    console.error("❌ DATABASE_URL is required for the scheduled jobs suite");
    process.exit(1);
  }

  const testStart = new Date();
  const stamp = `${Date.now()}`;
  const b1 = `bk_p2a_${stamp}`;
  const b2 = `bk_p2b_${stamp}`;
  const b3 = `bk_p2c_${stamp}`;
  const b4 = `bk_p2d_${stamp}`;

  try {
    // ── 0. Schema + config guards ──────────────────────────────────────────
    const tbl = await db.execute<{ exists: boolean }>(sql`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'scheduled_runs'
      ) AS exists
    `);
    check("migration 0028 applied: scheduled_runs table exists", tbl.rows[0]?.exists === true);

    const netlifyToml = readFileSync(join(process.cwd(), "netlify.toml"), "utf8");
    check(
      "netlify.toml forces esbuild bundler (required for @/ alias)",
      /node_bundler\s*=\s*"esbuild"/.test(netlifyToml)
    );
    check(
      "netlify.toml declares @hourly and @daily schedules + background worker",
      netlifyToml.includes('schedule = "@hourly"') &&
        netlifyToml.includes('schedule = "@daily"') &&
        netlifyToml.includes('background = true')
    );

    // ── 1. Auto-release: idempotent double-run ────────────────────────────
    await seedBooking({
      id: b1,
      clientUserId: `usr_p2a_c_${stamp}`,
      specUserId: `usr_p2a_s_${stamp}`,
      categoryId: `cat_p2a_${stamp}`,
      serviceId: `svc_p2a_${stamp}`,
      clientId: `cli_p2a_${stamp}`,
      specId: `spc_p2a_${stamp}`,
      status: "waiting_confirmation",
      autoReleaseAt: new Date(Date.now() - 60 * 60 * 1000), // past window
    });

    const first = await autoReleaseExpiredConfirmations();
    check("auto-release processes an expired waiting_confirmation booking", first.processed === 1, first);
    check("auto-release flips status to customer_confirmed", (await getBookingStatus(b1)) === "customer_confirmed");
    check("auto-release clears autoReleaseAt", (await db.select({ a: bookings.autoReleaseAt }).from(bookings).where(eq(bookings.id, b1)).limit(1)).length > 0
      ? (await db.select({ a: bookings.autoReleaseAt }).from(bookings).where(eq(bookings.id, b1)))[0].a === null
      : false);
    check("auto-release writes exactly one bookingEvents audit row", (await countBookingEvents(b1)) === 1);

    const second = await autoReleaseExpiredConfirmations();
    check("auto-release second run is a no-op (idempotent)", second.processed === 0, second);
    check("auto-release second run writes no duplicate event", (await countBookingEvents(b1)) === 1);

    // ── 2. Auto-release: future window never released ─────────────────────
    await seedBooking({
      id: b2,
      clientUserId: `usr_p2b_c_${stamp}`,
      specUserId: `usr_p2b_s_${stamp}`,
      categoryId: `cat_p2b_${stamp}`,
      serviceId: `svc_p2b_${stamp}`,
      clientId: `cli_p2b_${stamp}`,
      specId: `spc_p2b_${stamp}`,
      status: "waiting_confirmation",
      autoReleaseAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // future
    });
    const future = await autoReleaseExpiredConfirmations();
    check("auto-release skips bookings still inside the safety window", future.processed === 0, future);
    check("future booking stays waiting_confirmation", (await getBookingStatus(b2)) === "waiting_confirmation");

    // ── 3. Auto-release: disputed rows never released ─────────────────────
    await seedBooking({
      id: b3,
      clientUserId: `usr_p2c_c_${stamp}`,
      specUserId: `usr_p2c_s_${stamp}`,
      categoryId: `cat_p2c_${stamp}`,
      serviceId: `svc_p2c_${stamp}`,
      clientId: `cli_p2c_${stamp}`,
      specId: `spc_p2c_${stamp}`,
      status: "disputed",
      autoReleaseAt: new Date(Date.now() - 60 * 60 * 1000), // past, but disputed
    });
    const disputed = await autoReleaseExpiredConfirmations();
    check("auto-release never touches disputed bookings", disputed.processed === 0, disputed);
    check("disputed booking status unchanged", (await getBookingStatus(b3)) === "disputed");
    check("disputed booking produced no event", (await countBookingEvents(b3)) === 0);

    // ── 4. Auto-release: concurrent runs cannot double-release ────────────
    await seedBooking({
      id: b4,
      clientUserId: `usr_p2d_c_${stamp}`,
      specUserId: `usr_p2d_s_${stamp}`,
      categoryId: `cat_p2d_${stamp}`,
      serviceId: `svc_p2d_${stamp}`,
      clientId: `cli_p2d_${stamp}`,
      specId: `spc_p2d_${stamp}`,
      status: "waiting_confirmation",
      autoReleaseAt: new Date(Date.now() - 60 * 60 * 1000),
    });
    const [r1, r2] = await Promise.all([
      autoReleaseExpiredConfirmations(),
      autoReleaseExpiredConfirmations(),
    ]);
    check("concurrent runs release the booking exactly once", r1.processed + r2.processed === 1, { r1: r1.processed, r2: r2.processed });
    check("concurrent runs write exactly one event", (await countBookingEvents(b4)) === 1);

    // ── 5. Orchestrator: one job failing must not kill the batch ──────────
    const partial = await runScheduledJobs(["request_expiry", "bogus_job"] as any);
    check("orchestrator runs the healthy job despite a failing sibling", partial.jobs[0]?.ok === true && partial.jobs[1]?.ok === false, partial.jobs);
    check("orchestrator reports the failure count", partial.failed === 1, partial.failed);
    const bogusRows = await db
      .select({ success: scheduledRuns.success, errorMessage: scheduledRuns.errorMessage })
      .from(scheduledRuns)
      .where(eq(scheduledRuns.jobName, "bogus_job"))
      .limit(1);
    check("failing job is recorded as failed in scheduled_runs", bogusRows[0]?.success === false && !!bogusRows[0]?.errorMessage, bogusRows[0]);

    // ── 6. Hourly tick records every run in scheduled_runs ────────────────
    const hourly = await runHourlyJobs();
    // P8: registry now = auto_release, otp_challenge_cleanup, slot_reservation_cleanup.
    check("hourly tick ran every registered job", hourly.jobs.length === 3 && hourly.failed === 0, hourly.jobs);
    check("slot_reservation_cleanup ran (P8)", hourly.jobs.some((j) => j.job === "slot_reservation_cleanup" && j.ok), hourly.jobs);
    const autoReleaseLog = await db
      .select({ success: scheduledRuns.success })
      .from(scheduledRuns)
      .where(eq(scheduledRuns.jobName, "auto_release"))
      .limit(1);
    check("auto_release run is recorded (success)", autoReleaseLog[0]?.success === true);

    // ── 7. Bounded cleanup: limit deletes N rows per pass, resumable ──────
    const uid = `usr_p2e_${stamp}`;
    await db.insert(users).values({ id: uid, phone: phoneFromId(uid, "0931"), role: "client", isActive: true, isVerified: true });
    const past = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000); // 20 days past expiry-ish
    await db.insert(sessions).values([
      { id: `sess_p2e_1_${stamp}`, userId: uid, tokenHash: `t1${stamp}`, expiresAt: past },
      { id: `sess_p2e_2_${stamp}`, userId: uid, tokenHash: `t2${stamp}`, expiresAt: past },
      { id: `sess_p2e_3_${stamp}`, userId: uid, tokenHash: `t3${stamp}`, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) }, // not expired
    ]);
    const p1 = await cleanupExpiredSessions(1);
    const p2 = await cleanupExpiredSessions(1);
    const p3 = await cleanupExpiredSessions(1);
    check("bounded cleanup deletes exactly 1 row per pass", p1.deletedCount === 1 && p2.deletedCount === 1 && p3.deletedCount === 0, [p1.deletedCount, p2.deletedCount, p3.deletedCount]);
    const remainingSessions = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, uid));
    check("only the non-expired session survives bounded cleanup", remainingSessions.length === 1 && remainingSessions[0].id === `sess_p2e_3_${stamp}`, remainingSessions);

    // ── 8. Background worker: fail-closed auth ────────────────────────────
    const originalSecret = process.env.KARIXO_MAINTENANCE_SECRET;
    try {
      process.env.KARIXO_MAINTENANCE_SECRET = "test-secret";
      const noHeader = await maintenanceWorkerHandler({ headers: {} });
      check("worker without secret header → 401", noHeader.statusCode === 401, noHeader.statusCode);
      const wrongHeader = await maintenanceWorkerHandler({ headers: { "x-karixo-maintenance-secret": "wrong" } });
      check("worker with wrong secret header → 401", wrongHeader.statusCode === 401, wrongHeader.statusCode);
      const ok = await maintenanceWorkerHandler({ headers: { "x-karixo-maintenance-secret": "test-secret" } });
      check("worker with correct secret header → 200", ok.statusCode === 200, ok.statusCode);

      delete process.env.KARIXO_MAINTENANCE_SECRET;
      const unset = await maintenanceWorkerHandler({ headers: { "x-karixo-maintenance-secret": "test-secret" } });
      check("worker with secret unset → 401 (fail-closed)", unset.statusCode === 401, unset.statusCode);
    } finally {
      if (originalSecret === undefined) delete process.env.KARIXO_MAINTENANCE_SECRET;
      else process.env.KARIXO_MAINTENANCE_SECRET = originalSecret;
    }
  } finally {
    // ── Cleanup (best-effort; cascade covers bookings→events) ─────────────
    const userIds = [
      `usr_p2a_c_${stamp}`, `usr_p2a_s_${stamp}`,
      `usr_p2b_c_${stamp}`, `usr_p2b_s_${stamp}`,
      `usr_p2c_c_${stamp}`, `usr_p2c_s_${stamp}`,
      `usr_p2d_c_${stamp}`, `usr_p2d_s_${stamp}`,
      `usr_p2e_${stamp}`,
    ];
    const bookingIds = [b1, b2, b3, b4];
    const serviceIds = [`svc_p2a_${stamp}`, `svc_p2b_${stamp}`, `svc_p2c_${stamp}`, `svc_p2d_${stamp}`];
    const categoryIds = [`cat_p2a_${stamp}`, `cat_p2b_${stamp}`, `cat_p2c_${stamp}`, `cat_p2d_${stamp}`];

    for (const id of bookingIds) await db.delete(bookings).where(eq(bookings.id, id)).catch(() => {});
    await db.delete(sessions).where(eq(sessions.userId, `usr_p2e_${stamp}`)).catch(() => {});
    for (const id of userIds) await db.delete(clientProfiles).where(eq(clientProfiles.userId, id)).catch(() => {});
    for (const id of userIds) await db.delete(specialistProfiles).where(eq(specialistProfiles.userId, id)).catch(() => {});
    for (const id of userIds) await db.delete(users).where(eq(users.id, id)).catch(() => {});
    for (const id of serviceIds) await db.delete(services).where(eq(services.id, id)).catch(() => {});
    for (const id of categoryIds) await db.delete(categories).where(eq(categories.id, id)).catch(() => {});
    await db.delete(scheduledRuns).where(gt(scheduledRuns.startedAt, testStart)).catch(() => {});
  }

  console.log("==================================================");
  console.log(`📊 نتایج: ${passed} موفق، ${failed} ناموفق از ${passed + failed} تست`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("❌ scheduled jobs suite crashed:", err);
  process.exit(1);
});
