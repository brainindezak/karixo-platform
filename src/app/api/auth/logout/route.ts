import { NextRequest, NextResponse } from "next/server";
import { revokeSession, getSessionToken, SESSION_COOKIE } from "../../_lib/session-manager";
import { logActivity } from "../../_lib/activity";

// Logout: revokes the server-side session and clears the HttpOnly cookie.
export async function POST(req: NextRequest) {
  const token = getSessionToken(req);
  if (token) {
    await revokeSession(token);
  }

  const response = NextResponse.json({
    success: true,
    message: "با موفقیت خارج شدید",
  });
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
