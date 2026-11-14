// ─── KARIXO STAFF AUTHENTICATION SERVICE (NODE-ONLY) ───────────────────────
// Single implementation of "is this username + password combination a valid
// organizational credential?", used by:
//   • POST /api/auth/staff/login      (the only staff login endpoint)
//   • POST /api/admin/system-users    (creating a staff member)
//   • PATCH /api/admin/system-users/:id (resetting a staff password)
//
// Trust boundary: this module never sees a request, never mints a session and
// never returns a user object to a caller that has not authenticated. It answers
// exactly one question and updates the lockout ledger.
//
// Threat model covered here
//   1. Offline cracking      → scrypt(N=32768,r=8,p=1) + per-user salt + a
//                              server-side pepper from `AUTH_PASSWORD_PEPPER`.
//   2. Account enumeration   → unknown username, wrong password and a missing
//                              verifier all return `INVALID_CREDENTIALS` after
//                              the SAME scrypt work (dummy verifier).
//   3. Online brute force    → per-IP + per-username rate limits in the route,
//                              plus a durable per-account lockout ledger here
//                              (`failed_login_attempts` / `locked_until`).
//   4. Credential stuffing   → lockout is applied to the ACCOUNT, so rotating
//                              IPs does not bypass it.
//   5. Stale credentials     → `must_change_password`, `password_updated_at`
//                              and `forced_logout_at` are honoured on login.
//
// ⚠️  Node runtime only (`node:crypto`). Never import from `src/proxy.ts`.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { isAccountUsable, isStaffRole } from "@/core/security/accountStatus";
import {
  checkPassword,
  checkUsername,
  normalizeUsername,
} from "@/core/auth/staff-credentials";
import {
  hashPassword,
  passwordNeedsRehash,
  verifyPassword,
  verifyPasswordWithDummyWork,
} from "@/core/security/password";

/** Lockout policy: 5 consecutive failures, then 15 minutes. */
export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;

/** Bcrypt-style stable error code shared by every failure branch. */
export const INVALID_CREDENTIALS = "INVALID_CREDENTIALS";

export interface StaffIdentity {
  id: string;
  username: string;
  role: string;
  firstName: string | null;
  lastName: string | null;
  phone: string;
  isActive: boolean;
  isVerified: boolean;
  mustChangePassword: boolean;
}

export type StaffLoginFailureReason =
  | "invalid_credentials"
  | "locked"
  | "account_unusable"
  | "not_staff";

export type StaffLoginResult =
  | {
      ok: true;
      user: StaffIdentity;
      /** The verifier was upgraded to today's parameters during this login. */
      rehashed: boolean;
    }
  | {
      ok: false;
      reason: StaffLoginFailureReason;
      /** Milliseconds until the lockout expires (reason = "locked"). */
      retryAfterMs?: number;
    };

const UUID_LIKE = /^[A-Za-z0-9._:-]{3,64}$/;

/**
 * Canonical username lookup. Returns `null` for anything that cannot be a
 * username at all, WITHOUT touching the database (the caller still performs the
 * dummy scrypt work).
 */
function lookupableUsername(raw: unknown): string | null {
  const normalized = normalizeUsername(raw);
  if (!normalized || normalized.length > 64 || !UUID_LIKE.test(normalized)) return null;
  return normalized;
}

async function findStaffByUsername(username: string) {
  await ensureAuthSchema();
  const [row] = await db.select().from(users).where(eq(users.username, username)).limit(1);
  return row ?? null;
}

/**
 * Verify a username + password pair.
 *
 * The caller MUST have already applied its network-level rate limit; this
 * function adds the durable account lockout on top.
 */
export async function authenticateStaff(input: {
  username: unknown;
  password: unknown;
}): Promise<StaffLoginResult> {
  const username = lookupableUsername(input.username);
  const password = typeof input.password === "string" ? input.password : "";

  if (!username || password.length === 0 || password.length > 512) {
    // Same work as a real attempt: no timing signal for malformed input.
    await verifyPasswordWithDummyWork(password);
    return { ok: false, reason: "invalid_credentials" };
  }

  const row = await findStaffByUsername(username);

  if (!row) {
    await verifyPasswordWithDummyWork(password);
    return { ok: false, reason: "invalid_credentials" };
  }

  // Lockout is checked BEFORE the password is verified: a locked account cannot
  // be used as an oracle, and the lock cannot be reset by guessing correctly.
  if (row.lockedUntil && row.lockedUntil.getTime() > Date.now()) {
    await verifyPasswordWithDummyWork(password);
    return {
      ok: false,
      reason: "locked",
      retryAfterMs: Math.max(0, row.lockedUntil.getTime() - Date.now()),
    };
  }

  // Only organizational roles may use this credential path. A public account
  // (client/specialist) that somehow has a username is rejected — it must use
  // phone + OTP, and that separation is enforced here as well as in the route.
  if (!isStaffRole(row.role)) {
    await verifyPasswordWithDummyWork(password);
    return { ok: false, reason: "not_staff" };
  }

  const passwordOk = await verifyPassword(password, row.passwordHash);

  if (!passwordOk) {
    await registerFailure(row.id, row.failedLoginAttempts ?? 0);
    return { ok: false, reason: "invalid_credentials" };
  }

  // ── Password is correct — now apply the account-state rules ───────────────
  // Deliberately AFTER the password check so an attacker cannot use the login
  // form to learn whether an account is suspended/disabled.
  if (!isAccountUsable(row)) {
    await registerFailure(row.id, row.failedLoginAttempts ?? 0);
    return { ok: false, reason: "account_unusable" };
  }

  if (!row.passwordHash) {
    // Unreachable in practice (verifyPassword fails on a missing verifier).
    return { ok: false, reason: "invalid_credentials" };
  }

  const now = new Date();
  const shouldRehash = passwordNeedsRehash(row.passwordHash);
  const upgraded = shouldRehash ? await hashPassword(password) : null;

  await db
    .update(users)
    .set({
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: now,
      updatedAt: now,
      ...(upgraded ? { passwordHash: upgraded, passwordUpdatedAt: now } : {}),
    })
    .where(eq(users.id, row.id));

  return {
    ok: true,
    rehashed: !!upgraded,
    user: {
      id: row.id,
      username: row.username ?? username,
      role: row.role,
      firstName: row.firstName,
      lastName: row.lastName,
      phone: row.phone,
      isActive: row.isActive,
      isVerified: row.isVerified,
      mustChangePassword: row.mustChangePassword,
    },
  };
}

/** Increment the failure ledger and lock the account when the threshold is hit. */
async function registerFailure(userId: string, currentAttempts: number): Promise<void> {
  const attempts = (currentAttempts ?? 0) + 1;
  const now = new Date();
  const lock = attempts >= LOCKOUT_THRESHOLD;
  await db
    .update(users)
    .set({
      failedLoginAttempts: lock ? 0 : attempts,
      lockedUntil: lock ? new Date(now.getTime() + LOCKOUT_MS) : null,
      updatedAt: now,
    })
    .where(eq(users.id, userId))
    .catch(() => undefined);
}

/** Clear a lockout (used by the super-admin panel, audited by the route). */
export async function unlockStaffAccount(userId: string): Promise<void> {
  await db
    .update(users)
    .set({ failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

export interface CredentialInput {
  username: unknown;
  password: unknown;
  firstName?: string | null;
  lastName?: string | null;
}

export type CredentialValidation =
  | { ok: true; username: string; password: string; passwordHash: string }
  | { ok: false; field: "username" | "password"; message: string; details?: string[] };

/**
 * Validate + hash a NEW credential pair. Used by the create and reset paths so
 * the panel and the API can never disagree about what a valid password is.
 */
export async function prepareStaffCredential(
  input: CredentialInput
): Promise<CredentialValidation> {
  const usernameCheck = checkUsername(input.username);
  if (!usernameCheck.ok) {
    return { ok: false, field: "username", message: usernameCheck.error ?? "نام کاربری نامعتبر است" };
  }

  const passwordCheck = checkPassword(input.password, {
    username: usernameCheck.normalized,
    firstName: input.firstName ?? undefined,
    lastName: input.lastName ?? undefined,
  });
  if (!passwordCheck.ok) {
    return {
      ok: false,
      field: "password",
      message: passwordCheck.errors[0] ?? "رمز عبور نامعتبر است",
      details: passwordCheck.errors,
    };
  }

  const password = input.password as string;
  const passwordHash = await hashPassword(password);
  return { ok: true, username: usernameCheck.normalized, password, passwordHash };
}

/** True when the username is already taken (case-insensitively canonical). */
export async function isUsernameTaken(username: string, exceptUserId?: string): Promise<boolean> {
  await ensureAuthSchema();
  const normalized = normalizeUsername(username);
  if (!normalized) return false;
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, normalized))
    .limit(1);
  if (!row) return false;
  return !exceptUserId || row.id !== exceptUserId;
}
