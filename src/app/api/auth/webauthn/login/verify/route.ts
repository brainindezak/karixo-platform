import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import { consumeRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  consumeWebAuthnChallenge,
  findWebAuthnCredential,
  isWebAuthnBase64UrlId,
  isWebAuthnEligibleRole,
  shouldAcceptWebAuthnCounter,
  toSimpleWebAuthnCredential,
  updateWebAuthnCredentialCounter,
} from "@/services/webauthn/webauthn-service";
import { rpConfigForRequest } from "@/app/api/_lib/webauthn-rp";
import { createSession, sessionCookieOptions, SESSION_COOKIE } from "@/app/api/_lib/session-manager";
import { logActivity } from "@/app/api/_lib/activity";
import { isAccountUsable } from "@/core/security/accountStatus";
import {
  resolveAuthRedirectPath,
  resolveSpecialistOnboardingComplete,
} from "@/app/api/_lib/auth-redirect";

// ─── PASSKEY LOGIN VERIFY (Phase 5) ────────────────────────────────────────
// Verifies a discoverable-credential assertion without leaking which user it
// belongs to. The server:
//   1. looks up the credential by id (revocation respected),
//   2. enforces the account is usable AND still an eligible staff role,
//   3. verifies origin/rpID/challenge/replay via SimpleWebAuthn,
//   4. rejects signature-counter regression unless it is a backed-up
//      multi-device credential,
//   5. creates the authoritative HttpOnly session + redirectPath.

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const limit = await consumeRateLimit(
      `webauthn-login-verify:${ip}`,
      RATE_LIMITS.webauthnVerify.max,
      RATE_LIMITS.webauthnVerify.windowMs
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
    const response = body.response;
    const next = typeof body.next === "string" ? body.next : null;
    if (!response || typeof response.id !== "string" || !isWebAuthnBase64UrlId(response.id) || typeof response.response !== "object") {
      return NextResponse.json(
        { error: "INVALID_CREDENTIAL", message: "ورود با کلید عبور ناموفق بود" },
        { status: 400 }
      );
    }

    const credentialRow = await findWebAuthnCredential(response.id);
    if (!credentialRow) {
      // Generic — do not reveal whether a credential id exists.
      return NextResponse.json(
        { error: "INVALID_CREDENTIAL", message: "ورود با کلید عبور ناموفق بود" },
        { status: 400 }
      );
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, credentialRow.userId))
      .limit(1);
    if (!user || !isAccountUsable(user) || !isWebAuthnEligibleRole(user.role)) {
      return NextResponse.json(
        { error: "INVALID_CREDENTIAL", message: "ورود با کلید عبور ناموفق بود" },
        { status: 400 }
      );
    }

    const rp = rpConfigForRequest(req);
    const verified = await verifyAuthenticationResponse({
      response,
      // Challenge was created unbound (no username). We consume by hash; the
      // credential→user identity check happens above so the assertion belongs
      // to the owner of the supplied credential id.
      expectedChallenge: async (challenge) =>
        !!await consumeWebAuthnChallenge({
          challenge,
          purpose: "login",
        }),
      expectedOrigin: rp.origin,
      expectedRPID: rp.rpID,
      credential: toSimpleWebAuthnCredential(credentialRow),
      requireUserVerification: true,
    });

    if (!verified.verified) {
      return NextResponse.json(
        { error: "INVALID_CREDENTIAL", message: "ورود با کلید عبور ناموفق بود" },
        { status: 400 }
      );
    }

    const { newCounter, credentialBackedUp, credentialDeviceType } = verified.authenticationInfo;

    // Counter regression can indicate a cloned/replayed credential. Backed-up
    // multi-device passkeys are allowed to reset the counter (iCloud/Google
    // sync behaviour) as recommended by WebAuthn guidance.
    if (
      !shouldAcceptWebAuthnCounter(
        newCounter,
        credentialRow.counter,
        credentialRow.deviceType,
        credentialDeviceType,
        credentialBackedUp
      )
    ) {
      return NextResponse.json(
        { error: "INVALID_CREDENTIAL", message: "ورود با کلید عبور ناموفق بود" },
        { status: 400 }
      );
    }

    await updateWebAuthnCredentialCounter(credentialRow.id, newCounter);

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
      action: "login_webauthn",
      entityType: "auth",
      metadata: { role: user.role, credentialId: credentialRow.id.slice(0, 24) },
    });

    const specialistOnboardingComplete =
      user.role === "specialist"
        ? await resolveSpecialistOnboardingComplete(user.id)
        : undefined;
    const redirectPath = resolveAuthRedirectPath({
      role: user.role as never,
      requestedPath: next,
      specialistOnboardingComplete,
    });

    const responseBody = NextResponse.json({
      success: true,
      message: "ورود با کلید عبور موفقیت‌آمیز بود",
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
        redirectPath,
      },
    });
    responseBody.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return responseBody;
  } catch (err) {
    console.error(
      "[webauthn/login/verify] error",
      err instanceof Error ? `${err.name}: ${err.message}` : err
    );
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "خطا در ورود با کلید عبور" },
      { status: 500 }
    );
  }
}
