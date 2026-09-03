import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { requireCallerUser } from "../../_lib/slice";
import { getSessionToken, hashToken } from "../../_lib/session-manager";

// ─── SESSION LIST (P10) ────────────────────────────────────────────────────
// GET /api/auth/sessions — the current user's active sessions (all devices)
// with device metadata and an isCurrent flag. Tokens are never exposed; the
// current device is matched by token hash.

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const rows = await db
    .select({
      id: sessions.id,
      createdAt: sessions.createdAt,
      lastUsedAt: sessions.lastUsedAt,
      expiresAt: sessions.expiresAt,
      revokedAt: sessions.revokedAt,
      ipAddress: sessions.ipAddress,
      userAgent: sessions.userAgent,
      tokenHash: sessions.tokenHash,
    })
    .from(sessions)
    .where(eq(sessions.userId, auth.callerUser.user.id))
    .orderBy(desc(sessions.lastUsedAt))
    .limit(50);

  const currentToken = getSessionToken(req);
  const currentHash = currentToken ? hashToken(currentToken) : null;

  return NextResponse.json({
    success: true,
    data: rows.map((s) => ({
      id: s.id,
      createdAt: s.createdAt,
      lastUsedAt: s.lastUsedAt,
      expiresAt: s.expiresAt,
      revokedAt: s.revokedAt,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      isCurrent: currentHash !== null && s.tokenHash === currentHash,
    })),
  });
}

// Also accept GET on the base path with no params (identity-safe).
export async function POST() {
  return NextResponse.json({ error: "METHOD_NOT_ALLOWED", message: "استفاده از GET" }, { status: 405 });
}
