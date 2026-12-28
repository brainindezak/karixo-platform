import { NextRequest, NextResponse } from "next/server";
import { allowsBrowserMutation } from "@/app/api/_lib/request-origin";
import { normalizeUsername } from "@/core/auth/staff-credentials";
import { consumeRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { safeServiceErrorCode } from "@/core/observability/error-code";
import { extractIp } from "@/core/utils/userAgent";
import { authenticateStaff } from "@/services/auth/staff-auth-service";
import { enrollTotp, getPendingTotpEnrollment, hasTotpEnrollmentState, TotpEnrollmentExistsError, verifyTotpCode } from "@/services/otp/totp";

const MAX_BODY_BYTES = 4 * 1024;
const INVALID = { error: "INVALID_CREDENTIALS", message: "نام کاربری یا رمز عبور نادرست است" };

/**
 * First-factor-only enrollment bootstrap for a newly created super admin.
 * This endpoint never creates a session. The account must still be in the
 * forced-password-change state created by the environment bootstrap.
 */
export async function POST(req: NextRequest) {
  try {
    if (!allowsBrowserMutation(req)) {
      return NextResponse.json({ error: "ORIGIN_FORBIDDEN", message: "origin درخواست مجاز نیست" }, { status: 403 });
    }

    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    }
    let body: Record<string, unknown>;
    try {
      const parsed = raw ? JSON.parse(raw) : {};
      body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    }

    const username = typeof body.username === "string" ? body.username : "";
    const password = typeof body.password === "string" ? body.password : "";
    const step = body.step;
    const token = typeof body.totp === "string" ? body.totp.trim() : "";
    if (!username || !password || (step !== "begin" && step !== "verify")) {
      return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    }

    const ip = extractIp(req.headers) || "unknown";
    const byIp = await consumeRateLimit(
      `super-admin-totp-setup-ip:${ip}`,
      RATE_LIMITS.staffLoginIp.max,
      RATE_LIMITS.staffLoginIp.windowMs,
    );
    const byUser = await consumeRateLimit(
      `super-admin-totp-setup-user:${normalizeUsername(username).slice(0, 64)}`,
      RATE_LIMITS.staffLoginUser.max,
      RATE_LIMITS.staffLoginUser.windowMs,
    );
    const limited = !byIp.allowed ? byIp : !byUser.allowed ? byUser : null;
    if (limited) {
      return NextResponse.json(
        { error: "RATE_LIMITED", message: "تلاش‌های بیش از حد مجاز است" },
        { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } },
      );
    }

    const authenticated = await authenticateStaff({ username, password });
    if (!authenticated.ok) return noStore(INVALID, 401);
    if (authenticated.user.role !== "super_admin" || !authenticated.user.mustChangePassword) {
      return noStore({ error: "FORBIDDEN", message: "راه‌اندازی اولیهٔ TOTP مجاز نیست" }, 403);
    }

    if (step === "begin") {
      const label = `${authenticated.user.firstName ?? ""} ${authenticated.user.lastName ?? ""}`.trim() || authenticated.user.username;
      if (await hasTotpEnrollmentState(authenticated.user.id)) {
        const pending = await getPendingTotpEnrollment(authenticated.user.id, label);
        if (!pending) {
          return noStore({ error: "TOTP_SETUP_EXISTS", message: "TOTP قبلاً فعال شده است" }, 409);
        }
        return noStore({ success: true, data: pending }, 200);
      }
      const enrollment = await enrollTotp(authenticated.user.id, label);
      return noStore({ success: true, data: enrollment }, 200);
    }

    if (!/^\d{6}$/.test(token) || !(await hasTotpEnrollmentState(authenticated.user.id))) {
      return noStore({ error: "TOTP_SETUP_NOT_READY", message: "راه‌اندازی TOTP آمادهٔ تأیید نیست" }, 400);
    }
    if (!(await verifyTotpCode(authenticated.user.id, token))) {
      return noStore({ error: "INVALID_TOTP", message: "کد احراز دومرحله‌ای نامعتبر است" }, 400);
    }
    return noStore({ success: true, data: { enrolled: true } }, 200);
  } catch (err) {
    if (err instanceof TotpEnrollmentExistsError) {
      return noStore({ error: "TOTP_SETUP_EXISTS", message: "راه‌اندازی TOTP قبلاً آغاز شده است" }, 409);
    }
    console.error("[staff/totp/setup] failed", { code: safeServiceErrorCode(err) });
    return noStore({ error: "SERVER_ERROR" }, 500);
  }
}

function noStore(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
