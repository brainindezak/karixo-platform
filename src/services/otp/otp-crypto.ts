// ─── OTP HMAC ─────────────────────────────────────────────────────────────
// OTPs are never stored in plaintext. The only persisted value is
// HMAC-SHA256(secret, "otp:v1:{phone}:{purpose}:{code}").
//
// Production is FAIL-CLOSED: if OTP_HMAC_SECRET is missing or too short the
// auth path must refuse to issue or verify a code. There is no SHA-256
// fallback of the code itself — that would be a downgrade.

import { createHmac, randomBytes, timingSafeEqual } from "crypto";

export const OTP_HMAC_MIN_BYTES = 32;

export class OtpHmacConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OtpHmacConfigError";
  }
}

let devOnlySecret: Buffer | null = null;

function getDevOnlySecret(): Buffer {
  if (!devOnlySecret) {
    devOnlySecret = randomBytes(OTP_HMAC_MIN_BYTES);
  }
  return devOnlySecret;
}

/**
 * Resolves the HMAC key. Throws OtpHmacConfigError in production when the
 * secret is absent — callers MUST treat that as 503, never as a hash fallback.
 */
export function resolveOtpHmacSecret(): Buffer {
  const configured = process.env.OTP_HMAC_SECRET?.trim() ?? "";
  if (configured.length >= OTP_HMAC_MIN_BYTES) {
    return Buffer.from(configured, "utf8");
  }
  if (process.env.NODE_ENV === "production") {
    throw new OtpHmacConfigError(
      "OTP_HMAC_SECRET is required in production (min 32 characters). Refusing to hash OTP."
    );
  }
  // Development / test: still HMAC with a process-local random key — NEVER
  // SHA-256(code). Challenges issued in this process can be verified here.
  return getDevOnlySecret();
}

export function hmacOtpCode(phone: string, purpose: string, code: string): string {
  const secret = resolveOtpHmacSecret();
  const normalizedCode = String(code).trim();
  return createHmac("sha256", secret)
    .update(`otp:v1:${phone}:${purpose}:${normalizedCode}`, "utf8")
    .digest("hex");
}

/** Constant-time hex compare. Different lengths return false without leaking. */
export function hmacEquals(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) {
    // Consume a dummy compare so the branch is not a pure length oracle.
    timingSafeEqual(left, left);
    return false;
  }
  return timingSafeEqual(left, right);
}

/** Test-only: reset the in-process dev secret (never call from production paths). */
export function resetDevOtpHmacSecretForTests(): void {
  if (process.env.NODE_ENV === "production") return;
  devOnlySecret = null;
}
