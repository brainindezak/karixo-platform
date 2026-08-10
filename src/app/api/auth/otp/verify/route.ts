import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";
import { createSession, sessionCookieOptions, SESSION_COOKIE } from "../../../_lib/session-manager";
import { logActivity } from "../../../_lib/activity";
import { otpService } from "@/services/otp/otp-service";

// Built from the shared TEST_ACCOUNTS registry so every role (including the
// 4 internal staff roles added for the dev quick-login panel) is reachable
// through the normal OTP flow as well, not just the dev-only shortcut.
const MOCK_USERS: Record<string, { id: string; phone: string; firstName: string; lastName: string; role: string }> =
  Object.fromEntries(
    TEST_ACCOUNTS.map((a) => [
      a.phone,
      { id: a.id, phone: a.phone, firstName: a.firstName, lastName: a.lastName, role: a.role },
    ])
  );

export async function POST(req: NextRequest) {
  try {
    const { phone, code } = await req.json();
    const cleanedPhone = phone.replace(/[\s\-()]+/g, "");

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const limit = checkRateLimit(
      `otp-verify:${cleanedPhone}:${ip}`,
      RATE_LIMITS.otpVerify.max,
      RATE_LIMITS.otpVerify.windowMs
    );
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          message: `تلاش‌های شما بیش از حد مجاز است. لطفا ${limit.retryAfterSeconds} ثانیه صبر کنید.`,
        },
        { status: 429 }
      );
    }

    // OTP verification goes through the OTP service → provider.
    const otpResult = await otpService.verifyOTP(cleanedPhone, code);
    if (!otpResult.success) {
      await logActivity({
        userId: "unknown",
        action: "login_failed",
        entityType: "auth",
        metadata: { phone: cleanedPhone, reason: "invalid_otp" },
      });
      return NextResponse.json(
        { error: "INVALID_OTP", message: "کد تایید نامعتبر یا منقضی شده است" },
        { status: 400 }
      );
    }

    // Find or create user
    let user = MOCK_USERS[cleanedPhone];
    if (!user) {
      user = {
        id: `usr_${Date.now()}`,
        phone: cleanedPhone,
        firstName: "کاربر",
        lastName: "کاریکسو",
        role: "client",
      };
      MOCK_USERS[cleanedPhone] = user;
    }

    // Create a REAL server-side session; only the hash is stored. The raw
    // token goes to the client as an HttpOnly cookie — never localStorage.
    const { token, expiresAt } = await createSession({
      userId: user.id,
      ip,
      userAgent: req.headers.get("user-agent") ?? undefined,
    });

    await logActivity({
      userId: user.id,
      action: "login_success",
      entityType: "auth",
      metadata: { phone: cleanedPhone },
    });

    const response = NextResponse.json({
      success: true,
      message: "ورود موفقیت‌آمیز بود",
      data: {
        user: {
          id: user.id,
          phone: user.phone,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          isActive: true,
          isVerified: user.role !== "specialist",
        },
        // The raw token is returned for backward-compat with clients that
        // store it, but the canonical session is the HttpOnly cookie below.
        token,
        expiresAt: expiresAt.toISOString(),
      },
    });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch {
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در تایید کد" },
      { status: 500 }
    );
  }
}
