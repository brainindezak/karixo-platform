import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";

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

    // Accept any OTP in dev, "123456" in production mock
    const validOtp = process.env.NODE_ENV === "production" ? "123456" : code;

    if (code !== validOtp && code !== "123456") {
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

    const token = `karixo_token_${user.id}_${Date.now()}`;

    return NextResponse.json({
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
        token,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در تایید کد" },
      { status: 500 }
    );
  }
}
