import { createHash, createHmac } from "node:crypto";
import { pilotFingerprintKey, pilotUser } from "./pilot-config";

export function identityFingerprint(key: Buffer, purpose: "claim" | "national" | "phone", value: string): string {
  return createHmac("sha256", key).update(`karixo.identity.v1:${purpose}\0`).update(value).digest("hex");
}

/** Called only after the OTP challenge was consumed and a real session minted. */
export async function recordPilotOtpProof(input: { userId: string; role: string; phone: string; token: string }) {
  const key = pilotFingerprintKey(process.env);
  if (!key || !pilotUser(process.env, input.userId, input.role)) return;
  // No legacy settings write, refresh, cookie timestamp, staff session, or OTP-send
  // response can mint this proof. Concurrent phone mutation invalidates it.
  try {
    const { pool } = await import("@/db");
    const hash = createHash("sha256").update(input.token).digest("hex");
    await pool.query(`WITH owner AS MATERIALIZED (SELECT id FROM users WHERE id=$1 AND phone=$2 AND is_active
        AND is_verified AND role IN ('client','specialist') AND deleted_at IS NULL AND suspended_at IS NULL FOR UPDATE)
      INSERT INTO identity_otp_session_proofs(session_id,phone_fingerprint)
      SELECT s.id,$4 FROM sessions s INNER JOIN owner u ON s.user_id=u.id
      WHERE s.token_hash=$3 AND s.revoked_at IS NULL AND s.expires_at>now() ON CONFLICT(session_id) DO NOTHING`,
    [input.userId, input.phone, hash, identityFingerprint(key, "phone", input.phone)]);
  } catch {
    // An unavailable pilot must not break the existing login flow or log SQL/PII.
  }
}
