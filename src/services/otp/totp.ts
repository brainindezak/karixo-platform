import type { PoolClient } from "pg";
// ─── KARIXO STAFF TOTP (P10) ───────────────────────────────────────────────
// Second factor for staff roles (moderator / support_agent /
// financial_manager / admin / super_admin), implemented with otplib
// (RFC 6238, HMAC-SHA1, base32) and enforced fail-closed at login:
//   - an ENROLLED staff member must present a valid TOTP code — no downgrade;
//   - super_admin always requires enrollment and a valid code;
//   - `STAFF_TOTP_REQUIRED` (default OFF) additionally requires enrollment
//     for every other staff role, allowing a staged rollout;
//   - the TOTP secret is encrypted at rest with AES-256-GCM under a key
//     derived from the existing OTP HMAC secret (never stored plaintext);
//   - enrollment is pending (enabled_at NULL) until first successful verify.

import { generateSecret as otplibGenerateSecret, generateURI, verify } from "otplib";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from "crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { currentRlsUserIdentity, signRlsDatabaseAction } from "@/db/rls-identity";
import { signedAuthCall } from "@/services/auth/signed-auth-db";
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

export class TotpEnrollmentExistsError extends Error {
  constructor() {
    super("TOTP enrollment already exists");
    this.name = "TotpEnrollmentExistsError";
  }
}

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

async function loadTotpState(userId: string): Promise<{ secretEncrypted: string; enabledAt: Date | null; lastStepUpCounter: number | null } | null> {
  const identity = currentRlsUserIdentity();
  if (process.env.DATABASE_RLS_CONTEXT_ENABLED === "true" && identity && identity.subject !== userId) return null;
  const result = await signedAuthCall<{ rows: Array<{ secret_encrypted: string; enabled_at: Date | null; last_step_up_counter: string | number | null }> }>(
    (xid, nonce) => `karixo.auth.totp.state.v1|${xid}|${nonce}|${userId}`,
    (xid, nonce, signature) => sql`SELECT * FROM public.karixo_auth_totp_state(${userId},${xid}::bigint,${nonce}::uuid,${signature})`,
  );
  const row = result.rows[0];
  return row ? { secretEncrypted: row.secret_encrypted, enabledAt: row.enabled_at ? new Date(row.enabled_at) : null,
    lastStepUpCounter: row.last_step_up_counter === null ? null : Number(row.last_step_up_counter) } : null;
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
  const encrypted = encryptSecret(secret);
  const otpauthUrl = generateURI({ label, issuer: TOTP_ISSUER, secret });
  const stored = await signedAuthCall<{ rows: Array<{ stored: boolean }> }>(
    (xid, nonce) => `karixo.auth.totp.store.once.v1|${xid}|${nonce}|${userId}|${encrypted}`,
    (xid, nonce, signature) => sql`SELECT public.karixo_auth_totp_store_once(${userId},${encrypted},${xid}::bigint,${nonce}::uuid,${signature}) AS stored`,
  );
  if (stored.rows[0]?.stored !== true) {
    throw new TotpEnrollmentExistsError();
  }
  return { secret, otpauthUrl };
}

/**
 * Verifies a TOTP code for the user. If the row is pending, a valid code
 * ACTIVATES enrollment (sets enabled_at). Returns true on success.
 */
export async function verifyTotpCode(userId: string, token: string): Promise<boolean> {
  const normalized = String(token ?? "").trim();
  if (!/^\d{6}$/.test(normalized)) return false;
  const row = await loadTotpState(userId);
  if (!row) return false;
  let secret: string;
  try { secret = decryptSecret(row.secretEncrypted); } catch { return false; }
  let counter: number;
  try {
    const result = await verify({ token: normalized, secret, epochTolerance: TOTP_WINDOW * TOTP_PERIOD_SECONDS });
    if (!result.valid || !("timeStep" in result) || typeof result.timeStep !== "number") return false;
    counter = result.timeStep;
  } catch { return false; }
  const activate = row.enabledAt === null;
  const claimed = await signedAuthCall<{ rows: Array<{ claimed: boolean }> }>(
    (xid, nonce) => `karixo.auth.totp.claim.v1|${xid}|${nonce}|${userId}|${counter}|${activate}`,
    (xid, nonce, signature) => sql`SELECT public.karixo_auth_totp_claim(${userId},${counter}::bigint,${activate},${xid}::bigint,${nonce}::uuid,${signature}) AS claimed`,
  );
  return claimed.rows[0]?.claimed === true;
}

/** Whether the user has an ACTIVE (verified) TOTP enrollment. */
export async function isTotpEnrolled(userId: string): Promise<boolean> {
  const row = await loadTotpState(userId);
  return !!row?.enabledAt;
}

/** Includes pending setup; callers must not replace an abandoned seed silently. */
export async function hasTotpEnrollmentState(userId: string): Promise<boolean> {
  return !!(await loadTotpState(userId));
}

/** Re-display only an unactivated seed after first-factor reauthentication. */
export async function getPendingTotpEnrollment(userId: string, label: string): Promise<{ secret: string; otpauthUrl: string } | null> {
  const row = await loadTotpState(userId);
  if (!row || row.enabledAt) return null;
  try {
    const secret = decryptSecret(row.secretEncrypted);
    return { secret, otpauthUrl: generateURI({ label: label.slice(0, 64), issuer: TOTP_ISSUER, secret }) };
  } catch {
    return null;
  }
}

/**
 * Login gate (called only after the first factor and account are resolved).
 * Enrolled staff must present a valid TOTP code. super_admin must enroll and
 * present TOTP regardless of STAFF_TOTP_REQUIRED; other un-enrolled staff are
 * additionally blocked when that rollout flag is enabled.
 */
export async function requireStaffTotp(
  user: { id: string; role: string },
  token?: string
): Promise<{ allowed: boolean; reason?: "totp_required" | "totp_invalid" | "totp_enrollment_required" }> {
  if (!isStaffRole(user.role)) return { allowed: true };

  const enrolled = await isTotpEnrolled(user.id);
  if (!enrolled) {
    // The break-glass super admin is never allowed to downgrade to password
    // only, regardless of the deployment-wide staged rollout flag.
    const required = user.role === "super_admin" || isStaffTotpRequired();
    return required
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

export type TotpStepUpClaim = "ok" | "reused" | "invalid";

/**
 * Consumes one authenticator time step for step-up, globally across
 * sessions/intents. The shared one-use counter (karixo_auth_totp_claim)
 * means a cryptographically VALID code from an already-claimed window —
 * e.g. the very code that just activated enrollment or completed login —
 * is a replay, not a typo. Reporting it distinctly lets the UI ask for a
 * fresh code instead of claiming the code itself is wrong.
 */
export async function claimTotpStepUp(c: PoolClient, userId: string, token: string): Promise<TotpStepUpClaim> {
  if (!/^\d{6}$/.test(token)) return "invalid";
  const xid = (await c.query<{ xid: string }>("SELECT txid_current()::text AS xid")).rows[0]?.xid;
  if (!xid) return "invalid";
  const nonce = randomUUID();
  const statePayload = `karixo.auth.totp.state.v1|${xid}|${nonce}|${userId}`;
  const stateSignature = signRlsDatabaseAction(statePayload);
  const { rows: [row] } = await c.query<{ secret_encrypted: string; last_step_up_counter: string | null }>(
    "SELECT * FROM public.karixo_auth_totp_state($1,$2::bigint,$3::uuid,$4)", [userId,xid,nonce,stateSignature]);
  if (!row) return "invalid";
  let timeStep: number;
  try {
    const result = await verify({ token, secret: decryptSecret(row.secret_encrypted), epochTolerance:TOTP_WINDOW*TOTP_PERIOD_SECONDS });
    if (!result.valid || !("timeStep" in result) || typeof result.timeStep !== "number") return "invalid";
    if (row.last_step_up_counter!==null && result.timeStep<=Number(row.last_step_up_counter)) return "reused";
    timeStep=result.timeStep;
  } catch { return "invalid"; }
  const claimNonce = randomUUID();
  const claimPayload = `karixo.auth.totp.claim.v1|${xid}|${claimNonce}|${userId}|${timeStep}|false`;
  const claimSignature = signRlsDatabaseAction(claimPayload);
  const claimed=await c.query<{claimed:boolean}>("SELECT public.karixo_auth_totp_claim($1,$2::bigint,false,$3::bigint,$4::uuid,$5) AS claimed",
    [userId,timeStep,xid,claimNonce,claimSignature]);
  // The counter was free when checked above; a false here means it was
  // consumed concurrently (or enrollment state changed) — same outcome.
  return claimed.rows[0]?.claimed===true ? "ok" : "reused";
}
