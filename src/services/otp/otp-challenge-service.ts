// ─── OTP CHALLENGE SERVICE ─────────────────────────────────────────────────
// Database-backed OTP challenge management with exponential backoff.
// Replaces direct OTP storage in the users table.

import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { otpChallenges } from "@/db/otp-schema";

const OTP_TTL_MS = 2 * 60 * 1000; // 2 minutes
const MAX_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000; // 30 seconds

/**
 * Creates a new OTP challenge for the given phone number.
 * Invalidates any previous active challenges for the same phone+purpose.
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
        sql`${otpChallenges.consumedAt} IS NULL`
      )
    );

  const [challenge] = await db
    .insert(otpChallenges)
    .values({
      phone: input.phone,
      code: input.code,
      purpose,
      expiresAt,
      attempts: 0,
      maxAttempts: MAX_ATTEMPTS,
    })
    .returning({ id: otpChallenges.id, expiresAt: otpChallenges.expiresAt });

  return { id: challenge.id, expiresAt: challenge.expiresAt };
}

export interface OtpVerifyResult {
  valid: boolean;
  reason?: "expired" | "consumed" | "invalid" | "locked" | "max_attempts";
  retryAfterMs?: number;
}

/**
 * Verifies an OTP code against the active challenge for the given phone.
 * Implements:
 *   - Exponential backoff on failed attempts
 *   - Max attempt enforcement
 *   - One-time consumption
 *   - Expiration check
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
        sql`${otpChallenges.consumedAt} IS NULL`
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

  // Check max attempts
  if (challenge.attempts >= challenge.maxAttempts) {
    return { valid: false, reason: "max_attempts" };
  }

  // Increment attempt count
  const newAttempts = challenge.attempts + 1;

  if (challenge.code !== String(input.code).trim()) {
    // Wrong code — apply exponential backoff
    const lockoutMs = calculateBackoff(newAttempts);
    const lockedUntil = lockoutMs > 0 ? new Date(now.getTime() + lockoutMs) : null;

    await db
      .update(otpChallenges)
      .set({
        attempts: newAttempts,
        lockedUntil,
      })
      .where(eq(otpChallenges.id, challenge.id));

    if (newAttempts >= challenge.maxAttempts) {
      return { valid: false, reason: "max_attempts" };
    }

    return {
      valid: false,
      reason: "invalid",
      retryAfterMs: lockoutMs > 0 ? lockoutMs : undefined,
    };
  }

  // Correct code — consume it (one-time use)
  await db
    .update(otpChallenges)
    .set({
      attempts: newAttempts,
      consumedAt: now,
    })
    .where(eq(otpChallenges.id, challenge.id));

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
