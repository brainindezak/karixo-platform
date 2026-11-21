// ─── KARIXO SECURE SESSION MANAGER ─────────────────────────────────────────
// Production session architecture:
//   login → createSession() → HttpOnly cookie (random 32-byte token)
//   request → cookie → validateSession() → sessions table (SHA-256 hash)
//   logout → revokeSession() → clear cookie
//
// Security properties:
//   - raw tokens are never stored — only SHA-256 hashes
//   - tokens are server-generated (crypto.randomBytes), not client-constructible
//   - HttpOnly + SameSite=Lax + Secure (production) cookie flags
//   - expiry, revocation (logout/forced), rotation, last-used tracking
//   - multi-device supported (one session row per login)

import { createHash, randomBytes } from "crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { isAccountUsable } from "@/core/security/accountStatus";
import type { NextRequest } from "next/server";

// Canonical definition lives in `./session-cookie` so that `src/proxy.ts` can
// read the cookie name without importing the database layer. Re-exported here
// so existing importers keep working unchanged.
import { SESSION_COOKIE } from "./session-cookie";
export { SESSION_COOKIE };
const LAST_USED_INTERVAL_MS = 60_000;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface SessionUser {
  id: string;
  role: string;
}

/** SHA-256 digest of a session token (P10 session list uses it to tag the
 *  current device without ever exposing tokens). */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("hex");
}

/** Cookie options: HttpOnly, SameSite=Lax, Secure in production. */
export function sessionCookieOptions(): {
  httpOnly: boolean;
  sameSite: "lax";
  secure: boolean;
  path: string;
  maxAge: number;
} {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  };
}

/**
 * Creates a session for a user and returns the raw token (to be set as an
 * HttpOnly cookie). Only the hash is persisted.
 */
export async function createSession(input: {
  userId: string;
  ip?: string;
  userAgent?: string;
}): Promise<{ token: string; expiresAt: Date }> {
  const fresh = newSession(input);
  await db.insert(sessions).values(fresh.values);
  return { token: fresh.token, expiresAt: fresh.values.expiresAt };
}

function newSession(input: { userId: string; ip?: string; userAgent?: string }) {
  const token = generateSessionToken();
  return { token, values: {
    id: `sess_${Date.now()}_${randomBytes(16).toString("hex")}`,
    userId: input.userId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    ipAddress: input.ip ?? null,
    userAgent: input.userAgent ?? null,
  } };
}

/**
 * Validates the session cookie: finds the row by token hash, checks it is
 * not revoked and not expired, refreshes last_used_at, and resolves the
 * user's DB role.
 */
export async function validateSessionAccount(token: string): Promise<typeof users.$inferSelect | null> {
  if (!token || token.length < 32) return null;

  const now = new Date();
  const [user] = await db.select({
    sessionId: sessions.id,
    lastUsedAt: sessions.lastUsedAt,
    account: users,
  }).from(sessions).innerJoin(users, eq(sessions.userId, users.id)).where(and(
    eq(sessions.tokenHash, hashToken(token)),
    isNull(sessions.revokedAt),
    gt(sessions.expiresAt, now),
  )).limit(1);
  if (!user || !isAccountUsable(user.account)) return null;

  // Last-used is display metadata, not proof of auth freshness. Bound the
  // write rate even when concurrent requests hit multiple app instances.
  const cutoff = new Date(now.getTime() - LAST_USED_INTERVAL_MS);
  if (user.lastUsedAt < cutoff) await db.update(sessions).set({ lastUsedAt: now }).where(and(
    eq(sessions.id, user.sessionId), isNull(sessions.revokedAt), gt(sessions.expiresAt, now), lt(sessions.lastUsedAt, cutoff),
  )).catch(() => undefined);

  return user.account;
}

export async function validateSession(token: string): Promise<SessionUser | null> {
  const account = await validateSessionAccount(token);
  return account ? { id: account.id, role: account.role } : null;
}

/** Revokes a session (logout / forced logout). */
export async function revokeSession(token: string): Promise<void> {
  if (!token) return;
  const tokenHash = hashToken(token);
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(eq(sessions.tokenHash, tokenHash));
}

/** Revokes all sessions for a user (force logout everywhere). */
export async function revokeAllUserSessions(userId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(eq(sessions.userId, userId));
}

/** Rotates a session: revokes the old token, issues a new one. */
export async function rotateSession(
  oldToken: string
): Promise<{ token: string; expiresAt: Date } | null> {
  if (!oldToken || oldToken.length < 32) return null;
  return db.transaction(async (tx) => {
    // Only the request that consumes a still-valid source token can create a
    // successor. An insertion failure rolls back consumption of the old token.
    const now = new Date();
    const [old] = await tx.update(sessions).set({ revokedAt: now }).where(and(
      eq(sessions.tokenHash, hashToken(oldToken)), isNull(sessions.revokedAt), gt(sessions.expiresAt, now),
      sql`exists (select 1 from ${users} where ${users.id} = ${sessions.userId}
        and ${users.isActive} and ${users.suspendedAt} is null and ${users.deletedAt} is null)`,
    )).returning({ userId: sessions.userId });
    if (!old) return null;
    const fresh = newSession(old);
    await tx.insert(sessions).values(fresh.values);
    return { token: fresh.token, expiresAt: fresh.values.expiresAt };
  });
}

/** Removes expired sessions (cleanup strategy — call periodically). */
export async function cleanupExpiredSessions(): Promise<number> {
  const result = await db
    .delete(sessions)
    .where(lt(sessions.expiresAt, new Date()));
  return result.rowCount ?? 0;
}

/** Extracts the session token from the cookie ONLY. */
export function getSessionToken(req: NextRequest): string | null {
  // The legacy `Authorization: Bearer <raw-token>` channel has been removed.
  // Every authenticated route must use the HttpOnly session cookie.
  return req.cookies.get(SESSION_COOKIE)?.value ?? null;
}
