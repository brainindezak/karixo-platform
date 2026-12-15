// Isolated integration coverage for create-only super-admin provisioning and
// the complete password + TOTP + database-session login path.
import { randomBytes, randomUUID } from "node:crypto";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { generate } from "otplib";
import { db } from "@/db";
import { roles, sessions, systemUsers, userAuthCredentials, users } from "@/db/schema";
import { totpSecrets } from "@/db/otp-schema";
import { hashPassword, verifyPassword } from "@/core/security/password";
import { hashToken, SESSION_COOKIE, validateSessionAccount } from "@/app/api/_lib/session-manager";
import { POST as staffLogin } from "@/app/api/auth/staff/login/route";
import { POST as totpSetup } from "@/app/api/auth/staff/totp/setup/route";
import { ensureSuperAdminFromEnv, resetSuperAdminBootstrapCache } from "@/services/auth/super-admin-bootstrap";

const execFileAsync = promisify(execFile);
const ENV_KEYS = [
  "SUPER_ADMIN_USERNAME", "SUPER_ADMIN_PASSWORD", "SUPER_ADMIN_PASSWORD_HASH",
  "SUPER_ADMIN_PHONE", "SUPER_ADMIN_FIRST_NAME", "SUPER_ADMIN_LAST_NAME",
  "AUTH_PASSWORD_PEPPER", "STAFF_TOTP_REQUIRED",
] as const;
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
const trackedIds = new Set<string>();
let passed = 0;
let failed = 0;

function check(name: string, condition: boolean): void {
  if (condition) {
    passed++;
    console.log(`✅ ${name}`);
  } else {
    failed++;
    console.error(`❌ ${name}`);
  }
}

function setSuperAdminEnv(username: string, verifier: string): void {
  process.env.SUPER_ADMIN_USERNAME = username;
  process.env.SUPER_ADMIN_PASSWORD_HASH = verifier;
  delete process.env.SUPER_ADMIN_PASSWORD;
  delete process.env.SUPER_ADMIN_PHONE;
  process.env.SUPER_ADMIN_FIRST_NAME = "Fixture Manager";
  process.env.SUPER_ADMIN_LAST_NAME = "Test Account";
  resetSuperAdminBootstrapCache();
}

function fakePost(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify(body),
  });
}

function fixturePhone(): string {
  return `09${String(randomBytes(5).readUIntBE(0, 5) % 1_000_000_000).padStart(9, "0")}`;
}

async function roleId(key: string): Promise<string> {
  const [row] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, key)).limit(1);
  if (!row) throw new Error("fixture role missing");
  return row.id;
}

async function insertFixture(input: {
  id?: string;
  username: string;
  role: "admin" | "super_admin";
  passwordHash: string;
  isActive?: boolean;
  suspendedAt?: Date | null;
  deletedAt?: Date | null;
  mustChangePassword?: boolean;
}): Promise<string> {
  const id = input.id ?? `usr_sa_test_${randomUUID()}`;
  const phone = fixturePhone();
  trackedIds.add(id);
  await db.insert(users).values({
    id, phone, username: input.username, firstName: "Fixture", lastName: "Identity",
    role: input.role as never, isActive: input.isActive ?? true, isVerified: true,
    suspendedAt: input.suspendedAt ?? null, deletedAt: input.deletedAt ?? null,
    mustChangePassword: input.mustChangePassword ?? false,
  });
  await db.insert(userAuthCredentials).values({ userId: id, passwordHash: input.passwordHash });
  await db.insert(systemUsers).values({
    userId: id, phone, firstName: "Fixture", lastName: "Identity", roleId: await roleId(input.role),
    isActive: input.isActive ?? true, mustResetPassword: input.mustChangePassword ?? false,
    status: input.isActive === false ? "inactive" : "active",
    suspendedAt: input.suspendedAt ?? null, deletedAt: input.deletedAt ?? null,
  });
  return id;
}

async function snapshotAccount(id: string): Promise<string> {
  const [user] = await db.select({
    id: users.id, username: users.username, role: users.role, isActive: users.isActive,
    isVerified: users.isVerified, mustChangePassword: users.mustChangePassword,
    suspendedAt: users.suspendedAt, deletedAt: users.deletedAt, phone: users.phone,
    firstName: users.firstName, lastName: users.lastName, updatedAt: users.updatedAt,
  }).from(users).where(eq(users.id, id)).limit(1);
  const [credential] = await db.select({
    passwordHash: userAuthCredentials.passwordHash,
    passwordUpdatedAt: userAuthCredentials.passwordUpdatedAt,
    failedLoginAttempts: userAuthCredentials.failedLoginAttempts,
    lockedUntil: userAuthCredentials.lockedUntil,
  }).from(userAuthCredentials).where(eq(userAuthCredentials.userId, id)).limit(1);
  const [profile] = await db.select({
    userId: systemUsers.userId, roleId: systemUsers.roleId, isActive: systemUsers.isActive,
    mustResetPassword: systemUsers.mustResetPassword, status: systemUsers.status,
    suspendedAt: systemUsers.suspendedAt, deletedAt: systemUsers.deletedAt,
    phone: systemUsers.phone, updatedAt: systemUsers.updatedAt,
  }).from(systemUsers).where(eq(systemUsers.userId, id)).limit(1);
  return JSON.stringify({ user, credential, profile });
}

async function cleanup(ids: Iterable<string>): Promise<void> {
  const all = [...ids];
  if (!all.length) return;
  await db.delete(sessions).where(inArray(sessions.userId, all)).catch(() => undefined);
  await db.delete(totpSecrets).where(inArray(totpSecrets.userId, all)).catch(() => undefined);
  await db.delete(systemUsers).where(inArray(systemUsers.userId, all)).catch(() => undefined);
  await db.delete(users).where(inArray(users.id, all)).catch(() => undefined);
  for (const id of all) trackedIds.delete(id);
}

function invalidTotp(secret: string): Promise<string> {
  return (async () => {
    const now = Date.now();
    const valid = new Set<string>();
    for (const offset of [-30_000, 0, 30_000]) {
      valid.add(await generate({ secret, epoch: now + offset }));
    }
    for (let candidate = 0; candidate < 1_000_000; candidate++) {
      const token = String(candidate).padStart(6, "0");
      if (!valid.has(token)) return token;
    }
    throw new Error("could not construct invalid fixture token");
  })();
}

async function main(): Promise<void> {
  process.env.AUTH_PASSWORD_PEPPER = randomBytes(32).toString("hex");
  process.env.STAFF_TOTP_REQUIRED = "false";
  const password = "Fixture-Only-Strong-Password-2026!";
  const otherPassword = "Fixture-Only-Alternate-Password-2026!";
  const username = `sa_fixture_${randomUUID().slice(0, 8)}`;
  const passwordHash = await hashPassword(password);
  const otherHash = await hashPassword(otherPassword);

  // Verify the shipped CLI and the runtime module implement the same scheme.
  const cli = spawnSync(process.execPath, ["scripts/hash-password.mjs"], {
    input: password,
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: "production" },
    timeout: 30_000,
  });
  const cliStdout = cli.stdout ?? "";
  const cliStderr = cli.stderr ?? "";
  const cliVerifier = cliStdout.trim();
  check("hash CLI exits successfully and emits the runtime scrypt verifier format", cli.status === 0 && /^scrypt\$1\$32768\$8\$1\$[^$]+\$[^$]+$/.test(cliVerifier));
  check("runtime verifier accepts CLI output and rejects wrong password", await verifyPassword(password, cliVerifier) && !(await verifyPassword(`${password}x`, cliVerifier)));
  check("hash CLI output and diagnostics contain neither fixture password nor pepper", !`${cliStdout}${cliStderr}`.includes(password) && !`${cliStdout}${cliStderr}`.includes(process.env.AUTH_PASSWORD_PEPPER!));

  // A duplicated username owned by a non-super-admin is a conflict, not a
  // reason to promote or overwrite that identity.
  const collisionId = await insertFixture({ username, role: "admin", passwordHash });
  const collisionBefore = await snapshotAccount(collisionId);
  setSuperAdminEnv(username, passwordHash);
  const duplicateUsername = await ensureSuperAdminFromEnv();
  check("existing username returns a create-only conflict", duplicateUsername.status === "conflict");
  check("duplicate username account/profile/verifier remain byte-for-byte unchanged", collisionBefore === await snapshotAccount(collisionId));
  check("duplicate username is never promoted to super_admin", (await db.select({ role: users.role }).from(users).where(eq(users.id, collisionId)).limit(1))[0]?.role === "admin");
  await cleanup([collisionId]);

  // First account creation is the only successful write path.
  setSuperAdminEnv(username, passwordHash);
  const created = await ensureSuperAdminFromEnv();
  check("first super-admin bootstrap creates exactly one identity", created.status === "created" && !!created.userId);
  const userId = created.userId ?? "";
  if (userId) trackedIds.add(userId);
  const [createdUser] = await db.select({
    username: users.username, role: users.role, isActive: users.isActive,
    mustChangePassword: users.mustChangePassword,
  }).from(users).where(eq(users.id, userId)).limit(1);
  const [createdCredential] = await db.select({ passwordHash: userAuthCredentials.passwordHash }).from(userAuthCredentials).where(eq(userAuthCredentials.userId, userId)).limit(1);
  const [createdProfile] = await db.select({ userId: systemUsers.userId, isActive: systemUsers.isActive, mustResetPassword: systemUsers.mustResetPassword }).from(systemUsers).where(eq(systemUsers.userId, userId)).limit(1);
  check("new identity gets only the server-assigned super_admin role and forced password change", createdUser?.role === "super_admin" && createdUser.isActive && createdUser.mustChangePassword && createdUser.username === username);
  check("credential and organizational profile are created atomically and linked", !!createdCredential?.passwordHash && createdProfile?.userId === userId && createdProfile.isActive && createdProfile.mustResetPassword);
  check("stored verifier accepts only the configured fixture password", !!createdCredential?.passwordHash && await verifyPassword(password, createdCredential.passwordHash) && !(await verifyPassword(otherPassword, createdCredential.passwordHash)));

  const originalSnapshot = await snapshotAccount(userId);
  resetSuperAdminBootstrapCache();
  const repeated = await ensureSuperAdminFromEnv();
  check("second bootstrap reports Conflict rather than updating an existing row", repeated.status === "conflict");
  check("repeat leaves account, verifier, state, and profile unchanged", originalSnapshot === await snapshotAccount(userId));

  setSuperAdminEnv(`sa_changed_${randomUUID().slice(0, 8)}`, otherHash);
  const changedEnv = await ensureSuperAdminFromEnv();
  check("changed username/hash env is a conflict and never rotates credentials", changedEnv.status === "conflict");
  check("changed env leaves the original account and profile unchanged", originalSnapshot === await snapshotAccount(userId));
  check("changed env does not create a second account", (await db.select({ id: users.id }).from(users).where(eq(users.role, "super_admin"))).length === 1);

  // All account states, including soft-deleted rows, block provisioning and
  // are compared across every field touched by the old adoption/upsert path.
  setSuperAdminEnv(`sa_state_check_${randomUUID().slice(0, 8)}`, otherHash);
  const statusIds = [
    await insertFixture({ username: `sa_active_${randomUUID().slice(0, 6)}`, role: "super_admin", passwordHash }),
    await insertFixture({ username: `sa_inactive_${randomUUID().slice(0, 6)}`, role: "super_admin", passwordHash, isActive: false }),
    await insertFixture({ username: `sa_suspended_${randomUUID().slice(0, 6)}`, role: "super_admin", passwordHash, suspendedAt: new Date() }),
    await insertFixture({ username: `sa_deleted_${randomUUID().slice(0, 6)}`, role: "super_admin", passwordHash, deletedAt: new Date() }),
  ];
  const statusSnapshots = await Promise.all(statusIds.map(snapshotAccount));
  const existingState = await ensureSuperAdminFromEnv();
  check("any existing super_admin, regardless of account state, returns Conflict", existingState.status === "conflict");
  check("active, inactive, suspended, and deleted accounts plus profiles remain unchanged", JSON.stringify(await Promise.all(statusIds.map(snapshotAccount))) === JSON.stringify(statusSnapshots));
  check("the bootstrap never adopts the oldest or another existing super_admin", (await db.select({ id: users.id }).from(users).where(eq(users.role, "super_admin"))).length === statusIds.length + 1);

  // Full route-level path: no session until password + enrolled TOTP both pass.
  setSuperAdminEnv(username, passwordHash);
  const wrongPasswordResponse = await staffLogin(fakePost("http://localhost/api/auth/staff/login", { entry: "super-admin", username, password: `${password}wrong` }));
  check("correct username with wrong password is rejected without a session", wrongPasswordResponse.status === 401 && !wrongPasswordResponse.cookies.get(SESSION_COOKIE));
  const enrollmentRequired = await staffLogin(fakePost("http://localhost/api/auth/staff/login", { entry: "super-admin", username, password }));
  const enrollmentRequiredBody = await enrollmentRequired.json();
  check("password-only super-admin login is denied and issues no cookie", enrollmentRequired.status === 403 && enrollmentRequiredBody.error === "TOTP_REQUIRED" && enrollmentRequiredBody.reason === "totp_enrollment_required" && !enrollmentRequired.cookies.get(SESSION_COOKIE));

  const begin = await totpSetup(fakePost("http://localhost/api/auth/staff/totp/setup", { step: "begin", username, password }));
  const beginBody = await begin.json();
  const totpSecret = beginBody.data?.secret as string | undefined;
  check("initial enrollment is available only as a no-session first-factor setup", begin.status === 200 && typeof totpSecret === "string" && !begin.cookies.get(SESSION_COOKIE));
  check("TOTP seed response is no-store", begin.headers.get("cache-control") === "no-store");
  const duplicateBegin = await totpSetup(fakePost("http://localhost/api/auth/staff/totp/setup", { step: "begin", username, password }));
  const duplicateBeginBody = await duplicateBegin.json();
  check("repeated enrollment may recover only the same pending TOTP seed", duplicateBegin.status === 200 && duplicateBeginBody.data?.secret === totpSecret);

  if (totpSecret) {
    const badSetupCode = await invalidTotp(totpSecret);
    const invalidSetup = await totpSetup(fakePost("http://localhost/api/auth/staff/totp/setup", { step: "verify", username, password, totp: badSetupCode }));
    check("invalid TOTP cannot activate initial enrollment", invalidSetup.status === 400 && (await invalidSetup.json()).error === "INVALID_TOTP");
    const setupCode = await generate({ secret: totpSecret });
    const activatedAtStep = Math.floor(Date.now() / 30_000);
    const verifySetup = await totpSetup(fakePost("http://localhost/api/auth/staff/totp/setup", { step: "verify", username, password, totp: setupCode }));
    check("valid TOTP activates enrollment without issuing a login session", verifySetup.status === 200 && (await verifySetup.json()).data?.enrolled === true && !verifySetup.cookies.get(SESSION_COOKIE));
    const activeDuplicate = await totpSetup(fakePost("http://localhost/api/auth/staff/totp/setup", { step: "begin", username, password }));
    check("active TOTP enrollment cannot be replaced through setup", activeDuplicate.status === 409 && (await activeDuplicate.json()).error === "TOTP_SETUP_EXISTS");

    const replay = await staffLogin(fakePost("http://localhost/api/auth/staff/login", { entry: "super-admin", username, password, totp: setupCode }));
    check("the consumed enrollment code cannot be replayed to mint a session", replay.status === 403 && !replay.cookies.get(SESSION_COOKIE));
    const missingTotp = await staffLogin(fakePost("http://localhost/api/auth/staff/login", { entry: "super-admin", username, password }));
    check("enrolled super-admin login without TOTP is rejected", missingTotp.status === 403 && !missingTotp.cookies.get(SESSION_COOKIE));

    const nextStepAt = (activatedAtStep + 1) * 30_000;
    while (Date.now() < nextStepAt) await new Promise((resolve) => setTimeout(resolve, 100));
    const badLoginCode = await invalidTotp(totpSecret);
    const invalidLogin = await staffLogin(fakePost("http://localhost/api/auth/staff/login", { entry: "super-admin", username, password, totp: badLoginCode }));
    check("enrolled super-admin login with invalid TOTP is rejected", invalidLogin.status === 403 && !invalidLogin.cookies.get(SESSION_COOKIE));

    const validTotp = await generate({ secret: totpSecret });
    const successfulLogin = await staffLogin(fakePost("http://localhost/api/auth/staff/login", { entry: "super-admin", username, password, totp: validTotp, role: "client" }));
    const loginBody = await successfulLogin.json();
    const cookie = successfulLogin.cookies.get(SESSION_COOKIE);
    check("password + fresh TOTP succeeds; request-supplied role is ignored", successfulLogin.status === 200 && loginBody.data?.user?.role === "super_admin" && loginBody.data?.user?.mustChangePassword === true && loginBody.data?.redirectPath === "/admin/account/password" && !!cookie);
    check("session cookie has HttpOnly, SameSite=Lax, no-store protections", !!cookie?.httpOnly && cookie.sameSite === "lax" && successfulLogin.headers.get("cache-control") === "no-store");
    const [storedSession] = await db.select({ userId: sessions.userId, tokenHash: sessions.tokenHash, revokedAt: sessions.revokedAt }).from(sessions).where(eq(sessions.tokenHash, hashToken(cookie?.value ?? ""))).limit(1);
    check("issued session is persisted by token hash, never by raw cookie", storedSession?.userId === userId && storedSession.tokenHash === hashToken(cookie?.value ?? "") && !storedSession.tokenHash.includes(cookie?.value ?? ""));
    const validatedSession = cookie ? await validateSessionAccount(cookie.value) : null;
    check("persisted session resolves to the same DB super-admin and forced-change state", validatedSession?.id === userId && validatedSession.role === "super_admin" && validatedSession.mustChangePassword === true);

    // Role and destination remain database-authoritative: an admin cannot
    // claim super_admin by putting a role in the JSON request.
    const adminPassword = "Fixture-Admin-Password-2026!";
    const adminId = await insertFixture({ username: `admin_fixture_${randomUUID().slice(0, 8)}`, role: "admin", passwordHash: await hashPassword(adminPassword) });
    const roleSpoof = await staffLogin(fakePost("http://localhost/api/auth/staff/login", { entry: "super-admin", username: (await db.select({ username: users.username }).from(users).where(eq(users.id, adminId)).limit(1))[0]?.username, password: adminPassword, role: "super_admin" }));
    check("non-super-admin cannot use a forged role or the super-admin entry", roleSpoof.status === 403 && (await roleSpoof.json()).error === "WRONG_ENTRY" && !roleSpoof.cookies.get(SESSION_COOKIE));
    await cleanup([adminId]);
  }

  // Cross-process race (separate Node processes do not share the in-memory
  // promise cache): the transaction lock and DB checks allow exactly one row.
  await cleanup([...trackedIds]);
  const concurrentUsername = `sa_race_${randomUUID().slice(0, 8)}`;
  setSuperAdminEnv(concurrentUsername, passwordHash);
  const childCode = `import { ensureSuperAdminFromEnv } from './src/services/auth/super-admin-bootstrap.ts'; const result = await ensureSuperAdminFromEnv(); console.log(JSON.stringify(result));`;
  const childResults = await Promise.all(Array.from({ length: 5 }, async () => {
    const child = await execFileAsync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", childCode], {
      env: process.env,
      maxBuffer: 1024 * 1024,
    });
    const resultLine = child.stdout.split(/\r?\n/).filter((line) => line.startsWith("{")).at(-1);
    return resultLine ? JSON.parse(resultLine) as { status: string; userId?: string } : null;
  }));
  const concurrentCreated = childResults.filter((result) => result?.status === "created");
  const concurrentConflicts = childResults.filter((result) => result?.status === "conflict");
  check("five independent processes create at most one super-admin", concurrentCreated.length === 1 && concurrentConflicts.length === 4);
  const [raceUser] = await db.select({ id: users.id }).from(users).where(eq(users.username, concurrentUsername)).limit(1);
  if (raceUser) trackedIds.add(raceUser.id);
  const raceCount = (await db.select({ id: users.id }).from(users).where(eq(users.role, "super_admin"))).length;
  const [raceProfile] = raceUser ? await db.select({ userId: systemUsers.userId }).from(systemUsers).where(eq(systemUsers.userId, raceUser.id)).limit(1) : [];
  check("concurrent bootstrap leaves one linked account/profile and no partial writes", !!raceUser && raceCount === 1 && raceProfile?.userId === raceUser.id);

  console.log(`\nSuper-admin bootstrap/auth suite: ${passed} passed, ${failed} failed`);
}

main().catch((err) => {
  console.error("Super-admin bootstrap/auth suite crashed", err instanceof Error ? err.name : "unknown error");
  failed++;
}).finally(async () => {
  try {
    await cleanup([...trackedIds]);
  } finally {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key] as string;
    }
    resetSuperAdminBootstrapCache();
    process.exit(failed > 0 ? 1 : 0);
  }
});
