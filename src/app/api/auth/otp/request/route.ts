import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { otpService } from "@/services/otp/otp-service";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function POST(req: NextRequest) {
  try {
    const { phone } = await req.json();

    if (!phone || !/^09\d{9}$/.test((phone.replace(/[\s\-()]+/g, "").replace(/^\+98/, "0").replace(/^98/, "0")))) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل معتبر نیست" },
        { status: 400 }
      );
    }

    const cleaned = phone.replace(/[\s\-()]+/g, "");
    const normalizedPhone = cleaned.startsWith("+98") ? `0${cleaned.slice(3)}` : cleaned.startsWith("98") ? `0${cleaned.slice(2)}` : cleaned;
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
          message: `تعداد درخواست‌های شما بیش از حد مجاز است. لطفا ${limit.retryAfterSeconds} ثانیه صبر کنید.`,
        },
        { status: 429 }
      );
    }

    // OTP is always random - real OTP flow for all users
    // Development test OTP 603770 is handled in verify layer via allowlist, not here
    const otp = String(Math.floor(100000 + Math.random() * 900000));

    const result = await otpService.sendOTP(normalizedPhone, otp);

    if (result.success) {
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.phone, normalizedPhone)).limit(1);
      if (existing) {
        await db.update(users).set({ otpCode: otp, otpExpiresAt: new Date(Date.now() + 2 * 60 * 1000), updatedAt: new Date() }).where(eq(users.id, existing.id));
      } else {
        await db.insert(users).values({ id: `pending_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, phone: normalizedPhone, otpCode: otp, otpExpiresAt: new Date(Date.now() + 2 * 60 * 1000), role: "client", isActive: true, isVerified: false });
      }
    }

    return NextResponse.json({
      success: result.success,
      message: result.message,
      data: { expiresIn: 120, phone: normalizedPhone },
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
