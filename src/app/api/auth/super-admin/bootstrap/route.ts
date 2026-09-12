import { randomUUID, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { consumeRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { normalizeIranianMobile } from "@/services/otp/otp-phone";
import { CURRENT_TERMS_VERSION } from "@/core/legal/terms";
import { createSession, sessionCookieOptions, SESSION_COOKIE } from "@/app/api/_lib/session-manager";
import { logActivity } from "@/app/api/_lib/activity";
import { resolveAuthRedirectPath } from "@/app/api/_lib/auth-redirect";

// ─── FIRST SUPER ADMIN BOOTSTRAP (Phase 6) ────────────────────────────────
// Server-controlled, environment-secret-gated, rate-limited, auditable, and
// one-time. It ONLY runs while the database has zero users with the
// `super_admin` enum role. A fresh install therefore behaves safely: an
// operator can bootstrap the first admin without exposing any public path.
//
// Design guarantees:
//   - disabled unless SUPER_ADMIN_BOOTSTRAP_SECRET is set on the server,
//   - constant-time secret comparison (no timing oracle),
//   - DB advisory lock so two concurrent requests cannot create two admins,
//   - audit entry with ip + user id, never the secret,
//   - login session is created only after a secret-validated request,
//   - the secret is never echoed, never logged, never stored.

/** Max length of the bootstrap secret when read from env (defensive). */
const MAX_SECRET_LENGTH = 512;

function secureEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function POST(req: NextRequest) {
  try {
    const secret = process.env.SUPER_ADMIN_BOOTSTRAP_SECRET?.trim() || "";
    if (!secret || secret.length > MAX_SECRET_LENGTH) {
      return NextResponse.json(
        { error: "BOOTSTRAP_DISABLED", message: "راه‌اندازی اولیه مدیر ارشد غیرفعال است" },
        { status: 403 }
      );
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const limit = await consumeRateLimit(
      `super-admin-bootstrap:${ip}`,
      RATE_LIMITS.superAdminBootstrap.max,
      RATE_LIMITS.superAdminBootstrap.windowMs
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

    const body = await req.json().catch(() => ({}));
    const provided = typeof body.secret === "string" ? body.secret : "";
    if (!secureEqual(provided, secret)) {
      return NextResponse.json(
        { error: "INVALID_SECRET", message: "کد راه‌اندازی اولیه نامعتبر است" },
        { status: 403 }
      );
    }

    const phoneRaw = typeof body.phone === "string" ? body.phone : "";
    const firstName = typeof body.firstName === "string" ? body.firstName.trim().slice(0, 100) : "";
    const lastName = typeof body.lastName === "string" ? body.lastName.trim().slice(0, 100) : "";
    const phone = normalizeIranianMobile(phoneRaw);
    if (!phone || !firstName || !lastName) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شماره موبایل، نام و نام خانوادگی معتبر الزامی است" },
        { status: 400 }
      );
    }

    await ensureAuthSchema();

    // One-time + race-safe: the advisory lock is held inside a transaction so
    // concurrent bootstrap attempts resolve to a single winner.
    const created = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('karixo_super_admin_bootstrap'))`);
      const existing = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, "super_admin"))
        .limit(1);
      if (existing.length > 0) return { already: true as const, userId: existing[0].id };

      const now = new Date();
      const id = `usr_sa_${randomUUID()}`;
      const [row] = await tx
        .insert(users)
        .values({
          id,
          phone,
          firstName,
          lastName,
          role: "super_admin",
          isActive: true,
          isVerified: true,
          acceptedTerms: true,
          termsVersion: CURRENT_TERMS_VERSION,
          termsAcceptedAt: now,
          phoneVerifiedAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: users.id, role: users.role, phone: users.phone });
      if (row) return { already: false as const, userId: row.id };
      return { already: true as const, userId: id };
    });

    if (created.already) {
      void logActivity({
        userId: created.userId,
        action: "super_admin_bootstrap_rejected_already_exists",
        entityType: "auth",
        metadata: { ip },
      });
      return NextResponse.json(
        { error: "ALREADY_CONFIGURED", message: "مدیر ارشد از قبل روی سیستم تعریف شده است" },
        { status: 409 }
      );
    }

    // Establish the authoritative HttpOnly session so the operator lands in
    // the Super Admin dashboard immediately after bootstrap.
    const { token, expiresAt } = await createSession({
      userId: created.userId,
      ip,
      userAgent: req.headers.get("user-agent") ?? undefined,
    });

    await logActivity({
      userId: created.userId,
      action: "super_admin_bootstrap_success",
      entityType: "auth",
      metadata: { ip, role: "super_admin" },
    });

    const redirectPath = resolveAuthRedirectPath({ role: "super_admin" });

    const response = NextResponse.json({
      success: true,
      message: "مدیر ارشد با موفقیت راه‌اندازی شد",
      data: {
        user: { id: created.userId, phone, firstName, lastName, role: "super_admin" },
        expiresAt: expiresAt.toISOString(),
        redirectPath,
      },
    });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch (err) {
    console.error(
      "[super-admin/bootstrap] error",
      err instanceof Error ? `${err.name}: ${err.message}` : err
    );
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در راه‌اندازی مدیر ارشد" },
      { status: 500 }
    );
  }
}
