// ─── OTP CHALLENGE SERVICE ─────────────────────────────────────────────────
// Database-backed OTP challenge management with exponential backoff.
// Replaces direct OTP storage in the users table.
//
// Security properties (hardened):
//   - The OTP is NEVER stored in plaintext. Only an HMAC-SHA256 digest keyed
//     with OTP_HMAC_SECRET (falls back to SHA-256 when unset — set the secret
//     in production so a database leak alone cannot be brute-forced offline).
//   - Attempt accounting is ATOMIC: a conditional UPDATE claims an attempt
//     slot, so two concurrent wrong guesses can never both read the same
//     counter value (no lost updates on `attempts`).
//   - Consumption is ATOMIC and one-time: the winning verification is the
//     single row-level UPDATE that flips `consumed_at` from NULL. Concurrent
//     verifications of the same code cannot both succeed (replay-safe).
//   - Expiration and max attempts are enforced in the SQL predicates, not
//     just in JS, so they hold under concurrency.

import { createHash, createHmac, timingSafeEqual } from "crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { otpChallenges } from "@/db/otp-schema";

const OTP_TTL_MS = 2 * 60 * 1000; // 2 minutes
const MAX_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000; // 30 seconds

/**
 * Digest used at rest. HMAC-SHA256 with a server-side secret when available;
 * plain SHA-256 otherwise. The digest binds phone+purpose so a code issued
 * for one phone can never validate for another.
 */
export function hashOtpCode(phone: string, purpose: string, code: string): string {
  const material = `${phone}:${purpose}:${code}`;
  const secret = process.env.OTP_HMAC_SECRET || process.env.SESSION_SECRET || "";
  if (secret) {
    return createHmac("sha256", secret).update(material).digest("hex");
  }
  return createHash("sha256").update(material).digest("hex");
}

function digestsEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Creates a new OTP challenge for the given phone number.
 * Invalidates any previous active challenges for the same phone+purpose.
 * Only the HMAC digest of the code is persisted — never the code itself.
 */
export async function createOtpChallenge(input: {
  phone: string;
  code: string;
  purpose?: string;
}): Promise<{ id: string; expiresAt: Date }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
  const purpose = input.purpose ?? "login";

  // Invalidate previous active challenges for this phone+purpose
  await db
    .update(otpChallenges)
    .set({ consumedAt: now })
    .where(
      and(
        eq(otpChallenges.phone, input.phone),
        eq(otpChallenges.purpose, purpose),
        gt(otpChallenges.expiresAt, now),
        isNull(otpChallenges.consumedAt)
      )
    );

  const [challenge] = await db
    .insert(otpChallenges)
    .values({
      phone: input.phone,
      code: hashOtpCode(input.phone, purpose, String(input.code).trim()),
      purpose,
      expiresAt,
      attempts: 0,
      maxAttempts: MAX_ATTEMPTS,
    })
    .returning({ id: otpChallenges.id, expiresAt: otpChallenges.expiresAt });

  return { id: challenge.id, expiresAt: challenge.expiresAt };
}

/**
 * Marks the active challenge for phone+purpose as consumed (e.g. when the
 * SMS could not be delivered, so the code must never become verifiable).
 */
export async function invalidateOtpChallenges(phone: string, purpose?: string): Promise<void> {
  const now = new Date();
  await db
    .update(otpChallenges)
    .set({ consumedAt: now })
    .where(
      and(
        eq(otpChallenges.phone, phone),
        purpose ? eq(otpChallenges.purpose, purpose) : undefined,
        isNull(otpChallenges.consumedAt)
      )
    );
}

export interface OtpVerifyResult {
  valid: boolean;
  reason?: "expired" | "consumed" | "invalid" | "locked" | "max_attempts";
  retryAfterMs?: number;
}

/**
 * Verifies an OTP code against the active challenge for the given phone.
 *
 * Concurrency-safe by construction:
 *   1. A conditional UPDATE (`attempts = attempts + 1 WHERE … attempts <
 *      max_attempts AND consumed_at IS NULL AND not locked`) atomically
 *      claims an attempt slot. If no row is claimed, the challenge is
 *      already consumed, locked, or out of attempts.
 *   2. On a correct code, consumption is a second conditional UPDATE that
 *      only succeeds while `consumed_at IS NULL` — exactly one concurrent
 *      caller can win it. Everyone else gets `reason: "consumed"`.
 */
export async function verifyOtpChallenge(input: {
  phone: string;
  code: string;
  purpose?: string;
}): Promise<OtpVerifyResult> {
  const now = new Date();
  const purpose = input.purpose ?? "login";

  // Find the most recent active (non-expired, non-consumed) challenge
  const [challenge] = await db
    .select()
    .from(otpChallenges)
    .where(
      and(
        eq(otpChallenges.phone, input.phone),
        eq(otpChallenges.purpose, purpose),
        gt(otpChallenges.expiresAt, now),
        isNull(otpChallenges.consumedAt)
      )
    )
    .orderBy(sql`${otpChallenges.createdAt} DESC`)
    .limit(1);

  if (!challenge) {
    return { valid: false, reason: "expired" };
  }

  // Check if locked out (exponential backoff)
  if (challenge.lockedUntil && challenge.lockedUntil.getTime() > now.getTime()) {
    return {
      valid: false,
      reason: "locked",
      retryAfterMs: challenge.lockedUntil.getTime() - now.getTime(),
    };
  }

  // Atomically claim an attempt slot. The predicates re-check consumption,
  // attempt budget and lockout INSIDE the UPDATE so concurrent callers
  // cannot exceed the limits between our read above and this write.
  const [claimed] = await db
    .update(otpChallenges)
    .set({ attempts: sql`${otpChallenges.attempts} + 1` })
    .where(
      and(
        eq(otpChallenges.id, challenge.id),
        isNull(otpChallenges.consumedAt),
        lt(otpChallenges.attempts, challenge.maxAttempts),
        sql`(${otpChallenges.lockedUntil} IS NULL OR ${otpChallenges.lockedUntil} <= now())`
      )
    )
    .returning({ attempts: otpChallenges.attempts });

  if (!claimed) {
    // Someone else consumed it, locked it, or exhausted the attempts first.
    const [current] = await db
      .select({
        consumedAt: otpChallenges.consumedAt,
        lockedUntil: otpChallenges.lockedUntil,
      })
      .from(otpChallenges)
      .where(eq(otpChallenges.id, challenge.id))
      .limit(1);
    if (current?.consumedAt) return { valid: false, reason: "consumed" };
    if (current?.lockedUntil && current.lockedUntil.getTime() > Date.now()) {
      return {
        valid: false,
        reason: "locked",
        retryAfterMs: current.lockedUntil.getTime() - Date.now(),
      };
    }
    return { valid: false, reason: "max_attempts" };
  }

  const submittedDigest = hashOtpCode(input.phone, purpose, String(input.code).trim());

  if (!digestsEqual(challenge.code, submittedDigest)) {
    // Wrong code — apply exponential backoff based on the attempt we claimed.
    const newAttempts = claimed.attempts;
    const lockoutMs = calculateBackoff(newAttempts);
    if (lockoutMs > 0) {
      await db
        .update(otpChallenges)
        .set({ lockedUntil: new Date(Date.now() + lockoutMs) })
        .where(eq(otpChallenges.id, challenge.id));
    }

    if (newAttempts >= challenge.maxAttempts) {
      return { valid: false, reason: "max_attempts" };
    }

    return {
      valid: false,
      reason: "invalid",
      retryAfterMs: lockoutMs > 0 ? lockoutMs : undefined,
    };
  }

  // Correct code — consume it atomically (one-time use). Only ONE concurrent
  // verification can flip consumed_at from NULL; all others fail here.
  const [consumed] = await db
    .update(otpChallenges)
    .set({ consumedAt: new Date() })
    .where(and(eq(otpChallenges.id, challenge.id), isNull(otpChallenges.consumedAt)))
    .returning({ id: otpChallenges.id });

  if (!consumed) {
    return { valid: false, reason: "consumed" };
  }

  return { valid: true };
}

/**
 * Exponential backoff: 30s → 60s → 120s → 240s
 * Only kicks in after the 2nd failed attempt.
 */
function calculateBackoff(attemptNumber: number): number {
  if (attemptNumber <= 2) return 0; // First 2 attempts: no lockout
  const exponent = Math.min(attemptNumber - 2, 4); // Cap at 2^4 = 16x
  return BASE_LOCKOUT_MS * Math.pow(2, exponent - 1);
}

/**
 * Cleanup expired and consumed OTP challenges.
 * Call periodically (e.g., via cron or on-demand).
 */
export async function cleanupExpiredOtpChallenges(): Promise<number> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000); // 24 hours old
  const result = await db
    .delete(otpChallenges)
    .where(lt(otpChallenges.createdAt, cutoff));
  return result.rowCount ?? 0;
}
