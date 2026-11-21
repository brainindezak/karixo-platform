// ─── KARIXO WEB AUTHN / PASSKEY SERVICE ─────────────────────────────────────
// Maintained-library (SimpleWebAuthn v14) wrapper. The server generates and
// verifies every challenge; the browser only performs the platform ceremony.
//
// Security properties:
//   - raw challenge is NEVER persisted — only SHA-256 hash
//   - challenge is one-time, 5-minute TTL, purpose-bound, user-bound (login)
//   - credential stores public key material only (never private key / biometric)
//   - counter is updated after every successful assertion (replay protection)
//   - revocation is a soft delete (keeps audit intact)

import { createHash, randomBytes, randomUUID } from "crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { webauthnChallenges, webauthnCredentials } from "@/db/webauthn-schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import type { WebAuthnCredential } from "@simplewebauthn/server";

export const WEB_AUTHN_CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const WEB_AUTHN_STAFF_ROLES = ["admin", "super_admin"] as const;

export interface RpConfig {
  rpID: string;
  rpName: string;
  origin: string;
}

/** Resolve the WebAuthn RP config from env with safe dev defaults. */
export function resolveRpConfig(fallbackOrigin?: string): RpConfig {
  const fallback = fallbackOrigin || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const origin = process.env.WEB_AUTHN_ORIGIN?.trim() || fallback;
  const rpID = process.env.WEB_AUTHN_RP_ID?.trim() ||
    (() => {
      try {
        return new URL(origin).hostname;
      } catch {
        return "localhost";
      }
    })();
  return {
    rpID,
    rpName: process.env.WEB_AUTHN_RP_NAME?.trim() || "KARIXO",
    origin,
  };
}

/** Allowed to manage a passkey. */
export function isWebAuthnEligibleRole(role: string): boolean {
  return (WEB_AUTHN_STAFF_ROLES as readonly string[]).includes(role);
}

/**
 * Passkey LOGIN master switch.
 *
 * Staff authentication is username + password (`POST /api/auth/staff/login`).
 * A passkey can still mint a session, but only when the deployment explicitly
 * opts in — otherwise a single-possession credential would be an alternative
 * way into the panel that bypasses the password entirely. WebAuthn keeps its
 * role as the phishing-resistant STEP-UP factor for sensitive actions
 * (`/api/auth/stepup/webauthn/*`), which is independent of this switch.
 *
 * Default: disabled.
 */
export function isPasskeyLoginEnabled(): boolean {
  return ["true", "1", "yes"].includes(
    String(process.env.STAFF_PASSKEY_LOGIN ?? "").toLowerCase()
  );
}

export function hashWebAuthnChallenge(challenge: string): string {
  return createHash("sha256").update(challenge).digest("hex");
}

/** URL-safe base64 credential ids accepted by SimpleWebAuthn / WebAuthn. */
export function isWebAuthnBase64UrlId(value: string): boolean {
  return /^[A-Za-z0-9_-]{8,512}$/.test(value);
}

/**
 * SimpleWebAuthn accepts a challenge as raw bytes. `createWebAuthnChallenge`
 * returns the base64url string we will persist; this converts that same value
 * into the byte array so the options' returned `challenge` (the one the
 * browser signs and the verifier re-reads) is exactly the stored digest.
 */
export function webAuthnChallengeBytes(challenge: string): Uint8Array<ArrayBuffer> {
  const buffer = Buffer.from(challenge, "base64url");
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength) as Uint8Array<ArrayBuffer>;
}

export interface ChallengeRecord {
  id: string;
  challengeHash: string;
  userId: string | null;
  purpose: string;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

export async function createWebAuthnChallenge(input: {
  userId?: string | null;
  purpose: "register" | "login" | "stepup";
  stepUpBinding?: string;
}): Promise<string> {
  await ensureAuthSchema();
  const challenge = randomBytes(32).toString("base64url");
  await db.insert(webauthnChallenges).values({
    id: `wc_${randomUUID()}`,
    challengeHash: hashWebAuthnChallenge(challenge),
    userId: input.userId ?? null,
    purpose: input.purpose,
    stepUpBinding: input.stepUpBinding ?? null,
    expiresAt: new Date(Date.now() + WEB_AUTHN_CHALLENGE_TTL_MS),
  });
  return challenge;
}

/**
 * Atomically claim a challenge by its raw value. Returns the row only when the
 * challenge is unexpired, unconsumed, purpose-bound and (for login/step-up)
 * bound to the expected user. Marks it consumed in the same UPDATE so a replay
 * can never succeed.
 */
export async function consumeWebAuthnChallenge(input: {
  challenge: string;
  purpose: "register" | "login" | "stepup";
  stepUpBinding?: string;
  userId?: string | null;
}): Promise<ChallengeRecord | null> {
  await ensureAuthSchema();
  const challengeHash = hashWebAuthnChallenge(input.challenge);

  const [row] = await db
    .select()
    .from(webauthnChallenges)
    .where(
      and(
        eq(webauthnChallenges.challengeHash, challengeHash),
        eq(webauthnChallenges.purpose, input.purpose),
        isNull(webauthnChallenges.consumedAt),
        gt(webauthnChallenges.expiresAt, new Date())
      )
    )
    .limit(1);

  if (!row) return null;
  if (input.userId && row.userId !== input.userId) return null;
  if (input.purpose === "stepup" && (!input.stepUpBinding || row.stepUpBinding !== input.stepUpBinding)) return null;

  // Atomic single-use claim. If another request claimed it first, fail.
  const claimed = await db
    .update(webauthnChallenges)
    .set({ consumedAt: new Date() })
    .where(
      and(
        eq(webauthnChallenges.id, row.id),
        gt(webauthnChallenges.expiresAt, new Date()),
        isNull(webauthnChallenges.consumedAt)
      )
    )
    .returning();

  if (claimed.length !== 1) return null;
  return row as unknown as ChallengeRecord;
}

export interface StoredWebAuthnCredential {
  id: string;
  userId: string;
  publicKey: string;
  counter: number;
  transports: string[];
  deviceType: string;
  backedUp: boolean;
  name: string | null;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export async function listWebAuthnCredentials(
  userId: string,
  includeRevoked = false
): Promise<StoredWebAuthnCredential[]> {
  await ensureAuthSchema();
  const rows = includeRevoked
    ? await db
        .select()
        .from(webauthnCredentials)
        .where(eq(webauthnCredentials.userId, userId))
        .orderBy(webauthnCredentials.createdAt)
    : await db
        .select()
        .from(webauthnCredentials)
        .where(
          and(
            eq(webauthnCredentials.userId, userId),
            isNull(webauthnCredentials.revokedAt)
          )
        )
        .orderBy(webauthnCredentials.createdAt);
  return rows as unknown as StoredWebAuthnCredential[];
}

export async function findWebAuthnCredential(
  credentialId: string
): Promise<StoredWebAuthnCredential | null> {
  await ensureAuthSchema();
  const [row] = await db
    .select()
    .from(webauthnCredentials)
    .where(and(eq(webauthnCredentials.id, credentialId), isNull(webauthnCredentials.revokedAt)))
    .limit(1);
  return (row as unknown as StoredWebAuthnCredential) ?? null;
}

export async function saveWebAuthnCredential(input: {
  credential: WebAuthnCredential;
  userId: string;
  deviceType: string;
  backedUp: boolean;
  name?: string;
}): Promise<void> {
  await ensureAuthSchema();
  await db.insert(webauthnCredentials).values({
    id: input.credential.id,
    userId: input.userId,
    publicKey: Buffer.from(input.credential.publicKey).toString("base64url"),
    counter: input.credential.counter,
    transports: input.credential.transports ?? [],
    deviceType: input.deviceType,
    backedUp: input.backedUp,
    name: input.name?.trim().slice(0, 100) || null,
  }).onConflictDoNothing();
}

export async function updateWebAuthnCredentialCounter(
  credentialId: string,
  counter: number
): Promise<void> {
  await ensureAuthSchema();
  await db
    .update(webauthnCredentials)
    .set({ counter, lastUsedAt: new Date(), updatedAt: new Date() })
    .where(eq(webauthnCredentials.id, credentialId));
}

export async function revokeWebAuthnCredential(
  userId: string,
  credentialId: string
): Promise<boolean> {
  await ensureAuthSchema();
  const result = await db
    .update(webauthnCredentials)
    .set({ revokedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(webauthnCredentials.id, credentialId), eq(webauthnCredentials.userId, userId), isNull(webauthnCredentials.revokedAt)))
    .returning({ id: webauthnCredentials.id });
  return result.length === 1;
}

export function toSimpleWebAuthnCredential(
  row: StoredWebAuthnCredential
): WebAuthnCredential {
  return {
    id: row.id,
    publicKey: Uint8Array.from(Buffer.from(row.publicKey, "base64url")),
    counter: row.counter,
    transports: row.transports,
  };
}

/**
 * Counter-regression policy. A lower counter after an assertion can indicate a
 * cloned/replayed authenticator, so it is rejected by default. Backed-up
 * multi-device passkeys (iCloud/Google sync) are allowed to reset the counter
 * exactly as designed by the platform (this is the WebAuthn-recommended
 * exception for backup-eligible credentials).
 */
export function shouldAcceptWebAuthnCounter(
  newCounter: number,
  currentCounter: number,
  rowDeviceType: string,
  assertionDeviceType: string,
  assertionBackedUp: boolean
): boolean {
  if (newCounter === 0) return true;
  if (newCounter > currentCounter) return true;
  if (
    rowDeviceType === "multiDevice" &&
    assertionDeviceType === "multiDevice" &&
    assertionBackedUp
  ) {
    return true;
  }
  return false;
}
