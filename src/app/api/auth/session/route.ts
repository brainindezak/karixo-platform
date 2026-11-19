import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { isAccountUsable } from "@/core/security/accountStatus";
import { validateSession, getSessionToken } from "../../_lib/session-manager";

// ─── KARIXO SESSION API (M14 hardening) ────────────────────────────────────
// The session user payload is built from the `users` table — the single
// source of truth. No dependency on the dev TEST_ACCOUNTS registry: profile
// edits (name, email, avatar) survive logout/login because this endpoint
// reads the persisted row.

const PRIVATE = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest) {
  const token = getSessionToken(req);
  if (!token) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "لطفا وارد شوید" },
      { status: 401, headers: PRIVATE }
    );
  }

  // The session must resolve against the sessions table (hashed lookup) —
  // a forged karixo_token_* header no longer works.
  const sessionUser = await validateSession(token);
  if (!sessionUser) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "نشست معتبر نیست" },
      { status: 401, headers: PRIVATE }
    );
  }

  // User details come from PostgreSQL — never from an in-memory registry.
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .limit(1);

  if (!user || !isAccountUsable(user)) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "کاربر در پایگاه داده یافت نشد" },
      { status: 401, headers: PRIVATE }
    );
  }

  return NextResponse.json({
    success: true,
    data: {
      user: {
        id: user.id,
        phone: user.phone,
        email: user.email ?? null,
        firstName: user.firstName ?? "",
        lastName: user.lastName ?? "",
        avatarUrl: user.avatarUrl ?? null,
        role: user.role,
        isActive: user.isActive,
        isVerified: user.isVerified,
      },
    },
  }, { headers: PRIVATE });
}
