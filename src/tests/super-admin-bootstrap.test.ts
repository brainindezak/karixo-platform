// ─── KARIXO FIRST SUPER ADMIN BOOTSTRAP SUITE (PHASE 6) ───────────────────
// Verifies the environment-secret, rate-limited, auditable, one-time bootstrap:
//   * disabled when SUPER_ADMIN_BOOTSTRAP_SECRET is absent,
//   * invalid secret → 403, secret never echoed,
//   * already-configured DB → 409,
//   * success creates a super_admin user + authoritative HttpOnly session
//     with redirectPath /super-admin,
//   * second attempt after success → 409 (one-time, even with the same secret),
//   * the secret is not persisted or logged.
//
// The suite temporarily removes the seeded super_admin so it can exercise the
// first-bootstrap path, then restores it in `finally`.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, userActivityLogs } from "@/db/schema";
import { POST as bootstrap } from "@/app/api/auth/super-admin/bootstrap/route";
import { TEST_USERS } from "../../e2e/helpers/dev-login";
import { resolvePostAuthDestination } from "@/core/auth/destination";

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
    headers: {
      get: (name: string) => headers[name.toLowerCase()] ?? null,
    },
    cookies: { get: () => undefined },
    nextUrl: new URL("http://localhost/api"),
  };
}

async function removeAllSuperAdmins(): Promise<void> {
  await db.delete(users).where(eq(users.role, "super_admin")).catch(() => {});
}

async function restoreSeedSuperAdmin(): Promise<void> {
  await db.insert(users).values({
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
    phoneVerifiedAt: new Date(),
  }).onConflictDoNothing();
}

async function main() {
  console.log("\n👑 Karixo First Super Admin Bootstrap (Phase 6)");
  console.log("==================================================");

  if (!process.env.DATABASE_URL) {
    console.error("❌ DATABASE_URL is required for the bootstrap suite");
    process.exit(1);
  }

  const stamp = Date.now().toString(36);
  const secret = `bootstrap-secret-${stamp}-${Math.random().toString(36).slice(2)}`;
  const phone = `0920${String((Date.now() % 10_000_000)).padStart(7, "0")}`;
  const prevSecret = process.env.SUPER_ADMIN_BOOTSTRAP_SECRET;
  const prevRateBackend = process.env.RATE_LIMIT_BACKEND;
  // Each test gets its own IP so the durable rate limiter cannot pollute runs.
  const ip = `10.10.${Date.now() % 200}.${Math.floor(Math.random() * 200)}`;

  try {
    process.env.RATE_LIMIT_BACKEND = "memory";

    // ── 1. Disabled without secret ─────────────────────────────────────────
    delete process.env.SUPER_ADMIN_BOOTSTRAP_SECRET;
    const disabled = await bootstrap(fakeReq(
      { secret, phone, firstName: "مدیر", lastName: "راه‌اندازی" },
      { "x-forwarded-for": ip }
    ));
    const disabledBody = await disabled.json().catch(() => ({}));
    check("bootstrap disabled when secret absent (403)", disabled.status === 403 && disabledBody.error === "BOOTSTRAP_DISABLED", disabledBody);

    // ── 2. Invalid secret ──────────────────────────────────────────────────
    process.env.SUPER_ADMIN_BOOTSTRAP_SECRET = secret;
    const invalid = await bootstrap(fakeReq(
      { secret: "wrong-secret", phone, firstName: "مدیر", lastName: "راه‌اندازی" },
      { "x-forwarded-for": ip }
    ));
    const invalidBody = await invalid.json().catch(() => ({}));
    check("invalid bootstrap secret is rejected (403)", invalid.status === 403 && invalidBody.error === "INVALID_SECRET", invalidBody);
    check("secret is never echoed in the response", !JSON.stringify(invalidBody).includes(secret));

    // ── 3. Already configured (seed super_admin present) ───────────────────
    const already = await bootstrap(fakeReq(
      { secret, phone, firstName: "مدیر", lastName: "راه‌اندازی" },
      { "x-forwarded-for": ip }
    ));
    const alreadyBody = await already.json().catch(() => ({}));
    check("already-configured DB returns 409", already.status === 409 && alreadyBody.error === "ALREADY_CONFIGURED", alreadyBody);

    // ── 4. First-bootstrap success ─────────────────────────────────────────
    await removeAllSuperAdmins();
    const success = await bootstrap(fakeReq(
      { secret, phone, firstName: "مدیر", lastName: "راه‌اندازی" },
      { "x-forwarded-for": ip }
    ));
    const successBody = await success.json().catch(() => ({}));
    check("bootstrap succeeds with valid secret when DB is empty", success.status === 200 && successBody.success === true, { status: success.status, body: successBody });
    check("bootstrap returns the authoritative super_admin redirect", successBody.data?.redirectPath === "/super-admin", successBody.data?.redirectPath);
    check("bootstrap returns a super_admin user", successBody.data?.user?.role === "super_admin", successBody.data?.user);
    check("bootstrap sets an HttpOnly session cookie", success.cookies?.get?.("karixo_session")?.value?.length === 64);
    check("successful bootstrap returns the redirect from the pure resolver", successBody.data?.redirectPath === resolvePostAuthDestination({ role: "super_admin" }));

    const [created] = await db.select({ phone: users.phone, role: users.role }).from(users).where(eq(users.phone, phone)).limit(1);
    check("bootstrap persisted a super_admin user", !!created && created.role === "super_admin", created);

    const audit = await db
      .select({ action: userActivityLogs.action, metadata: userActivityLogs.metadata })
      .from(userActivityLogs)
      .where(eq(userActivityLogs.action, "super_admin_bootstrap_success"))
      .orderBy(userActivityLogs.createdAt);
    const successAudit = audit[audit.length - 1];
    check("bootstrap wrote an audit log", !!successAudit);
    check("audit log does not contain the secret", !JSON.stringify(successAudit?.metadata ?? {}).includes(secret));

    // ── 5. One-time: a super_admin now exists ───────────────────────────────
    const again = await bootstrap(fakeReq(
      { secret, phone, firstName: "مدیر", lastName: "راه‌اندازی" },
      { "x-forwarded-for": ip }
    ));
    const againBody = await again.json().catch(() => ({}));
    check("second bootstrap after success is rejected (409, one-time)", again.status === 409 && againBody.error === "ALREADY_CONFIGURED", againBody);

    console.log(`\nSuper Admin bootstrap suite: ${passed} passed, ${failed} failed`);
  } catch (err) {
    console.error("❌ Super Admin bootstrap suite crashed:", err);
    failed++;
  } finally {
    await db.delete(users).where(eq(users.phone, phone)).catch(async () => {});
    await restoreSeedSuperAdmin();
    if (prevSecret === undefined) delete process.env.SUPER_ADMIN_BOOTSTRAP_SECRET;
    else process.env.SUPER_ADMIN_BOOTSTRAP_SECRET = prevSecret;
    if (prevRateBackend === undefined) delete process.env.RATE_LIMIT_BACKEND;
    else process.env.RATE_LIMIT_BACKEND = prevRateBackend;
    process.exit(failed > 0 ? 1 : 0);
  }
}

main();
