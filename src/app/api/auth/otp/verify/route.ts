import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { consumeRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { createSession, sessionCookieOptions, SESSION_COOKIE } from "../../../_lib/session-manager";
import { logActivity } from "../../../_lib/activity";
import { createSpecialistProfileForUser } from "../../../_lib/slice";
import { verifyOtpChallenge } from "@/services/otp/otp-challenge-service";
import { OtpHmacConfigError } from "@/services/otp/otp-crypto";
import { normalizeIranianMobile } from "@/services/otp/otp-phone";
import { CURRENT_TERMS_VERSION } from "@/core/legal/terms";
import { isAccountUsable } from "@/core/security/accountStatus";

const DEV_USERS: Record<string, { id: string; phone: string; firstName: string; lastName: string; role: string }> =
  Object.fromEntries(
    TEST_ACCOUNTS.map((a) => [
      a.phone,
      { id: a.id, phone: a.phone, firstName: a.firstName, lastName: a.lastName, role: a.role },
    ])
  );

const ALLOWED_REGISTER_ROLES = ["client", "specialist"] as const;

const INVALID_OTP = {
  error: "INVALID_OTP",
  message: "کد تایید نامعتبر یا منقضی شده است",
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { phone, code } = body as {
      phone: string;
      code: string;
      register?: boolean;
      firstName?: string;
      lastName?: string;
      role?: string;
      acceptedTerms?: boolean;
      termsVersion?: string;
    };

    if (!phone || !code) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل و کد تایید الزامی است" },
        { status: 400 }
      );
    }

    const cleanedPhone = normalizeIranianMobile(phone);
    if (!cleanedPhone) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل معتبر نیست" },
        { status: 400 }
      );
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const limit = await consumeRateLimit(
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
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    await ensureAuthSchema();

    let challengeResult;
    try {
      const purpose = body.register === true ? "register" : "login";
      challengeResult = await verifyOtpChallenge({
        phone: cleanedPhone,
        code: String(code).trim(),
        purpose,
      });
    } catch (err) {
      if (err instanceof OtpHmacConfigError) {
        console.error("[otp/verify] HMAC secret missing — fail-closed");
        return NextResponse.json(
          { error: "OTP_UNCONFIGURED", message: "سرویس تایید پیامکی پیکربندی نشده است" },
          { status: 503 }
        );
      }
      throw err;
    }

    if (!challengeResult.valid) {
      if (challengeResult.reason === "locked") {
        const retryAfterSec = Math.ceil((challengeResult.retryAfterMs ?? 30000) / 1000);
        return NextResponse.json(
          {
            error: "OTP_LOCKED",
            message: `به دلیل تلاش‌های ناموفق، لطفا ${retryAfterSec} ثانیه صبر کنید`,
            retryAfterSeconds: retryAfterSec,
          },
          { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
        );
      }
      if (challengeResult.reason === "max_attempts") {
        return NextResponse.json(
          {
            error: "OTP_MAX_ATTEMPTS",
            message: "تعداد تلاش‌های مجاز تمام شد. لطفا کد جدید دریافت کنید",
          },
          { status: 429 }
        );
      }
      await logActivity({
        userId: "unknown",
        action: "login_failed",
        entityType: "auth",
        metadata: { phone: cleanedPhone, reason: challengeResult.reason ?? "invalid_otp" },
      });
      return NextResponse.json(INVALID_OTP, { status: 400 });
    }

    const [otpUser] = await db.select().from(users).where(eq(users.phone, cleanedPhone)).limit(1);

    if (otpUser && !isAccountUsable(otpUser)) {
      return NextResponse.json(INVALID_OTP, { status: 400 });
    }

    if (otpUser && (otpUser.otpCode || otpUser.otpExpiresAt)) {
      await db
        .update(users)
        .set({ otpCode: null, otpExpiresAt: null, phoneVerifiedAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, otpUser.id));
    } else if (otpUser) {
      await db
        .update(users)
        .set({ phoneVerifiedAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, otpUser.id));
    }

    const existingUser = otpUser;
    const hadRealAccount = !!existingUser?.isVerified;
    const isExplicitRegistration = body.register === true;

    if (isExplicitRegistration) {
      if (existingUser?.isVerified) {
        return NextResponse.json(
          { error: "ALREADY_REGISTERED", message: "این شماره قبلاً ثبت‌نام شده است؛ لطفاً وارد شوید" },
          { status: 409 }
        );
      }
      if (!body.firstName?.trim() || !body.lastName?.trim()) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "نام و نام خانوادگی الزامی است" },
          { status: 400 }
        );
      }
      if (body.role && !ALLOWED_REGISTER_ROLES.includes(body.role as never)) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "نقش انتخاب‌شده معتبر نیست" },
          { status: 400 }
        );
      }
      if (body.acceptedTerms !== true) {
        return NextResponse.json(
          {
            error: "TERMS_NOT_ACCEPTED",
            message: "برای ثبت‌نام باید شرایط و ضوابط کاریکسو را بپذیرید",
          },
          { status: 400 }
        );
      }
      if (body.termsVersion !== CURRENT_TERMS_VERSION) {
        return NextResponse.json(
          {
            error: "TERMS_VERSION_MISMATCH",
            message: `نسخه شرایط و ضوابط معتبر نیست. لطفا نسخه ${CURRENT_TERMS_VERSION} را بپذیرید`,
            currentVersion: CURRENT_TERMS_VERSION,
          },
          { status: 400 }
        );
      }
    }

    let user = existingUser;

    if (!user) {
      if (!isExplicitRegistration) {
        return NextResponse.json(
          { error: "REGISTRATION_REQUIRED", message: "این شماره هنوز ثبت‌نام نشده است؛ لطفاً ابتدا ثبت‌نام کنید" },
          { status: 409 }
        );
      }

      const devIdentity = DEV_USERS[cleanedPhone];
      const firstName = (body.firstName?.trim() || devIdentity?.firstName || "کاربر").slice(0, 100);
      const lastName = (body.lastName?.trim() || devIdentity?.lastName || "کاریکسو").slice(0, 100);
      const requestedRole = body.role as typeof users.$inferInsert.role;
      const role =
        requestedRole && ALLOWED_REGISTER_ROLES.includes(requestedRole as never)
          ? requestedRole
          : (devIdentity?.role as typeof users.$inferInsert.role) ?? "client";

      const now = new Date();
      await db
        .insert(users)
        .values({
          id: devIdentity?.id ?? `usr_${Date.now()}`,
          phone: cleanedPhone,
          firstName,
          lastName,
          role,
          isActive: true,
          isVerified: true,
          acceptedTerms: true,
          termsVersion: CURRENT_TERMS_VERSION,
          termsAcceptedAt: now,
          phoneVerifiedAt: now,
        })
        .onConflictDoNothing();

      [user] = await db.select().from(users).where(eq(users.phone, cleanedPhone)).limit(1);
    } else if (!existingUser.isVerified) {
      if (!isExplicitRegistration) {
        return NextResponse.json(
          { error: "REGISTRATION_REQUIRED", message: "این شماره هنوز ثبت‌نام نشده است؛ لطفاً ابتدا ثبت‌نام کنید" },
          { status: 409 }
        );
      }
      await db
        .update(users)
        .set({
          firstName: body.firstName!.trim().slice(0, 100),
          lastName: body.lastName!.trim().slice(0, 100),
          role: (body.role as typeof users.$inferInsert.role) || "client",
          isVerified: true,
          acceptedTerms: true,
          termsVersion: CURRENT_TERMS_VERSION,
          termsAcceptedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingUser.id));
      [user] = await db.select().from(users).where(eq(users.id, existingUser.id)).limit(1);
    } else if (body.acceptedTerms === true && body.termsVersion === CURRENT_TERMS_VERSION) {
      if (!user.acceptedTerms || user.termsVersion !== CURRENT_TERMS_VERSION) {
        await db
          .update(users)
          .set({
            acceptedTerms: true,
            termsVersion: CURRENT_TERMS_VERSION,
            termsAcceptedAt: new Date(),
            updatedAt: new Date(),
            ...(body.firstName?.trim() ? { firstName: body.firstName.trim().slice(0, 100) } : {}),
            ...(body.lastName?.trim() ? { lastName: body.lastName.trim().slice(0, 100) } : {}),
          })
          .where(eq(users.id, user.id));
        [user] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
      }
    }

    if (!user) {
      return NextResponse.json(
        { error: "USER_CREATION_FAILED", message: "خطا در ایجاد حساب کاربری" },
        { status: 500 }
      );
    }

    if (!isAccountUsable(user)) {
      return NextResponse.json(INVALID_OTP, { status: 400 });
    }

    if (user.role === "specialist") {
      await createSpecialistProfileForUser(user.id);
    }

    const { token, expiresAt } = await createSession({
      userId: user.id,
      ip,
      userAgent: req.headers.get("user-agent") ?? undefined,
    });

    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await logActivity({
      userId: user.id,
      action: hadRealAccount ? "login_success" : "register_success",
      entityType: "auth",
      metadata: {
        phone: cleanedPhone,
        isNewUser: !hadRealAccount,
        termsVersion: user.termsVersion,
        acceptedTerms: user.acceptedTerms,
      },
    });

    const response = NextResponse.json({
      success: true,
      message: hadRealAccount ? "ورود موفقیت‌آمیز بود" : "ثبت‌نام با موفقیت انجام شد",
      data: {
        user: {
          id: user.id,
          phone: user.phone,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          isActive: user.isActive,
          isVerified: user.isVerified,
          acceptedTerms: user.acceptedTerms,
          termsVersion: user.termsVersion,
        },
        expiresAt: expiresAt.toISOString(),
      },
    });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch (err) {
    if (err instanceof OtpHmacConfigError) {
      return NextResponse.json(
        { error: "OTP_UNCONFIGURED", message: "سرویس تایید پیامکی پیکربندی نشده است" },
        { status: 503 }
      );
    }
    console.error("[otp/verify] error", err instanceof Error ? `${err.name}: ${err.message}` : err);
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در تایید کد" },
      { status: 500 }
    );
  }
}
