import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { checkRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, sessionCookieOptions, SESSION_COOKIE } from "../../../_lib/session-manager";
import { logActivity } from "../../../_lib/activity";
import { otpService } from "@/services/otp/otp-service";
import crypto from "crypto";

function toEnglishDigits(str: string): string {
  if (!str) return "";
  return str
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

const DEV_USERS: Record<string, { id: string; phone: string; firstName: string; lastName: string; role: string }> =
  Object.fromEntries(
    TEST_ACCOUNTS.map((a) => [
      a.phone,
      { id: a.id, phone: a.phone, firstName: a.firstName, lastName: a.lastName, role: a.role },
    ])
  );

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawPhone = body?.phone || "";
    const rawCode = body?.code || "";

    const cleanedPhone = toEnglishDigits(rawPhone).replace(/[\s\-()]+/g, "");
    const cleanedCode = toEnglishDigits(String(rawCode)).trim();

    if (!cleanedPhone || !cleanedCode) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل و کد تایید الزامی است" },
        { status: 400 }
      );
    }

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
          message: `تلاش‌های شما بیش از حد مجاز است. لطفاً ${limit.retryAfterSeconds} ثانیه صبر کنید.`,
        },
        { status: 429 }
      );
    }

    const otpResult = await otpService.verifyOTP(cleanedPhone, cleanedCode);
    if (!otpResult.success) {
      await logActivity({
        userId: "unknown",
        action: "login_failed",
        entityType: "auth",
        metadata: { phone: cleanedPhone, reason: "invalid_otp" },
      });
      return NextResponse.json(
        { error: "INVALID_OTP", message: otpResult.message || "کد تایید نامعتبر یا منقضی شده است" },
        { status: 400 }
      );
    }

    let [user] = await db
      .select()
      .from(users)
      .where(eq(users.phone, cleanedPhone))
      .limit(1);

    if (!user) {
      const devIdentity = DEV_USERS[cleanedPhone];
      const newUserId = devIdentity?.id ?? `usr_${crypto.randomUUID()}`;

      await db
        .insert(users)
        .values({
          id: newUserId,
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
        token,
        expiresAt: expiresAt.toISOString(),
      },
    });

    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch (error) {
    console.error("OTP Verify Error:", error);
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در تایید کد تایید" },
      { status: 500 }
    );
  }
}