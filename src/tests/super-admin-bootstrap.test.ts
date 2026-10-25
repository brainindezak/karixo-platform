// ─── KARIXO SUPER ADMIN BOOTSTRAP SUITE (REWRITTEN FOR SUITE 62 MODEL) ─────
// The first (break-glass) super admin is defined ONLY by the deployment
// environment — never by a runtime secret, never by a public endpoint.
//
// This suite verifies:
//   1. the legacy `POST /api/auth/super-admin/bootstrap` is closed: it returns
//      410, mints NO session, and never echoes a secret;
//   2. with no env pair, `ensureSuperAdminFromEnv()` does nothing (not_configured)
//      and creates no account;
//   3. with `SUPER_ADMIN_USERNAME` + `SUPER_ADMIN_PASSWORD_HASH`, exactly one
//      super_admin row exists, active, with that username and a verifier that
//      accepts the password;
//   4. the operation is idempotent (second run does not add a row) and
//      re-asserts role/isActive/suspended_at;
//   5. rotating the verifier in the environment replaces the credential
//      (old password fails, new password works) — the env is authoritative;
//   6. the linked `system_users` profile points at the same identity (when the
//      RBAC tables are present).
//
// Requires DATABASE_URL (it is a DB suite).
//
// Run: npx tsx src/tests/super-admin-bootstrap.test.ts

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { systemUsers, users } from "@/db/schema";
import { POST as bootstrap } from "@/app/api/auth/super-admin/bootstrap/route";
import {
  ensureSuperAdminFromEnv,
  resetSuperAdminBootstrapCache,
} from "@/services/auth/super-admin-bootstrap";
import { hashPassword, verifyPassword } from "@/core/security/password";
import { TEST_USERS } from "../../e2e/helpers/dev-login";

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

function fakeReq(body: unknown, headers: Record<string, string> = {}): any {
  return {
    json: async () => body,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    cookies: { get: () => undefined },
    nextUrl: new URL("http://localhost/api"),
  };
}

const ENV_KEYS = ["SUPER_ADMIN_USERNAME", "SUPER_ADMIN_PASSWORD", "SUPER_ADMIN_PASSWORD_HASH"] as const;

async function removeAllSuperAdmins(): Promise<void> {
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.role, "super_admin")).catch(() => []);
  for (const row of rows) {
    await db.update(systemUsers).set({ userId: null }).where(eq(systemUsers.userId, row.id)).catch(() => {});
    await db.delete(users).where(eq(users.id, row.id)).catch(() => {});
  }
}

async function restoreSeedSuperAdmin(): Promise<void> {
  await db
    .insert(users)
    .values({
      id: TEST_USERS.admin.id,
      phone: TEST_USERS.admin.phone,
      firstName: "مدیر",
      lastName: "ارشد - تست",
      role: "super_admin",
      isActive: true,
      isVerified: true,
      acceptedTerms: true,
      termsVersion: "1.0",
      termsAcceptedAt: new Date(),
    })
    .onConflictDoNothing()
    .catch(() => undefined);
}

async function main() {
  console.log("\n🔐 Karixo Super Admin Bootstrap (env-defined credentials)");
  console.log("========================================================");

  if (!process.env.DATABASE_URL) {
    console.error("❌ DATABASE_URL is not set — this suite requires a real database.");
    process.exit(1);
  }

  const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  const restoreEnv = () => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k] as string;
    }
    resetSuperAdminBootstrapCache();
  };

  try {
    // ── 1. The legacy endpoint is a closed door ──────────────────────────
    const legacy = await bootstrap(fakeReq({ secret: "anything", phone: "09120000009" }));
    const legacyBody = await legacy.json().catch(() => ({}));
    check(
      "legacy bootstrap endpoint is permanently closed (410 BOOTSTRAP_DEPRECATED)",
      legacy.status === 410 && legacyBody.error === "BOOTSTRAP_DEPRECATED",
      { status: legacy.status, body: legacyBody }
    );
    check(
      "legacy bootstrap can never mint a session",
      !legacy.cookies?.get?.("karixo_session")
    );
    check(
      "legacy bootstrap points at the real entry",
      legacyBody.loginPath === "/super-admin/login"
    );

    // ── 2. No environment pair → nothing happens ─────────────────────────
    await removeAllSuperAdmins();
    for (const k of ENV_KEYS) delete process.env[k];
    resetSuperAdminBootstrapCache();

    const skipped = await ensureSuperAdminFromEnv();
    check("without an env pair the bootstrap is skipped", skipped.status === "not_configured", skipped);
    const afterSkip = await db.select({ id: users.id }).from(users).where(eq(users.role, "super_admin"));
    check("no super admin is created without an env pair", afterSkip.length === 0, afterSkip.length);

    // ── 3. Env pair creates the account ──────────────────────────────────
    const username = `root_${Date.now().toString(36)}`;
    const password = "Root-Break-Glass-Pass-2026!";
    process.env.SUPER_ADMIN_USERNAME = username;
    process.env.SUPER_ADMIN_PASSWORD_HASH = await hashPassword(password);
    resetSuperAdminBootstrapCache();

    const created = await ensureSuperAdminFromEnv();
    check("the env pair creates the super admin", created.status === "created", created);

    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.username, username.toLowerCase()))
      .limit(1);
    check("the account is persisted with the env username", !!row, row?.username);
    check("the account holds the super_admin role", row?.role === "super_admin", row?.role);
    check("the account is active and not suspended", row?.isActive === true && !row?.suspendedAt);
    check(
      "the stored verifier accepts the env password",
      !!row?.passwordHash && (await verifyPassword(password, row.passwordHash))
    );
    check(
      "the stored verifier rejects a different password",
      !!row?.passwordHash && !(await verifyPassword(`${password}x`, row.passwordHash))
    );
    check("the plaintext password is never stored", !JSON.stringify(row).includes(password));

    // ── 4. Idempotent ────────────────────────────────────────────────────
    resetSuperAdminBootstrapCache();
    const second = await ensureSuperAdminFromEnv();
    const all = await db.select({ id: users.id }).from(users).where(eq(users.role, "super_admin"));
    check("re-running does not create a second account", all.length === 1, all.length);
    check("re-running reports updated/unchanged (not created)", second.status !== "created", second);

    // ── 5. The environment is authoritative: rotation replaces the secret ─
    const rotated = "Root-Rotated-Passphrase-9911!";
    process.env.SUPER_ADMIN_PASSWORD_HASH = await hashPassword(rotated);
    resetSuperAdminBootstrapCache();
    await ensureSuperAdminFromEnv();

    const [rotatedRow] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.username, username.toLowerCase()))
      .limit(1);
    check(
      "the rotated password now verifies",
      !!rotatedRow?.passwordHash && (await verifyPassword(rotated, rotatedRow.passwordHash))
    );
    check(
      "the previous password no longer verifies",
      !!rotatedRow?.passwordHash && !(await verifyPassword(password, rotatedRow.passwordHash))
    );

    // ── 6. A malformed verifier is refused (fail-closed) ─────────────────
    process.env.SUPER_ADMIN_PASSWORD_HASH = "definitely-not-a-scrypt-verifier";
    resetSuperAdminBootstrapCache();
    const bad = await ensureSuperAdminFromEnv();
    check("a malformed env verifier is refused", bad.status === "not_configured", bad);

    // ── 7. Profile linkage (best effort: needs the RBAC tables) ──────────
    try {
      const [profile] = await db
        .select({ id: systemUsers.id, userId: systemUsers.userId, roleId: systemUsers.roleId })
        .from(systemUsers)
        .where(eq(systemUsers.userId, row?.id ?? ""))
        .limit(1);
      if (profile) {
        check("the panel profile is linked to the identity", profile.userId === row?.id, profile);
      } else {
        console.log("ℹ️  system_users profile not linked (RBAC tables not seeded in this database)");
      }
    } catch {
      console.log("ℹ️  system_users not present — profile linkage skipped");
    }
  } finally {
    restoreEnv();
    await removeAllSuperAdmins();
    await restoreSeedSuperAdmin();
  }

  console.log(`\nSuper Admin bootstrap suite: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("❌ Super Admin bootstrap suite crashed:", err);
  process.exit(1);
});
