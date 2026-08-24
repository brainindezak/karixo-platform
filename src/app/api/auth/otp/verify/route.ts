import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { RATE_LIMITS } from "@/core/security/rateLimiter";
import { consumeRateLimit } from "@/core/security/rate-limit-store";
import { extractIp } from "@/core/utils/userAgent";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { createSession, sessionCookieOptions, SESSION_COOKIE } from "../../../_lib/session-manager";
import { logActivity } from "../../../_lib/activity";
import { createSpecialistProfileForUser } from "../../../_lib/slice";
import { otpService } from "@/services/otp/otp-service";
import { verifyOtpChallenge } from "@/services/otp/otp-challenge-service";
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

    const rawPhone = phone.replace(/[\s\-()]+/g, "");
    const cleanedPhone = rawPhone.startsWith("+98") ? `0${rawPhone.slice(3)}` : rawPhone.startsWith("98") ? `0${rawPhone.slice(2)}` : rawPhone;

    const ip = extractIp(req.headers);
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

    // OTP is persisted in PostgreSQL so verification works across serverless
    // instances. otp_challenges is the SINGLE authoritative OTP store:
    // hashed at rest, atomic consumption, attempt limits, backoff. The old
    // users.otpCode fallback is gone — it stored plaintext codes with no
    // attempt limit and no one-time consumption, so it silently bypassed
    // every control the challenge table enforces.
    await ensureAuthSchema();
    const [otpUser] = await db.select().from(users).where(eq(users.phone, cleanedPhone)).limit(1);

    let otpResult: { success: boolean; message: string };
    const purpose = body.register === true ? "register" : "login";
    const challengeResult = await verifyOtpChallenge({
      phone: cleanedPhone,
      code: String(code).trim(),
      purpose,
    });

    if (challengeResult.valid) {
      otpResult = { success: true, message: "کد تایید معتبر است" };
    } else if (challengeResult.reason === "locked") {
      const retryAfterSec = Math.ceil((challengeResult.retryAfterMs ?? 30000) / 1000);
      return NextResponse.json(
        {
          error: "OTP_LOCKED",
          message: `به دلیل تلاش‌های ناموفق، لطفا ${retryAfterSec} ثانیه صبر کنید`,
          retryAfterSeconds: retryAfterSec,
        },
        { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
      );
    } else if (challengeResult.reason === "max_attempts") {
      return NextResponse.json(
        {
          error: "OTP_MAX_ATTEMPTS",
          message: "تعداد تلاش‌های مجاز تمام شد. لطفا کد جدید دریافت کنید",
        },
        { status: 429 }
      );
    } else {
      // Dev-only escape hatch: the fixed test OTP for allowlisted phones.
      // otpService.verifyOTP is hard-gated server-side (DEV_TOOLS_ENABLED +
      // phone allowlist) and always fails in production.
      otpResult = await otpService.verifyOTP(cleanedPhone, String(code).trim());
    }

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

    // Challenge consumption already happened atomically inside
    // verifyOtpChallenge. Here we only record phone verification and clear
    // any residue in the legacy columns.
    if (otpUser) await db.update(users).set({ otpCode: null, otpExpiresAt: null, phoneVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, otpUser.id));

    // ── Resolve existing user ──────────────────────────────────────────
    const existingUser = otpUser;

    // A deactivated (suspended/deleted) account cannot log in even with a
    // valid OTP.
    if (existingUser?.isVerified && existingUser.isActive === false) {
      await logActivity({
        userId: existingUser.id,
        action: "login_blocked_inactive",
        entityType: "auth",
        metadata: { phone: cleanedPhone },
      });
      return NextResponse.json(
        { error: "ACCOUNT_DISABLED", message: "این حساب غیرفعال شده است؛ لطفاً با پشتیبانی تماس بگیرید" },
        { status: 403 }
      );
    }

    // A row may exist merely because /otp/request persisted the challenge
    // ("pending_…" placeholder). Only a VERIFIED row means a real account, so
    // that is what decides login vs. registration in messages and audit logs.
    const hadRealAccount = !!existingUser?.isVerified;

    // Terms enforcement only for explicit registration, not for login of existing users
    // Login existing user should NOT be blocked by terms
    const isExplicitRegistration = body.register === true;

    if (isExplicitRegistration) {
      if (existingUser?.isVerified) {
        return NextResponse.json({ error: "ALREADY_REGISTERED", message: "این شماره قبلاً ثبت‌نام شده است؛ لطفاً وارد شوید" }, { status: 409 });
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

      // Terms must be explicitly accepted with correct version for registration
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
          // Collision-proof id: Date.now() alone can collide when two users
          // register in the same millisecond across serverless instances.
          id: devIdentity?.id ?? `usr_${Date.now()}_${randomBytes(4).toString("hex")}`,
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
      // A pending row was created only to persist OTP across serverless requests.
      if (!existingUser.isVerified) {
        if (!isExplicitRegistration) {
          return NextResponse.json({ error: "REGISTRATION_REQUIRED", message: "این شماره هنوز ثبت‌نام نشده است؛ لطفاً ابتدا ثبت‌نام کنید" }, { status: 409 });
        }
        await db.update(users).set({
          firstName: body.firstName!.trim().slice(0, 100),
          lastName: body.lastName!.trim().slice(0, 100),
          role: (body.role as typeof users.$inferInsert.role) || "client",
          isVerified: true,
          acceptedTerms: true,
          termsVersion: CURRENT_TERMS_VERSION,
          termsAcceptedAt: new Date(),
          updatedAt: new Date(),
        }).where(eq(users.id, existingUser.id));
        [user] = await db.select().from(users).where(eq(users.id, existingUser.id)).limit(1);
      }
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

    // A specialist account is worthless without its specialist profile row:
    // offers, portfolio, bank cards, earnings and bookings are all bound to
    // it. Provision it at registration (idempotent) instead of leaving the
    // account half-created.
    if (user.role === "specialist") {
      await createSpecialistProfileForUser(user.id);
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
      action: hadRealAccount ? "login_success" : "register_success",
      entityType: "auth",
      metadata: {
        phone: cleanedPhone,
        isNewUser: !hadRealAccount,
        termsVersion: user.termsVersion,
        acceptedTerms: user.acceptedTerms,
      },
    });

    // SECURITY: Token is set ONLY as an HttpOnly cookie — never in the response
    // body. The response body contains user info for the client to store in
    // memory (not localStorage). The HttpOnly cookie handles authentication
    // automatically on subsequent requests.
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
    console.error("[otp/verify] error", err);
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در تایید کد" },
      { status: 500 }
    );
  }
}
