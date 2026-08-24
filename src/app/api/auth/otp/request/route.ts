import { randomInt } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { RATE_LIMITS } from "@/core/security/rateLimiter";
import { consumeRateLimit } from "@/core/security/rate-limit-store";
import { extractIp } from "@/core/utils/userAgent";
import { otpService } from "@/services/otp/otp-service";
import {
  createOtpChallenge,
  invalidateOtpChallenges,
} from "@/services/otp/otp-challenge-service";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { eq } from "drizzle-orm";

export async function POST(req: NextRequest) {
  try {
    const { phone, register } = await req.json();

    if (!phone || typeof phone !== "string" || !/^09\d{9}$/.test((phone.replace(/[\s\-()]+/g, "").replace(/^\+98/, "0").replace(/^98/, "0")))) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل معتبر نیست" },
        { status: 400 }
      );
    }

    const cleaned = phone.replace(/[\s\-()]+/g, "");
    const normalizedPhone = cleaned.startsWith("+98") ? `0${cleaned.slice(3)}` : cleaned.startsWith("98") ? `0${cleaned.slice(2)}` : cleaned;

    // Rate limit FIRST — before any database lookup. Running the
    // existence check ahead of the limiter allowed unthrottled account
    // enumeration through the ALREADY_REGISTERED / REGISTRATION_REQUIRED
    // responses.
    const ip = extractIp(req.headers);
    const limit = await consumeRateLimit(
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
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    await ensureAuthSchema();
    const [existingUser] = await db.select().from(users).where(eq(users.phone, normalizedPhone)).limit(1);
    if (register === true && existingUser?.isVerified) {
      return NextResponse.json({ error: "ALREADY_REGISTERED", message: "این شماره قبلاً ثبت‌نام شده است؛ لطفاً وارد شوید" }, { status: 409 });
    }
    if (register === false && !existingUser?.isVerified) {
      return NextResponse.json({ error: "REGISTRATION_REQUIRED", message: "این شماره ثبت‌نام نشده است؛ لطفاً ابتدا ثبت‌نام کنید" }, { status: 404 });
    }
    // A deactivated (suspended or deleted) account must not be able to
    // start a login flow at all.
    if (existingUser && existingUser.isVerified && existingUser.isActive === false) {
      return NextResponse.json(
        { error: "ACCOUNT_DISABLED", message: "این حساب غیرفعال شده است؛ لطفاً با پشتیبانی تماس بگیرید" },
        { status: 403 }
      );
    }

    // OTP is always random - real OTP flow for all users
    // Cryptographically secure 6-digit code (never Math.random in auth paths).
    const generatedCode = String(randomInt(100000, 1000000));

    // Persist the challenge (HMAC digest only — never plaintext) BEFORE
    // calling the SMS provider so verification is durable across instances.
    // otp_challenges is the single authoritative OTP store; the legacy
    // users.otpCode path has been removed (it bypassed attempt limits and
    // consumption).
    const purpose = register === true ? "register" : "login";
    await createOtpChallenge({
      phone: normalizedPhone,
      code: generatedCode,
      purpose,
    });

    const result = await otpService.sendOTP(normalizedPhone, generatedCode);
    if (!result.success) {
      // The SMS never went out — the challenge must never become verifiable.
      await invalidateOtpChallenges(normalizedPhone, purpose);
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
