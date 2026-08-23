import { randomInt } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { otpService } from "@/services/otp/otp-service";
import { createOtpChallenge } from "@/services/otp/otp-challenge-service";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { eq } from "drizzle-orm";

export async function POST(req: NextRequest) {
  try {
    const { phone, register } = await req.json();

    if (!phone || !/^09\d{9}$/.test((phone.replace(/[\s\-()]+/g, "").replace(/^\+98/, "0").replace(/^98/, "0")))) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل معتبر نیست" },
        { status: 400 }
      );
    }

    const cleaned = phone.replace(/[\s\-()]+/g, "");
    const normalizedPhone = cleaned.startsWith("+98") ? `0${cleaned.slice(3)}` : cleaned.startsWith("98") ? `0${cleaned.slice(2)}` : cleaned;
    await ensureAuthSchema();
    const [existingUser] = await db.select().from(users).where(eq(users.phone, normalizedPhone)).limit(1);
    if (register === true && existingUser?.isVerified) {
      return NextResponse.json({ error: "ALREADY_REGISTERED", message: "این شماره قبلاً ثبت‌نام شده است؛ لطفاً وارد شوید" }, { status: 409 });
    }
    if (register === false && !existingUser?.isVerified) {
      return NextResponse.json({ error: "REGISTRATION_REQUIRED", message: "این شماره ثبت‌نام نشده است؛ لطفاً ابتدا ثبت‌نام کنید" }, { status: 404 });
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
          message: `تعداد درخواست‌های شما بیش از حد مجاز است. لطفا ${limit.retryAfterSeconds} ثانیه صبر کنید.`,
        },
        { status: 429 }
      );
    }

    // OTP is always random - real OTP flow for all users
    // Cryptographically secure 6-digit code (never Math.random in auth paths).
    const generatedCode = String(randomInt(100000, 1000000));

    // Persist the challenge in the dedicated otp_challenges table (isolated
    // from the users entity). Also persist in users table for backward
    // compatibility during the migration period.
    const purpose = register === true ? "register" : "login";
    const challenge = await createOtpChallenge({
      phone: normalizedPhone,
      code: generatedCode,
      purpose,
    });

    // Backward-compatible: also store in users table during migration period.
    // This ensures existing verify flow works while both paths coexist.
    if (existingUser) {
      await db.update(users).set({ otpCode: generatedCode, otpExpiresAt: challenge.expiresAt, updatedAt: new Date() }).where(eq(users.id, existingUser.id));
    } else {
      await db.insert(users).values({ id: `pending_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, phone: normalizedPhone, otpCode: generatedCode, otpExpiresAt: challenge.expiresAt, role: "client", isActive: true, isVerified: false });
    }

    const result = await otpService.sendOTP(normalizedPhone, generatedCode);
    if (!result.success) {
      // Invalidate the stored challenge and tell the client the truth with a
      // non-2xx status — returning 200 + success:false made the UI advance to
      // the OTP step even though no SMS was ever sent.
      await db.update(users).set({ otpCode: null, otpExpiresAt: null, updatedAt: new Date() }).where(eq(users.phone, normalizedPhone));
      return NextResponse.json(
        {
          error: "SMS_SEND_FAILED",
          message: result.message || "ارسال پیامک با خطا مواجه شد؛ لطفا دوباره تلاش کنید",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message,
      data: { expiresIn: 120, phone: normalizedPhone },
      // In dev/preview, include OTP for testing convenience
      // Frontend auto-fill uses this only in dev
      ...(process.env.NODE_ENV !== "production" && { _dev_otp: generatedCode }),
    });
  } catch (err) {
    // Log the real cause server-side (no secrets in this path) — a silent
    // catch hid the production schema-drift failure for days.
    console.error(
      "[otp/request] failed:",
      err instanceof Error ? `${err.name}: ${err.message}` : err
    );
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در ارسال کد تایید" },
      { status: 500 }
    );
  }
}
