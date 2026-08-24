import { randomInt } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { consumeRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { otpService } from "@/services/otp/otp-service";
import { createOtpChallenge, invalidateActiveOtpChallenges } from "@/services/otp/otp-challenge-service";
import { OtpHmacConfigError } from "@/services/otp/otp-crypto";
import { normalizeIranianMobile } from "@/services/otp/otp-phone";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { isAccountUsable } from "@/core/security/accountStatus";
import { DEV_TOOLS_ENABLED } from "@/core/dev/devMode";
import { isTestPhone } from "@/core/dev/testAccounts";

const GENERIC_OK = {
  success: true,
  message: "اگر این شماره مجاز باشد، کد تایید ارسال می‌شود",
  data: { expiresIn: 120 },
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const normalizedPhone = normalizeIranianMobile(String((body as { phone?: string }).phone ?? ""));

    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل معتبر نیست" },
        { status: 400 }
      );
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const phoneLimit = await consumeRateLimit(
      `otp:${normalizedPhone}`,
      RATE_LIMITS.otpRequest.max,
      RATE_LIMITS.otpRequest.windowMs
    );
    const ipLimit = await consumeRateLimit(
      `otp-ip:${ip}`,
      RATE_LIMITS.otpRequest.max,
      RATE_LIMITS.otpRequest.windowMs
    );
    if (!phoneLimit.allowed || !ipLimit.allowed) {
      const retry = Math.max(phoneLimit.retryAfterSeconds, ipLimit.retryAfterSeconds);
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          message: `تعداد درخواست‌های شما بیش از حد مجاز است. لطفا ${retry} ثانیه صبر کنید.`,
        },
        { status: 429, headers: { "Retry-After": String(retry) } }
      );
    }

    await ensureAuthSchema();
    const [existingUser] = await db.select().from(users).where(eq(users.phone, normalizedPhone)).limit(1);

    // Enumeration-safe: blocked / deleted / suspended accounts get the same
    // 200 as everyone else, but no SMS and no usable challenge.
    if (existingUser && !isAccountUsable(existingUser)) {
      return NextResponse.json(GENERIC_OK);
    }

    const generatedCode =
      DEV_TOOLS_ENABLED && isTestPhone(normalizedPhone) ? "603770" : String(randomInt(100000, 1000000));

    const purpose = (body as { register?: boolean }).register === true ? "register" : "login";

    try {
      await createOtpChallenge({
        phone: normalizedPhone,
        code: generatedCode,
        purpose,
      });
    } catch (err) {
      if (err instanceof OtpHmacConfigError) {
        console.error("[otp/request] HMAC secret missing — fail-closed");
        return NextResponse.json(
          { error: "OTP_UNCONFIGURED", message: "سرویس تایید پیامکی پیکربندی نشده است" },
          { status: 503 }
        );
      }
      throw err;
    }

    // Persist a pending user row so registration can complete, but NEVER store
    // the plaintext OTP on the users table.
    if (!existingUser) {
      await db.insert(users).values({
        id: `pending_${Date.now()}_${randomInt(1_000_000, 9_999_999)}`,
        phone: normalizedPhone,
        otpCode: null,
        otpExpiresAt: null,
        role: "client",
        isActive: true,
        isVerified: false,
      });
    } else if (existingUser.otpCode || existingUser.otpExpiresAt) {
      await db
        .update(users)
        .set({ otpCode: null, otpExpiresAt: null, updatedAt: new Date() })
        .where(eq(users.id, existingUser.id));
    }

    const result = await otpService.sendOTP(normalizedPhone, generatedCode);
    if (!result.success) {
      await invalidateActiveOtpChallenges({ phone: normalizedPhone, purpose });
      return NextResponse.json(
        {
          error: "SMS_SEND_FAILED",
          message: result.message || "ارسال پیامک با خطا مواجه شد؛ لطفا دوباره تلاش کنید",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ...GENERIC_OK,
      ...(process.env.NODE_ENV !== "production" && { _dev_otp: generatedCode }),
    });
  } catch (err) {
    if (err instanceof OtpHmacConfigError) {
      console.error("[otp/request] HMAC secret missing — fail-closed");
      return NextResponse.json(
        { error: "OTP_UNCONFIGURED", message: "سرویس تایید پیامکی پیکربندی نشده است" },
        { status: 503 }
      );
    }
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
