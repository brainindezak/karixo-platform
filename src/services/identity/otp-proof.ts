import { createHash, createHmac } from "node:crypto";
import type { IdentitySubject } from "@/core/identity/domain";
import { pilotFingerprintKey, pilotUser } from "./pilot-config";

export function identityFingerprint(key: Buffer, purpose: "claim" | "national" | "phone" | "scope" | "phrase" | "clip" | "iban" | "change", value: string): string {
  return createHmac("sha256", key).update(`karixo.identity.v1:${purpose}\0`).update(value).digest("hex");
}

export function identityClaimFingerprint(key: Buffer, subject: IdentitySubject): string {
  return identityFingerprint(key, "claim", JSON.stringify([subject.mobile, subject.nationalCode, subject.birthDate, subject.firstName, subject.lastName, subject.fatherName]));
}

/** Called only after the OTP challenge was consumed and a real session minted. */
export async function recordPilotOtpProof(input: { userId: string; role: string; phone: string; token: string; challengeId?: string }) {
  const key = pilotFingerprintKey(process.env);
  if (!key || !pilotUser(process.env, input.userId, input.role)) return;
  const fixture = process.env.NODE_ENV === "test" && !input.challengeId;
  if (!input.challengeId && !fixture) return;
  // No legacy settings write, refresh, cookie timestamp, staff session, or OTP-send
  // response can mint this proof. Concurrent phone mutation invalidates it.
  try {
    const { pool } = await import("@/db");
    const hash = createHash("sha256").update(input.token).digest("hex");
    await pool.query(`WITH owner AS MATERIALIZED (SELECT id FROM users WHERE id=$1 AND phone=$2 AND is_active
        AND is_verified AND role IN ('client','specialist') AND deleted_at IS NULL AND suspended_at IS NULL FOR UPDATE)
       , verified_delivery AS (
        DELETE FROM identity_otp_deliveries d USING otp_challenges c WHERE d.challenge_id=c.id AND c.id=$5::uuid
          AND c.phone=$2 AND c.purpose IN ('login','register') AND c.consumed_at>now()-interval '2 minutes' AND c.attempts>0
          AND date_trunc('milliseconds',d.accepted_at)<=c.consumed_at RETURNING d.challenge_id)
      INSERT INTO identity_otp_session_proofs(session_id,phone_fingerprint,live_delivery)
      SELECT s.id,$4,true FROM sessions s INNER JOIN owner u ON s.user_id=u.id
      WHERE s.token_hash=$3 AND s.revoked_at IS NULL AND s.expires_at>now()
        AND ($6::boolean OR EXISTS(SELECT 1 FROM verified_delivery)) ON CONFLICT(session_id) DO NOTHING`,
    [input.userId,input.phone,hash,identityFingerprint(key,"phone",input.phone),input.challengeId??null,fixture]);
  } catch {
    // An unavailable pilot must not break the existing login flow or log SQL/PII.
  }
}

/** Only call after the strict gateway acknowledges a successful SMS request. */
export async function recordAcceptedIdentitySms(pool: Pick<import("pg").Pool,"query">, challengeId: string) {
  // Lock the challenge against verification/invalidation. The verifier persists
  // JavaScript millisecond timestamps, so the compare also uses ms precision.
  const result = await pool.query(`WITH challenge AS MATERIALIZED (
    SELECT id FROM otp_challenges WHERE id=$1 AND consumed_at IS NULL AND expires_at>now() FOR UPDATE)
    INSERT INTO identity_otp_deliveries(challenge_id,accepted_at)
    SELECT id,clock_timestamp() FROM challenge ON CONFLICT DO NOTHING`,[challengeId]);
  return result.rowCount === 1;
}

export async function consumeAcceptedChangeSms(pool: Pick<import("pg").Pool,"query">, challengeId: string, phone:string, purpose:string) {
  const result = await pool.query(`DELETE FROM identity_otp_deliveries d USING otp_challenges c WHERE d.challenge_id=c.id AND c.id=$1
    AND c.phone=$2 AND c.purpose=$3 AND c.consumed_at>now()-interval '2 minutes' AND c.attempts>0 AND date_trunc('milliseconds',d.accepted_at)<=c.consumed_at`,[challengeId,phone,purpose]);
  return result.rowCount === 1;
}
