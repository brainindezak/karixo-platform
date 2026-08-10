import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { checkRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, sessionCookieOptions, SESSION_COOKIE } from "../../../_lib/session-manager";
import { logActivity } from "../../../_lib/activity";
import { otpService } from "@/services/otp/otp-service";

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

    // ── Resolve or create the platform user (PostgreSQL is the single
    //    source of truth). Existing users (including seeded dev accounts)
    //    are looked up by phone; brand-new phones get a REAL users row with
    //    the default `client` role. No in-memory identities are persisted.
    let [user] = await db
      .select()
      .from(users)
      .where(eq(users.phone, cleanedPhone))
      .limit(1);

    if (!user) {
      // Dev fallback: a seeded demo/staff account whose row is missing
      // (e.g. database not seeded yet) is re-created from the registry so
      // development tools keep working. Everything else becomes a client.
      const devIdentity = DEV_USERS[cleanedPhone];
      await db
        .insert(users)
        .values({
          id: devIdentity?.id ?? `usr_${Date.now()}`,
          phone: cleanedPhone,
          firstName: devIdentity?.firstName ?? "کاربر",
          lastName: devIdentity?.lastName ?? "کاریکسو",
          role: (devIdentity?.role as typeof users.$inferInsert.role) ?? "client",
          isActive: true,
          isVerified: devIdentity ? devIdentity.role !== "specialist" : true,
        })
        .onConflictDoNothing();

      [user] = await db
        .select()
        .from(users)
        .where(eq(users.phone, cleanedPhone))
        .limit(1);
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
      action: "login_success",
      entityType: "auth",
      metadata: { phone: cleanedPhone, isNewUser: user.createdAt.getTime() > Date.now() - 60000 },
    });

    const response = NextResponse.json({
      success: true,
      message: "ورود موفقیت‌آمیز بود",
      data: {
        user: {
          id: user.id,
          phone: user.phone,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          isActive: user.isActive,
          isVerified: user.isVerified,
        },
        // The raw token is returned for backward-compat with clients that
        // store it, but the canonical session is the HttpOnly cookie below.
        token,
        expiresAt: expiresAt.toISOString(),
      },
    });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch {
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در تایید کد" },
      { status: 500 }
    );
  }
}
