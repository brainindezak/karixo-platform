import { timingSafeEqual } from "crypto";

/**
 * Validates and sanitizes a relative redirect URL to prevent Open Redirect attacks.
 * Rejects external URLs, protocol-relative URLs (//), javascript: or data: URIs.
 */
export function sanitizeRedirectUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();

  // Must start with a single slash, not // or /\
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }

  // Reject anything containing protocol schemes like javascript:, data:, vbscript:, http:, etc.
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(trimmed)) {
    return null;
  }

  // Reject CRLF characters which could lead to HTTP Response Splitting
  if (/[\r\n\0]/g.test(trimmed)) {
    return null;
  }

  return trimmed;
}

/**
 * Timing-safe string comparison to protect against timing attacks on tokens / hashes.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Sanitizes generic user text input by removing dangerous control characters and trimming.
 */
export function sanitizeInput(input: string, maxLength: number = 2000): string {
  if (!input || typeof input !== "string") return "";
  // Strip null bytes and control chars (except standard whitespace / newlines)
  const cleaned = input.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  return cleaned.slice(0, maxLength);
}
