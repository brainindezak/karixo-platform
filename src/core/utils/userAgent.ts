// ─── KARIXO USER-AGENT PARSER ─────────────────────────────────────────────
// Lightweight, dependency-free UA parsing for audit forensics.

export interface ParsedUserAgent {
  browser: string;
  os: string;
  raw: string;
}

const BROWSER_RULES: Array<{ test: RegExp; name: string }> = [
  { test: /Edg\//i, name: "Microsoft Edge" },
  { test: /OPR\/|Opera/i, name: "Opera" },
  { test: /Firefox\//i, name: "Firefox" },
  { test: /Chrome\//i, name: "Chrome" },
  { test: /Safari\//i, name: "Safari" },
];

const OS_RULES: Array<{ test: RegExp; name: string }> = [
  { test: /Windows NT 10/i, name: "Windows 10/11" },
  { test: /Windows NT/i, name: "Windows" },
  { test: /iPhone|iPad|iPod/i, name: "iOS" },
  { test: /Android/i, name: "Android" },
  { test: /Mac OS X/i, name: "macOS" },
  { test: /Linux/i, name: "Linux" },
];

export function parseUserAgent(raw: string | null | undefined): ParsedUserAgent {
  const ua = raw || "";
  const browser = BROWSER_RULES.find((r) => r.test.test(ua))?.name || "نامشخص";
  const os = OS_RULES.find((r) => r.test.test(ua))?.name || "نامشخص";
  return { browser, os, raw: ua };
}

/**
 * Extracts the caller IP for rate-limit keys and audit logs.
 *
 * Header trust order:
 *   1. x-nf-client-connection-ip — set by Netlify itself from the TCP
 *      connection; a client cannot spoof it through the edge.
 *   2. x-forwarded-for LAST untrusted hop — the platform appends the real
 *      client IP at the END of the chain, while a client can freely PREPEND
 *      fake entries. Taking the first entry allowed limiter-key spoofing.
 *   3. x-real-ip fallback.
 *
 * Rate limits keyed on this value additionally include the target identity
 * (phone/user), so even a spoofed IP never fully resets a budget.
 */
export function extractIp(headers: Headers): string {
  const netlifyIp = headers.get("x-nf-client-connection-ip");
  if (netlifyIp) return netlifyIp.trim();

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded.split(",").map((h) => h.trim()).filter(Boolean);
    if (hops.length > 0) return hops[hops.length - 1];
  }
  return headers.get("x-real-ip") || "نامشخص";
}
