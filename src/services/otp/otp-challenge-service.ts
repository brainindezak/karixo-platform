// ─── OTP CHALLENGE SERVICE ─────────────────────────────────────────────────
// Database-backed OTP challenges. The digest is HMAC-SHA256; plaintext is
// never persisted. Consume is atomic (UPDATE … WHERE consumed_at IS NULL)
// so two concurrent verifications cannot both succeed.

import { and, desc, eq, gt, inArray, isNull, lt } from "drizzle-orm";
import { db } from "@/db";
import type { MaintenanceConnection } from "@/db/maintenance-connection";
import { otpChallenges } from "@/db/otp-schema";
import { hmacEquals, hmacOtpCode } from "./otp-crypto";

const OTP_TTL_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000;

export async function createOtpChallenge(input: {
  phone: string;
  code: string;
  purpose?: string;
}): Promise<{ id: string; expiresAt: Date }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
  const purpose = input.purpose ?? "login";
  const codeHash = hmacOtpCode(input.phone, purpose, input.code);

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
      codeHash,
      purpose,
      expiresAt,
      attempts: 0,
      maxAttempts: MAX_ATTEMPTS,
    })
    .returning({ id: otpChallenges.id, expiresAt: otpChallenges.expiresAt });

  return { id: challenge.id, expiresAt: challenge.expiresAt };
}

export async function invalidateActiveOtpChallenges(input: {
  phone: string;
  purpose?: string;
}): Promise<void> {
  const purpose = input.purpose ?? "login";
  await db
    .update(otpChallenges)
    .set({ consumedAt: new Date() })
    .where(
      and(
        eq(otpChallenges.phone, input.phone),
        eq(otpChallenges.purpose, purpose),
        isNull(otpChallenges.consumedAt)
      )
    );
}

export interface OtpVerifyResult {
  valid: boolean;
  challengeId?: string;
  reason?: "expired" | "consumed" | "invalid" | "locked" | "max_attempts";
  retryAfterMs?: number;
}

/**
 * Verifies an OTP against the latest active challenge.
 *
 * Concurrency: the selected row is locked FOR UPDATE. The consume UPDATE is
 * constrained to `consumed_at IS NULL`, so a lost race returns `consumed`
 * and only one caller ever observes `valid: true`.
 */
export async function verifyOtpChallenge(input: {
  phone: string;
  code: string;
  purpose?: string;
}): Promise<OtpVerifyResult> {
  const purpose = input.purpose ?? "login";
  const providedHash = hmacOtpCode(input.phone, purpose, String(input.code).trim());

  return db.transaction(async (tx) => {
    const now = new Date();

    const [challenge] = await tx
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
      .orderBy(desc(otpChallenges.createdAt))
      .limit(1)
      .for("update");

    if (!challenge) {
      return { valid: false, reason: "expired" };
    }

    if (challenge.lockedUntil && challenge.lockedUntil.getTime() > now.getTime()) {
      return {
        valid: false,
        reason: "locked",
        retryAfterMs: challenge.lockedUntil.getTime() - now.getTime(),
      };
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      return { valid: false, reason: "max_attempts" };
    }

    const matches = hmacEquals(challenge.codeHash, providedHash);
    const newAttempts = challenge.attempts + 1;

    if (!matches) {
      const lockoutMs = calculateBackoff(newAttempts);
      const lockedUntil = lockoutMs > 0 ? new Date(now.getTime() + lockoutMs) : null;

      await tx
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

    const [consumed] = await tx
      .update(otpChallenges)
      .set({
        attempts: newAttempts,
        consumedAt: now,
      })
      .where(and(eq(otpChallenges.id, challenge.id), isNull(otpChallenges.consumedAt)))
      .returning({ id: otpChallenges.id });

    if (!consumed) {
      return { valid: false, reason: "consumed" };
    }

    return { valid: true, challengeId: consumed.id };
  });
}

function calculateBackoff(attemptNumber: number): number {
  if (attemptNumber <= 2) return 0;
  const exponent = Math.min(attemptNumber - 2, 4);
  return BASE_LOCKOUT_MS * Math.pow(2, exponent - 1);
}

export async function cleanupExpiredOtpChallenges(limit?: number, conn: MaintenanceConnection = db): Promise<number> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  if (limit && limit > 0) {
    // Bounded, resumable pass (P2): delete at most `limit` expired challenges
    // per tick so the scheduled job stays inside the 30 s window.
    const rows = await conn.select({ id: otpChallenges.id }).from(otpChallenges).where(lt(otpChallenges.createdAt, cutoff)).limit(limit);
    if (rows.length === 0) return 0;
    const result = await conn.delete(otpChallenges).where(
      inArray(otpChallenges.id, rows.map((r) => r.id))
    );
    return result.rowCount ?? 0;
  }
  const result = await conn.delete(otpChallenges).where(lt(otpChallenges.createdAt, cutoff));
  return result.rowCount ?? 0;
}
