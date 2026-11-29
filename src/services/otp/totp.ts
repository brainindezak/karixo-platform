import type { PoolClient } from "pg";
// ─── KARIXO STAFF TOTP (P10) ───────────────────────────────────────────────
// Optional second factor for staff roles (moderator / support_agent /
// financial_manager / admin / super_admin), implemented with otplib
// (RFC 6238, HMAC-SHA1, base32) and enforced fail-closed at login:
//   - an ENROLLED staff member must present a valid TOTP code — an OTP-only
//     login attempt never succeeds for them (no downgrade path);
//   - `STAFF_TOTP_REQUIRED` (default OFF) additionally REQUIRES enrollment
//     before staff can log in at all — flipped only after a rollout period;
//   - the TOTP secret is encrypted at rest with AES-256-GCM under a key
//     derived from the existing OTP HMAC secret (never stored plaintext);
//   - enrollment is pending (enabled_at NULL) until first successful verify.

import { generateSecret as otplibGenerateSecret, generateURI, verify } from "otplib";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { currentRlsUserIdentity } from "@/db/rls-identity";
import { totpSecrets } from "@/db/otp-schema";
import { resolveOtpHmacSecret } from "./otp-crypto";

export const STAFF_TOTP_ROLES = [
  "moderator",
  "support_agent",
  "financial_manager",
  "admin",
  "super_admin",
] as const;

/** Default OFF — enrollment available first, enforcement flipped later.
 *  Read dynamically so the flag can be flipped per-deploy without restart and
 *  so the behavior is testable. */
export function isStaffTotpRequired(): boolean {
  return ["true", "1", "yes"].includes(
    String(process.env.STAFF_TOTP_REQUIRED ?? "").toLowerCase()
  );
}

/** Informational snapshot of the flag at module load (used by docs/UI). */
export const STAFF_TOTP_REQUIRED: boolean = isStaffTotpRequired();

const TOTP_ISSUER = "Karixo";
const TOTP_PERIOD_SECONDS = 30;
const TOTP_WINDOW = 1; // allow ±1 step (30 s) to avoid clock-skew lockouts

// ── Secret encryption (AES-256-GCM, key derived from the OTP HMAC secret) ──

function totpEncryptionKey(): Buffer {
  // Same stable derivation family as otp-crypto but a distinct context so a
  // key change never affects OTP digests (and vice versa).
  return createHmac("sha256", resolveOtpHmacSecret())
    .update("karixo:totp:encrypt:v1", "utf8")
    .digest();
}

function encryptSecret(plaintext: string): string {
  const key = totpEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(":");
}

function decryptSecret(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split(":");
  if (!ivB64 || !tagB64 || !dataB64) throw new Error("invalid totp payload");
  const decipher = createDecipheriv("aes-256-gcm", totpEncryptionKey(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
}

// ── Public API ─────────────────────────────────────────────────────────────

async function loadTotpState(userId: string): Promise<{ secretEncrypted: string; enabledAt: Date | null } | null> {
  const identity = currentRlsUserIdentity();
  if (process.env.DATABASE_RLS_CONTEXT_ENABLED === "true") {
    if (identity && identity.subject !== userId) return null;
    if (identity?.subject === userId) {
      const [row] = await db.select({ secretEncrypted: totpSecrets.secretEncrypted, enabledAt: totpSecrets.enabledAt })
        .from(totpSecrets).where(eq(totpSecrets.userId, userId)).limit(1);
      return row ?? null;
    }
    // Password login verifies TOTP before a session exists. It gets only the
    // encrypted secret and enrollment timestamp from the narrowly-scoped auth
    // function; no direct table read or write occurs without user identity.
    const result = await db.execute(sql`SELECT secret_encrypted,enabled_at
      FROM public.karixo_auth_totp_snapshot(${userId})`);
    const rows = (result as unknown as { rows: Array<{ secret_encrypted: string; enabled_at: Date | null }> }).rows;
    const row = rows[0];
    return row ? { secretEncrypted: row.secret_encrypted, enabledAt: row.enabled_at } : null;
  }
  const [row] = await db.select({ secretEncrypted: totpSecrets.secretEncrypted, enabledAt: totpSecrets.enabledAt })
    .from(totpSecrets).where(eq(totpSecrets.userId, userId)).limit(1);
  return row ?? null;
}

export function isStaffRole(role: string): boolean {
  return (STAFF_TOTP_ROLES as readonly string[]).includes(role);
}

/**
 * Begins enrollment: creates (or replaces) the pending secret row and returns
 * the plaintext secret + otpauth URL — shown ONCE. The row stays pending
 * (enabled_at NULL) until a valid code is verified.
 */
export async function enrollTotp(userId: string, label: string): Promise<{ secret: string; otpauthUrl: string }> {
  const secret = otplibGenerateSecret();
  const otpauthUrl = generateURI({ label, issuer: TOTP_ISSUER, secret });
  await db
    .insert(totpSecrets)
    .values({ userId, secretEncrypted: encryptSecret(secret) })
    .onConflictDoUpdate({
      target: totpSecrets.userId,
      set: { secretEncrypted: encryptSecret(secret), enabledAt: null, lastVerifiedAt: null },
    });
  return { secret, otpauthUrl };
}

/**
 * Verifies a TOTP code for the user. If the row is pending, a valid code
 * ACTIVATES enrollment (sets enabled_at). Returns true on success.
 */
export async function verifyTotpCode(userId: string, token: string): Promise<boolean> {
  const normalized = String(token ?? "").trim();
  if (!normalized) return false;

  const row = await loadTotpState(userId);
  if (!row) return false;

  let secret: string;
  try {
    secret = decryptSecret(row.secretEncrypted);
  } catch {
    return false; // corrupt row → fail closed
  }

  let valid: boolean;
  try {
    const result = await verify({
      token: normalized,
      secret,
      epochTolerance: TOTP_WINDOW * TOTP_PERIOD_SECONDS,
    });
    valid = result.valid === true;
  } catch {
    return false; // malformed token / secret → fail closed
  }
  if (!valid) return false;

  // An unauthenticated password login must not gain a write path to a pending
  // secret. A successful proof can activate/update the secret only in the
  // verified user's own RLS scope; pre-session login is verification-only.
  if (process.env.DATABASE_RLS_CONTEXT_ENABLED !== "true" || currentRlsUserIdentity()?.subject === userId) {
    await db.update(totpSecrets).set({ enabledAt: row.enabledAt ?? new Date(), lastVerifiedAt: new Date() })
      .where(eq(totpSecrets.userId, userId));
  }
  return true;
}

/** Whether the user has an ACTIVE (verified) TOTP enrollment. */
export async function isTotpEnrolled(userId: string): Promise<boolean> {
  const row = await loadTotpState(userId);
  return !!row?.enabledAt;
}

/**
 * Login gate (called from /api/auth/otp/verify AFTER the OTP itself is
 * verified and the user is resolved). Fail-closed:
 *   - enrolled staff MUST present a valid TOTP code → otherwise deny;
 *   - STAFF_TOTP_REQUIRED=true additionally denies un-enrolled staff.
 * Returns true when login may proceed.
 */
export async function requireStaffTotp(
  user: { id: string; role: string },
  token?: string
): Promise<{ allowed: boolean; reason?: "totp_required" | "totp_invalid" | "totp_enrollment_required" }> {
  if (!isStaffRole(user.role)) return { allowed: true };

  const enrolled = await isTotpEnrolled(user.id);
  if (!enrolled) {
    return isStaffTotpRequired()
      ? { allowed: false, reason: "totp_enrollment_required" }
      : { allowed: true };
  }

  const ok = await verifyTotpCode(user.id, token ?? "");
  return ok ? { allowed: true } : { allowed: false, reason: "totp_invalid" };
}

/** Test-only: verify a TOTP token against a given secret. */
export async function verifyTotpWithSecret(secret: string, token: string): Promise<boolean> {
  try {
    const result = await verify({ token, secret, epochTolerance: TOTP_WINDOW * TOTP_PERIOD_SECONDS });
    return result.valid === true;
  } catch {
    return false;
  }
}

/** Test-only: decrypt a stored payload (never call from production paths). */
export function decryptTotpSecretForTest(payload: string): string {
  return decryptSecret(payload);
}

/** Consumes one authenticator time step for step-up, globally across sessions/intents. */
export async function claimTotpStepUp(c: PoolClient, userId: string, token: string) {
  if (!/^\d{6}$/.test(token)) return false;
  const {rows:[row]} = await c.query<{secret_encrypted:string;last_step_up_counter:string|null}>(`SELECT secret_encrypted,last_step_up_counter
    FROM totp_secrets WHERE user_id=$1 AND enabled_at IS NOT NULL FOR UPDATE`,[userId]);
  if (!row) return false;
  let timeStep: number;
  try {
    const result = await verify({ token, secret: decryptSecret(row.secret_encrypted), epochTolerance:TOTP_WINDOW*TOTP_PERIOD_SECONDS });
    if (!result.valid || !("timeStep" in result) || (row.last_step_up_counter!==null && result.timeStep<=Number(row.last_step_up_counter))) return false;
    timeStep=result.timeStep;
  } catch { return false; }
  await c.query("UPDATE totp_secrets SET last_step_up_counter=$2,last_verified_at=clock_timestamp() WHERE user_id=$1",[userId,timeStep]);
  return true;
}
