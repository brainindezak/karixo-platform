// Strictly local fixture preparation (isolated E2E harness only).
// The app never imports this module. It creates the synthetic, isolated
// identities that the browser-mode acceptance runner logs into — in the
// disposable isolated Postgres database of the runner, never in any
// development or deployment database. Nothing here is operational: every
// identity, session and secret is created fresh per run.
import assert from "node:assert/strict";
import { lstat, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { generate } from "otplib";
import { seedCompletedSpecialistOnboardingFixture } from "./specialist-onboarding-fixture";

// Enough distinct sessions for parallel tests and the 50-session probe with retries.
const SESSION_POOL_SIZE = 256;

async function main() {
  const [socket, secretPath, sessionsFile] = process.argv.slice(2);
  assert.match(socket ?? "", /^\/tmp\/karixo-qa\.[A-Za-z0-9]{8}\/sock$/);
  const root = join(socket, "..");
  assert.equal(secretPath, join(root, "staff-totp"));
  assert.equal(sessionsFile, join(root, "public-sessions"));
  assert.equal(process.env.DATABASE_URL, `postgresql://karixo_qa@localhost/postgres?host=${socket}`);
  for (const dir of [root, socket]) {
    const stat = await lstat(dir);
    assert.ok(stat.isDirectory() && stat.uid === process.getuid?.() && (stat.mode & 0o077) === 0);
    assert.equal(await realpath(dir), dir);
  }
  assert.ok((await lstat(join(socket, ".s.PGSQL.5432"))).isSocket());
  const { pool } = await import("../../src/db/index");
  try {
    const { rows: [target] } = await pool.query(`SELECT current_user AS role, inet_server_addr() IS NULL AS unix,
      current_setting('listen_addresses') AS listen, current_setting('unix_socket_directories') AS socket,
      (SELECT count(*)::int FROM payments) AS payments`);
    assert.deepEqual(target, { role: "karixo_qa", unix: true, listen: "", socket, payments: 0 });

    // ── Synthetic isolated identities (never seeded, never operational) ──
    const fixtures = [
      { role: "admin", userId: "usr_e2e_superadmin_dev", phone: "09150000001", firstName: "مدیر", lastName: "تست E2E", extra: null },
      { role: "client", userId: "usr_e2e_client_dev", phone: "09150000002", firstName: "مشتری", lastName: "تست E2E", extra: null },
      { role: "support", userId: "usr_e2e_support_dev", phone: "09150000003", firstName: "پشتیبانی", lastName: "تست E2E", extra: null },
      { role: "specialist", userId: "usr_e2e_specialist_dev", phone: "09150000004", firstName: "کارشناس", lastName: "تست E2E", extra: { specialistProfileId: "spc_e2e_specialist_dev" } },
    ];
    // role → enum values
    const roleEnum: Record<string, string> = { admin: "super_admin", client: "client", support: "support_agent", specialist: "specialist" };
    for (const fixture of fixtures) {
      await pool.query(
        `INSERT INTO users (id, phone, username, role, first_name, last_name, is_active, is_verified, accepted_terms, terms_version, terms_accepted_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, true, true, true, '1.0', now(), now(), now())
         ON CONFLICT (id) DO NOTHING`,
        [fixture.userId, fixture.phone, `fixture_${fixture.role}`, roleEnum[fixture.role], fixture.firstName, fixture.lastName]
      );
    }

    // Specialist profile + service claim (only for the specialist fixture).
    const { rows: [specialist] } = await pool.query(
      `SELECT u.id FROM users u JOIN specialist_profiles p ON p.user_id = u.id WHERE u.id = 'usr_e2e_specialist_dev' LIMIT 1`
    );
    if (!specialist) {
      await pool.query(
        `INSERT INTO specialist_profiles (id, user_id, bio, experience_years, skills, verification_status, is_available, province_id, city_id, created_at, updated_at)
         VALUES ('spc_e2e_specialist_dev', 'usr_e2e_specialist_dev', 'پروفایل منحصربه‌فرد E2E ایزوله', 5, $1, 'approved', true, 'tehran', 'tehran-city-0', now(), now())
         ON CONFLICT (id) DO NOTHING`,
        [JSON.stringify(["تعمیر کولر گازی"])]
      );
    }
    await pool.query(`INSERT INTO specialist_private_profiles(specialist_id,onboarding_state)
      VALUES ('spc_e2e_specialist_dev','{"step":"complete"}'::jsonb)
      ON CONFLICT(specialist_id) DO UPDATE SET onboarding_state=excluded.onboarding_state`);
    await pool.query(`UPDATE specialist_services SET is_active=false
      WHERE specialist_id='spc_e2e_specialist_dev' AND service_id<>'svc_ac_repair' AND is_active=true`);
    await pool.query(`UPDATE service_booking_configs SET is_active=false,updated_at=now()
      WHERE specialist_id='spc_e2e_specialist_dev' AND service_id<>'svc_ac_repair' AND is_active=true`);
    await pool.query(
      `INSERT INTO specialist_services (specialist_id, service_id, is_active, subcategory_ids, created_at)
       VALUES ('spc_e2e_specialist_dev', 'svc_ac_repair', true, ARRAY[]::text[], now())
       ON CONFLICT (specialist_id, service_id) DO UPDATE
         SET is_active=true,subcategory_ids=EXCLUDED.subcategory_ids`
    );
    // Qualification rows for the claim (same path the seed refinement uses).
    const { db: appDb } = await import("../../src/db/index");
    const { ensureQualificationRows } = await import("../../src/core/trust/qualification-db");
    await ensureQualificationRows(appDb, {
      specialistId: "spc_e2e_specialist_dev",
      identityApproved: true,
      serviceIds: ["svc_ac_repair"],
    });

    // Model a reviewed fixture for this service without changing risk policy,
    // real data, or the unqualified neighboring services. Mission 8: a
    // reviewed approval is an explicit ADMIN decision — stamp the decision
    // source + reviewer + reason exactly like the admin review route, so the
    // central evaluator returns the row untouched (engine rows are
    // re-determined from evidence and must never be hand-flipped to approved).
    const { QUALIFICATION_ENGINE_VERSION } = await import("../../src/core/trust/qualification");
    const result = await pool.query(`UPDATE specialist_service_qualifications SET status = 'approved',
      decision_source = 'admin', reviewed_by = 'usr_e2e_superadmin_dev',
      reviewed_at = now(), review_note = 'synthetic browser fixture',
      reason_code = 'admin_approved', evidence_fingerprint = NULL,
      engine_version = $1, evaluated_at = now()
      WHERE specialist_id = 'spc_e2e_specialist_dev' AND service_id = 'svc_ac_repair'
      AND EXISTS (SELECT 1 FROM specialist_profiles p JOIN users u ON u.id = p.user_id
        WHERE p.id = 'spc_e2e_specialist_dev' AND u.id = 'usr_e2e_specialist_dev' AND u.role = 'specialist')`,
      [QUALIFICATION_ENGINE_VERSION]);
    assert.equal(result.rowCount, 1);

    // The stored "complete" JSON above is UX-only. Seed real database facts
    // for this socket-only fixture, including the signed owner upload and
    // moderator/admin review transaction that the new activation gate reads.
    await seedCompletedSpecialistOnboardingFixture(appDb, {
      specialistId: "spc_e2e_specialist_dev",
      userId: "usr_e2e_specialist_dev",
      reviewerId: "usr_e2e_superadmin_dev",
      serviceId: "svc_ac_repair",
    });

    // ── Staff TOTP enrollment (superadmin) → file (0600) ──
    const { enrollTotp, isTotpEnrolled, verifyTotpCode } = await import("../../src/services/otp/totp");
    assert.equal(await isTotpEnrolled("usr_e2e_superadmin_dev"), false);
    const { secret } = await enrollTotp("usr_e2e_superadmin_dev", "isolated browser fixture");
    assert.equal(await verifyTotpCode("usr_e2e_superadmin_dev", await generate({ secret })), true);
    await writeFile(secretPath, secret, { mode: 0o600, flag: "wx" });

    // ── Sessions: distinct random tokens per role (0600 JSON) ──
    const { createSession } = await import("../../src/app/api/_lib/session-manager");
    const sessionsDoc: Record<string, { id: string; phone: string; role: string; firstName?: string; lastName?: string; tokens: string[] }> = {};
    for (const fixture of fixtures) {
      const tokens: string[] = [];
      for (let i = 0; i < SESSION_POOL_SIZE; i++) {
        const session = await createSession({ userId: fixture.userId });
        tokens.push(session.token);
      }
      sessionsDoc[fixture.role] = { id: fixture.userId, phone: fixture.phone, role: roleEnum[fixture.role], firstName: fixture.firstName, lastName: fixture.lastName, tokens };
    }
    await writeFile(sessionsFile, JSON.stringify(sessionsDoc), { mode: 0o600, flag: "wx" });
  } finally { await pool.end(); }
}

main().catch((error) => { console.error("Could not prepare isolated browser fixtures", error?.code ?? error?.name); process.exitCode = 1; });
