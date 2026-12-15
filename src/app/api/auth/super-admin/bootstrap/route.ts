import { NextRequest, NextResponse } from "next/server";

// ─── LEGACY SUPER-ADMIN BOOTSTRAP — DISABLED ───────────────────────────────
// This endpoint used to create the first super admin from a shared secret in
// `SUPER_ADMIN_BOOTSTRAP_SECRET` and hand back a live session cookie. That made
// it a LOGIN PATH THAT BYPASSED THE PASSWORD: anyone holding the secret got a
// super_admin session without a username, a password or a second factor.
//
// Organizational authentication is username + password + mandatory TOTP for
// super_admin (see docs/staff-auth.md). The independent environment bootstrap
// is create-only and never adopts or mutates an existing identity. This legacy
// route remains permanently closed and cannot create a user or session.
//
// It stays mounted instead of being deleted so stale clients get an explicit
// deprecation response rather than a 404, and the closed path remains testable.

export async function POST(_req: NextRequest) {
  const response = NextResponse.json(
    {
      error: "BOOTSTRAP_DEPRECATED",
      message: "این endpoint غیرفعال است و هیچ حساب یا نشست کاربری ایجاد نمی‌کند",
      loginPath: "/super-admin/login",
    },
    { status: 410 }
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}
