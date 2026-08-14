import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { otpService } from "@/services/otp/otp-service";

function toEnglishDigits(str: string): string {
  if (!str) return "";
  return str
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawPhone = body?.phone || "";

    const normalizedPhone = toEnglishDigits(rawPhone).replace(/[\s\-()]+/g, "");

    if (!normalizedPhone || !/^09\d{9}$/.test(normalizedPhone)) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل معتبر نیست" },
        { status: 400 }
      );
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const limit = checkRateLimit(
      `otp:${normalizedPhone}:${ip}`,
      RATE_LIMITS.otpRequest.max,
      RATE_LIMITS.otpRequest.windowMs
    );

    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          message: `تعداد درخواست‌های شما بیش از حد مجاز است. لطفاً ${limit.retryAfterSeconds} ثانیه صبر کنید.`,
        },
        { status: 429 }
      );
    }

    // تولید کد ۶ رقمی
    const otp = String(Math.floor(100000 + Math.random() * 900000));

    const result = await otpService.sendOTP(normalizedPhone, otp);

    if (!result.success) {
      return NextResponse.json(
        { error: "SMS_SEND_FAILED", message: result.message || "خطا در ارسال پیامک" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message || "کد تأیید با موفقیت ارسال شد",
      data: { expiresIn: 120 },
      ...(process.env.NODE_ENV !== "production" && { _dev_otp: otp }),
    });
  } catch (error) {
    console.error("OTP Request Error:", error);
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در ارسال کد تایید" },
      { status: 500 }
    );
  }
}