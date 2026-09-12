import { NextRequest, NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { consumeRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import {
  createWebAuthnChallenge,
  webAuthnChallengeBytes,
  WEB_AUTHN_CHALLENGE_TTL_MS,
} from "@/services/webauthn/webauthn-service";
import { rpConfigForRequest } from "@/app/api/_lib/webauthn-rp";

// ─── PASSKEY LOGIN OPTIONS (Phase 5) ───────────────────────────────────────
// Unauthenticated. Issues a discoverable-credential authentication challenge
// WITHOUT requiring a phone. The challenge is unbound because the server does
// not know which passkey the user owns; it is bound on verify by looking up
// the credential id from the assertion.

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = await consumeRateLimit(
    `webauthn-login-options:${ip}`,
    RATE_LIMITS.webauthnLoginOptions.max,
    RATE_LIMITS.webauthnLoginOptions.windowMs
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

  try {
    const rp = rpConfigForRequest(req);
    const challenge = await createWebAuthnChallenge({ purpose: "login" });

    const options = await generateAuthenticationOptions({
      rpID: rp.rpID,
      challenge: webAuthnChallengeBytes(challenge),
      timeout: WEB_AUTHN_CHALLENGE_TTL_MS,
      userVerification: "required",
    });

    return NextResponse.json({
      success: true,
      message: "آماده ورود با کلید عبور",
      data: { options, rpID: rp.rpID },
    });
  } catch (err) {
    console.error(
      "[webauthn/login/options] error",
      err instanceof Error ? `${err.name}: ${err.message}` : err
    );
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در آماده‌سازی ورود با کلید عبور" },
      { status: 500 }
    );
  }
}
