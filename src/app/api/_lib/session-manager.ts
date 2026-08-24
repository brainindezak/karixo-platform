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
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import type { NextRequest } from "next/server";

// Canonical definition lives in `./session-cookie` so that `src/proxy.ts` can
// read the cookie name without importing the database layer. Re-exported here
// so existing importers keep working unchanged.
import { SESSION_COOKIE } from "./session-cookie";
export { SESSION_COOKIE };
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface SessionUser {
  id: string;
  role: string;
}

function hashToken(token: string): string {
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
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    id: `sess_${Date.now()}_${randomBytes(4).toString("hex")}`,
    userId: input.userId,
    tokenHash: hashToken(token),
    expiresAt,
    ipAddress: input.ip ?? null,
    userAgent: input.userAgent ?? null,
  });

  return { token, expiresAt };
}

/**
 * Validates the session cookie: finds the row by token hash, checks it is
 * not revoked and not expired, refreshes last_used_at, and resolves the
 * user's DB role.
 */
export async function validateSession(
  token: string
): Promise<SessionUser | null> {
  if (!token || token.length < 32) return null;

  const tokenHash = hashToken(token);
  // One joined query resolves the session AND the user's CURRENT state
  // (never from a token): role always comes from the users table, and a
  // deactivated (suspended/deleted) account fails validation even if a
  // session row somehow survived revocation.
  const [row] = await db
    .select({
      sessionId: sessions.id,
      userId: sessions.userId,
      role: users.role,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date())
      )
    )
    .limit(1);

  if (!row) return null;
  if (row.isActive === false) return null;

  // Refresh last_used_at (best-effort, non-blocking).
  await db
    .update(sessions)
    .set({ lastUsedAt: new Date() })
    .where(eq(sessions.id, row.sessionId))
    .catch(() => undefined);

  return { id: row.userId, role: row.role };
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
  const session = await validateSession(oldToken);
  if (!session) return null;

  await revokeSession(oldToken);
  return createSession({ userId: session.id });
}

/** Removes expired sessions (cleanup strategy — call periodically). */
export async function cleanupExpiredSessions(): Promise<number> {
  const result = await db
    .delete(sessions)
    .where(lt(sessions.expiresAt, new Date()));
  return result.rowCount ?? 0;
}

/** Extracts the session token from the request cookie (or Authorization fallback). */
export function getSessionToken(req: NextRequest): string | null {
  const cookie = req.cookies.get(SESSION_COOKIE)?.value;
  if (cookie) return cookie;
  // Backward-compatible fallback: the old Authorization header is accepted
  // ONLY if it matches a real session row (validateSession hashes + looks up).
  const auth = req.headers.get("authorization");
  return auth?.replace("Bearer ", "") ?? null;
}
