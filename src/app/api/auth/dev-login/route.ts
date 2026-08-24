import { NextRequest, NextResponse } from "next/server";
import { DEV_TOOLS_ENABLED } from "@/core/dev/devMode";
import { findTestAccountByPhone } from "@/core/dev/testAccounts";
import { loggerService } from "@/core/services/loggerService";
import { extractIp } from "@/core/utils/userAgent";
import { createSession, sessionCookieOptions, SESSION_COOKIE } from "../../_lib/session-manager";

/**
 * Dev-only, OTP-less authentication shortcut.
 *
 * SECURITY: This route re-verifies DEV_TOOLS_ENABLED on the SERVER at request
 * time (never trusts the client). In a real production deployment
 * (NODE_ENV=production and NEXT_PUBLIC_USE_MOCK_API unset/false) this always
 * returns 403, regardless of what the client sends.
 */
export async function POST(req: NextRequest) {
  if (!DEV_TOOLS_ENABLED) {
    loggerService.warn("Blocked dev-login attempt outside of development/mock mode");
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این قابلیت فقط در محیط توسعه در دسترس است" },
      { status: 403 }
    );
  }

  // HARD production gate: even when DEV_TOOLS_ENABLED is true through the
  // NEXT_PUBLIC_USE_MOCK_API staging flag, an OTP-less login that mints a
  // super_admin session must NEVER work in a production build unless the
  // operator has ALSO set the server-only ALLOW_DEV_LOGIN flag. A single
  // misconfigured public env var must not become an authentication bypass.
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEV_LOGIN !== "true") {
    loggerService.warn("Blocked dev-login in production build (ALLOW_DEV_LOGIN is not set)");
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این قابلیت فقط در محیط توسعه در دسترس است" },
      { status: 403 }
    );
  }

  try {
    const { phone } = await req.json();
    if (!phone) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل الزامی است" },
        { status: 400 }
      );
    }

    const account = findTestAccountByPhone(phone);
    if (!account) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "حساب تستی با این شماره یافت نشد" },
        { status: 404 }
      );
    }

    const { token } = await createSession({
      userId: account.id,
      ip: extractIp(req.headers),
      userAgent: req.headers.get("user-agent") ?? undefined,
    });

    const response = NextResponse.json({
      success: true,
      message: `ورود مستقیم به‌عنوان «${account.roleLabel}» با موفقیت انجام شد`,
      data: {
        user: {
          id: account.id,
          phone: account.phone,
          firstName: account.firstName,
          lastName: account.lastName,
          role: account.role,
          isActive: true,
          isVerified: true,
        },
        // SECURITY: the raw token is set ONLY as the HttpOnly cookie — it is
        // never echoed in the body (nothing client-side needs it).
        redirectPath: account.redirectPath,
      },
    });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch {
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در ورود مستقیم" },
      { status: 500 }
    );
  }
}
