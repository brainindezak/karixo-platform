// ─── KARIXO API RATE-LIMIT GUARD ──────────────────────────────────────────
// Thin route-level wrapper over the sliding-window limiter in
// `@/core/security/rateLimiter`, so that every rate-limited endpoint returns
// an identical 429 contract instead of hand-rolling the response each time.
//
// Why this exists: the OTP routes already rate-limit, but they each inline the
// IP extraction and the 429 body. Public endpoints that do real work per call
// (the AI agent routes) need the same protection, and duplicating that logic is
// exactly how the two implementations of a security control drift apart.

import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/core/security/rateLimiter";
import { extractIp } from "@/core/utils/userAgent";

export interface RateLimitBudget {
  readonly max: number;
  readonly windowMs: number;
}

/**
 * Applies a sliding-window budget to the request.
 *
 * @param req    the incoming request (used for the caller IP)
 * @param scope  a stable name for the endpoint, e.g. "agent:search"
 * @param budget max hits and window length
 * @param subject optional identity to key on instead of the IP alone —
 *                pass the authenticated user id when there is one, so that a
 *                shared NAT / carrier-grade NAT egress IP cannot starve
 *                unrelated users of their budget.
 *
 * @returns `null` when the request is allowed, otherwise the 429 to return.
 */
export function enforceRateLimit(
  req: NextRequest,
  scope: string,
  budget: RateLimitBudget,
  subject?: string | null
): NextResponse | null {
  const key = `${scope}:${subject || extractIp(req.headers)}`;
  const limit = checkRateLimit(key, budget.max, budget.windowMs);

  if (limit.allowed) return null;

  return NextResponse.json(
    {
      error: "RATE_LIMITED",
      message: `تعداد درخواست‌های شما بیش از حد مجاز است. لطفا ${limit.retryAfterSeconds} ثانیه صبر کنید.`,
      retryAfterSeconds: limit.retryAfterSeconds,
    },
    { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
  );
}
