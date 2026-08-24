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
import { consumeRateLimit } from "@/core/security/rate-limit-store";
import { extractIp } from "@/core/utils/userAgent";

export interface RateLimitBudget {
  readonly max: number;
  readonly windowMs: number;
}

function tooManyRequests(retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    {
      error: "RATE_LIMITED",
      message: `تعداد درخواست‌های شما بیش از حد مجاز است. لطفا ${retryAfterSeconds} ثانیه صبر کنید.`,
      retryAfterSeconds,
    },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
  );
}

/**
 * Applies a sliding-window budget to the request (per-instance store).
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
  return tooManyRequests(limit.retryAfterSeconds);
}

/**
 * Distributed-aware variant of {@link enforceRateLimit}: routes the budget
 * through the configured rate-limit store (RATE_LIMIT_PROVIDER — Upstash
 * Redis in serverless production, in-memory locally). Prefer this for
 * security-sensitive budgets (OTP, payments, uploads); it falls back to
 * per-instance limiting if the shared store is unreachable.
 */
export async function enforceSharedRateLimit(
  req: NextRequest,
  scope: string,
  budget: RateLimitBudget,
  subject?: string | null
): Promise<NextResponse | null> {
  const key = `${scope}:${subject || extractIp(req.headers)}`;
  const limit = await consumeRateLimit(key, budget.max, budget.windowMs);

  if (limit.allowed) return null;
  return tooManyRequests(limit.retryAfterSeconds);
}
