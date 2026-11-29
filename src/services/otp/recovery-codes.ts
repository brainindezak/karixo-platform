// ─── KARIXO RECOVERY CODES (P10) ───────────────────────────────────────────
// Single-use backup codes for OTP phone login — the escape hatch when SMS is
// unavailable (lost SIM / travel / provider outage). Mirrors the OTP
// architecture:
//   - plaintext codes are generated, shown ONCE, and only their HMAC-SHA256
//     digests are persisted (same key derivation as otp-crypto.ts);
//   - single-use is an ATOMIC claim (UPDATE … WHERE used_at IS NULL
//     RETURNING) so two concurrent verifications cannot both succeed;
//   - verification is rate-limited in the route (5 / 2 min, same as OTP
//     verify) and returns generic errors — no "valid code" oracle.

import { and, count, eq, isNull, lt, sql } from "drizzle-orm";
import { createHmac, randomBytes } from "crypto";
import { db } from "@/db";
import { recoveryCodes } from "@/db/otp-schema";
import { resolveOtpHmacSecret } from "./otp-crypto";

export const RECOVERY_CODE_COUNT = 8;
export const RECOVERY_CODE_LENGTH = 10;
export const RECOVERY_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I/O/0/1
export const MAX_ACTIVE_CODES_PER_USER = 10;

function hmacRecoveryCode(userId: string, code: string): string {
  const secret = resolveOtpHmacSecret();
  return createHmac("sha256", secret)
    .update(`karixo:recovery:v1:${userId}:${code}`, "utf8")
    .digest("hex");
}

function randomRecoveryCode(): string {
  const bytes = randomBytes(RECOVERY_CODE_LENGTH);
  let out = "";
  for (let i = 0; i < RECOVERY_CODE_LENGTH; i++) {
    out += RECOVERY_CODE_ALPHABET[bytes[i] % RECOVERY_CODE_ALPHABET.length];
  }
  return out;
}

/**
 * Generates a fresh set of recovery codes for a user. Existing unused codes
 * are revoked first (rotating the set is a deliberate, audited action).
 * Returns the plaintext codes — the ONLY time they are ever visible.
 */
export async function generateRecoveryCodes(userId: string): Promise<string[]> {
  // Revoke any outstanding unused codes (they are single-use; a new set
  // supersedes them).
  await db
    .update(recoveryCodes)
    .set({ revokedAt: new Date() })
    .where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt), isNull(recoveryCodes.revokedAt)));

  const codes: string[] = [];
  for (let i = 0; i < RECOVERY_CODE_COUNT; i++) {
    const code = randomRecoveryCode();
    codes.push(code);
  }

  await db.insert(recoveryCodes).values(
    codes.map((code) => ({
      userId,
      codeHash: hmacRecoveryCode(userId, code),
    }))
  );

  return codes;
}

/**
 * Atomically claims a recovery code for the user. Returns true exactly once
 * per code — a replayed code (second attempt, even concurrent) returns false.
 */
export async function claimRecoveryCode(userId: string, code: string): Promise<boolean> {
  const normalized = String(code).trim().toUpperCase();
  if (!normalized || normalized.length !== RECOVERY_CODE_LENGTH) return false;

  const hash = hmacRecoveryCode(userId, normalized);
  const result = await db.execute(sql`SELECT public.karixo_auth_claim_recovery_code(${userId},${hash}) AS claimed`);
  const rows = (result as unknown as { rows: Array<{ claimed: boolean }> }).rows;
  return rows[0]?.claimed === true;
}

/** Number of still-usable (unused, unrevoked) codes — for the UI badge. */
export async function countActiveRecoveryCodes(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(recoveryCodes)
    .where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt), isNull(recoveryCodes.revokedAt)));
  return Number(row?.n ?? 0);
}

/** Revokes all outstanding codes for a user (support/admin-assisted reset). */
export async function revokeAllRecoveryCodes(userId: string): Promise<number> {
  const result = await db
    .update(recoveryCodes)
    .set({ revokedAt: new Date() })
    .where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt), isNull(recoveryCodes.revokedAt)));
  return result.rowCount ?? 0;
}

/**
 * Bounded cleanup of expired/used/revoked rows (scheduled job).
 * Recovery codes are small; the predicate only ever matches rows that can be
 * forgotten, so this is idempotent and resumable.
 */
export async function cleanupRecoveryCodes(limit = 500): Promise<number> {
  const boundedLimit = Math.max(1, Math.min(1000, Math.trunc(limit)));
  const result = await db.execute(sql`SELECT public.karixo_cleanup_recovery_codes(${boundedLimit}) AS deleted`);
  const rows = (result as unknown as { rows: Array<{ deleted: number }> }).rows;
  return Number(rows[0]?.deleted ?? 0);
}

// Re-export for tests that want to assert hash ≠ plaintext without coupling
// to the internal helper.
export function hashRecoveryCodeForTest(userId: string, code: string): string {
  return hmacRecoveryCode(userId, code);
}
