import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { otpService } from "@/services/otp/otp-service";

export async function POST(req: NextRequest) {
  try {
    const { phone } = await req.json();

    if (!phone || !/^09\d{9}$/.test(phone.replace(/[\s\-()]+/g, ""))) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل معتبر نیست" },
        { status: 400 }
      );
    }

    const cleaned = phone.replace(/[\s\-()]+/g, "");
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const limit = checkRateLimit(
      `otp:${cleaned}:${ip}`,
      RATE_LIMITS.otpRequest.max,
      RATE_LIMITS.otpRequest.windowMs
    );

    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          message: `تعداد درخواست‌های شما بیش از حد مجاز است. لطفا ${limit.retryAfterSeconds} ثانیه صبر کنید.`,
        },
        { status: 429 }
      );
    }

    // OTP is always random - real OTP flow for all users
    // Development test OTP 603770 is handled in verify layer via allowlist, not here
    const otp = String(Math.floor(100000 + Math.random() * 900000));

    const result = await otpService.sendOTP(cleaned, otp);

    return NextResponse.json({
      success: result.success,
      message: result.message,
      data: { expiresIn: 120 },
      // In dev/preview, include OTP for testing convenience (only random, not fixed 603770)
      // Frontend auto-fill uses this only in dev
      ...(process.env.NODE_ENV !== "production" && { _dev_otp: otp }),
    });
  } catch {
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در ارسال کد تایید" },
      { status: 500 }
    );
  }
}
