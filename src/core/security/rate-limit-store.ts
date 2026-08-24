// ─── KARIXO RATE-LIMIT STORE ABSTRACTION ───────────────────────────────────
// Provider seam for rate limiting. Serverless production runs many isolated
// instances, so an in-memory Map is per-instance protection only. This module
// lets a shared store (Upstash Redis REST) back the same budget across all
// instances without changing any route code.
//
// Selection (RATE_LIMIT_PROVIDER):
//   - "memory"  (default) — per-instance sliding window; correct for local
//     dev and still a meaningful brake per serverless instance.
//   - "upstash" — fixed-window counters in Upstash Redis over REST
//     (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN). Atomic
//     INCR + PEXPIRE pipeline; no SDK dependency.
//
// Failure policy: if the shared store is unreachable, the limiter FAILS OPEN
// to the in-memory window (never letting an outage of the rate-limit backend
// take down authentication) and logs loudly. Security-critical budgets still
// get per-instance enforcement in that case.

import { checkRateLimit, type RateLimitResult } from "./rateLimiter";

export interface RateLimitStore {
  readonly name: string;
  /** Consumes one hit for `key`; reports whether the budget allows it. */
  consume(key: string, maxHits: number, windowMs: number): Promise<RateLimitResult>;
}

// ── In-memory (delegates to the existing sliding-window limiter) ──────────
class MemoryRateLimitStore implements RateLimitStore {
  readonly name = "memory";
  async consume(key: string, maxHits: number, windowMs: number): Promise<RateLimitResult> {
    return checkRateLimit(key, maxHits, windowMs);
  }
}

// ── Upstash Redis over REST (fixed window) ─────────────────────────────────
class UpstashRateLimitStore implements RateLimitStore {
  readonly name = "upstash";
  private url: string;
  private token: string;
  private fallback = new MemoryRateLimitStore();

  constructor() {
    this.url = (process.env.UPSTASH_REDIS_REST_URL || "").trim().replace(/\/+$/, "");
    this.token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
    if (!this.url || !this.token) {
      console.error(
        "[rate-limit] RATE_LIMIT_PROVIDER=upstash but UPSTASH_REDIS_REST_URL/TOKEN are missing — falling back to per-instance memory limits"
      );
    }
  }

  async consume(key: string, maxHits: number, windowMs: number): Promise<RateLimitResult> {
    if (!this.url || !this.token) return this.fallback.consume(key, maxHits, windowMs);

    // Fixed window: one counter per (key, window index). INCR is atomic in
    // Redis, so concurrent instances share one accurate budget.
    const windowIndex = Math.floor(Date.now() / windowMs);
    const redisKey = `rl:${key}:${windowIndex}`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${this.url}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", redisKey],
          ["PEXPIRE", redisKey, String(windowMs)],
        ]),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) throw new Error(`upstash ${res.status}`);
      const data = (await res.json()) as Array<{ result?: number }>;
      const count = Number(data?.[0]?.result ?? 0);
      if (!Number.isFinite(count) || count <= 0) throw new Error("upstash bad response");

      if (count > maxHits) {
        const msLeft = (windowIndex + 1) * windowMs - Date.now();
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil(msLeft / 1000)),
        };
      }
      return { allowed: true, remaining: maxHits - count, retryAfterSeconds: 0 };
    } catch (err) {
      console.error(
        "[rate-limit] shared store unavailable — using per-instance fallback:",
        err instanceof Error ? err.message : err
      );
      return this.fallback.consume(key, maxHits, windowMs);
    }
  }
}

let store: RateLimitStore | null = null;

/** Resolves the configured rate-limit store (cached per instance). */
export function getRateLimitStore(): RateLimitStore {
  if (!store) {
    const configured = (process.env.RATE_LIMIT_PROVIDER || "memory").trim().toLowerCase();
    store = configured === "upstash" ? new UpstashRateLimitStore() : new MemoryRateLimitStore();
  }
  return store;
}

/** Test seam. */
export function setRateLimitStoreForTesting(s: RateLimitStore | null): void {
  store = s;
}

/** Async budget check through the configured store. */
export async function consumeRateLimit(
  key: string,
  maxHits: number,
  windowMs: number
): Promise<RateLimitResult> {
  return getRateLimitStore().consume(key, maxHits, windowMs);
}
