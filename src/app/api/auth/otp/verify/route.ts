import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { checkRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, sessionCookieOptions, SESSION_COOKIE } from "../../../_lib/session-manager";
import { logActivity } from "../../../_lib/activity";
import { otpService } from "@/services/otp/otp-service";
import { CURRENT_TERMS_VERSION } from "@/core/legal/terms";

// Dev-only identity aliases (roles/names of seeded demo accounts). Used ONLY
// as a fallback when a dev phone has no users row yet (e.g. fresh database
// without the seed script). The production path is fully database-driven:
// the users table is the single source of truth.
const DEV_USERS: Record<string, { id: string; phone: string; firstName: string; lastName: string; role: string }> =
  Object.fromEntries(
    TEST_ACCOUNTS.map((a) => [
      a.phone,
      { id: a.id, phone: a.phone, firstName: a.firstName, lastName: a.lastName, role: a.role },
    ])
  );

const ALLOWED_REGISTER_ROLES = ["client", "specialist"] as const;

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

    // ── Resolve existing user ──────────────────────────────────────────
    let [existingUser] = await db.select().from(users).where(eq(users.phone, cleanedPhone)).limit(1);

    const isNewRegistrationAttempt = !existingUser || body.register === true;

    // ── Terms enforcement for any new account creation ─────────────────
    if (isNewRegistrationAttempt) {
      // For registration, firstName/lastName/role are required.
      if (body.register) {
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
      }

      // Terms must be explicitly accepted with correct version.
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
      // Dev fallback: a seeded demo/staff account whose row is missing
      // (e.g. database not seeded yet) is re-created from the registry so
      // development tools keep working. Everything else becomes a real user
      // with data from the registration form.
      const devIdentity = DEV_USERS[cleanedPhone];

      const firstName =
        (body.firstName?.trim() || devIdentity?.firstName || "کاربر").slice(0, 100);
      const lastName =
        (body.lastName?.trim() || devIdentity?.lastName || "کاریکسو").slice(0, 100);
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
          isVerified: devIdentity ? devIdentity.role !== "specialist" : true,
          acceptedTerms: true,
          termsVersion: CURRENT_TERMS_VERSION,
          termsAcceptedAt: now,
        })
        .onConflictDoNothing();

      [user] = await db.select().from(users).where(eq(users.phone, cleanedPhone)).limit(1);
    } else {
      // Existing user re-registering or accepting terms now: update acceptance
      // if they explicitly accepted the current version.
      if (body.acceptedTerms === true && body.termsVersion === CURRENT_TERMS_VERSION) {
        if (!user.acceptedTerms || user.termsVersion !== CURRENT_TERMS_VERSION) {
          await db
            .update(users)
            .set({
              acceptedTerms: true,
              termsVersion: CURRENT_TERMS_VERSION,
              termsAcceptedAt: new Date(),
              updatedAt: new Date(),
              // If registration form provided updated names/role for a client account,
              // allow safe profile refresh only for client/specialist roles.
              ...(body.firstName?.trim() ? { firstName: body.firstName.trim().slice(0, 100) } : {}),
              ...(body.lastName?.trim() ? { lastName: body.lastName.trim().slice(0, 100) } : {}),
            })
            .where(eq(users.id, user.id));
          [user] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
        }
      }
    }

    if (!user) {
      return NextResponse.json(
        { error: "USER_CREATION_FAILED", message: "خطا در ایجاد حساب کاربری" },
        { status: 500 }
      );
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
      action: existingUser ? "login_success" : "register_success",
      entityType: "auth",
      metadata: {
        phone: cleanedPhone,
        isNewUser: !existingUser,
        termsVersion: user.termsVersion,
        acceptedTerms: user.acceptedTerms,
      },
    });

    const response = NextResponse.json({
      success: true,
      message: existingUser ? "ورود موفقیت‌آمیز بود" : "ثبت‌نام با موفقیت انجام شد",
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
        token,
        expiresAt: expiresAt.toISOString(),
      },
    });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch (err) {
    console.error("[otp/verify] error", err);
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در تایید کد" },
      { status: 500 }
    );
  }
}
