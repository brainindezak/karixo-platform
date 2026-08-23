// ─── KARIXO RATE LIMITER ──────────────────────────────────────────────────
// In-memory sliding-window limiter for OTP and sensitive endpoints.
//
// NOTE: This is an in-memory limiter that resets on serverless cold starts.
// For production at scale, consider Upstash Redis or Cloudflare Rate Limiting.
// The current implementation provides per-instance protection which is
// sufficient for the initial launch scale.

interface WindowEntry {
  timestamps: number[];
  lastAccessed: number;
}

const buckets = new Map<string, WindowEntry>();
let operationCount = 0;

function pruneExpiredBuckets(now: number): void {
  const maxAge = 600_000; // 10 minutes
  for (const [key, entry] of buckets.entries()) {
    if (now - entry.lastAccessed > maxAge || entry.timestamps.length === 0) {
      buckets.delete(key);
    }
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Checks and records a request hit for the given key.
 * @param key unique identifier (e.g. phone number or IP)
 * @param maxHits maximum allowed hits within the window
 * @param windowMs window length in milliseconds
 */
export function checkRateLimit(
  key: string,
  maxHits: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  operationCount++;
  if (operationCount % 100 === 0) {
    pruneExpiredBuckets(now);
  }

  const entry = buckets.get(key) || { timestamps: [], lastAccessed: now };
  entry.lastAccessed = now;

  // Drop timestamps outside the current window.
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);

  if (entry.timestamps.length >= maxHits) {
    const oldest = entry.timestamps[0];
    const retryAfterSeconds = Math.ceil((oldest + windowMs - now) / 1000);
    buckets.set(key, entry);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  entry.timestamps.push(now);
  buckets.set(key, entry);

  return {
    allowed: true,
    remaining: maxHits - entry.timestamps.length,
    retryAfterSeconds: 0,
  };
}

export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

export const RATE_LIMITS = {
  otpRequest: { max: 3, windowMs: 120_000 },
  otpVerify: { max: 5, windowMs: 120_000 },
  login: { max: 5, windowMs: 300_000 },
  // Public AI endpoints: reachable without a session by design (pre-signup
  // discovery), but each call runs real matching/generation work, so an
  // anonymous caller must not be able to loop on them without a ceiling.
  agentSearch: { max: 20, windowMs: 60_000 },
  agentSupport: { max: 15, windowMs: 60_000 },
  // Financial operations — per-user, not per-IP
  paymentCreate: { max: 10, windowMs: 3_600_000 }, // 10 per hour
  paymentVerify: { max: 10, windowMs: 3_600_000 }, // 10 per hour
  refundRequest: { max: 5, windowMs: 3_600_000 }, // 5 per hour
  // Content creation — per-user
  requestCreate: { max: 20, windowMs: 3_600_000 }, // 20 per hour
  offerCreate: { max: 30, windowMs: 3_600_000 }, // 30 per hour
  reviewCreate: { max: 10, windowMs: 3_600_000 }, // 10 per hour
  messageSend: { max: 100, windowMs: 3_600_000 }, // 100 per hour
  fileUpload: { max: 30, windowMs: 3_600_000 }, // 30 per hour
  // Public browsing — per-IP
  search: { max: 60, windowMs: 60_000 }, // 60 per minute
  specialistsList: { max: 60, windowMs: 60_000 }, // 60 per minute
} as const;
