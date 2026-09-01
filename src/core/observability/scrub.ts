// ─── KARIXO OBSERVABILITY PII SCRUB (P5) ─────────────────────────────────
// Sentry payloads must never carry personal data: phones, emails and IPs are
// personal data under Iranian privacy expectations and GDPR-style care. Every
// event that leaves the app passes through `scrubEvent` (wired as the Sentry
// `beforeSend` hook) AND every value logged by loggerService is scrubbed at
// ingest. `sendDefaultPii` stays false so the SDK does not attach device/ip
// by default either.
//
// The scrubber is pure and dependency-light so it can run in any runtime
// (server, edge, client) and be unit-tested without a database.

import { maskMobile } from "@/services/otp/otp-phone";

/** Iranian mobile in any common form (with/without +98 / 0098 / leading 0). */
const PHONE_RE =
  /(\+98|0098|98|0)?9\d{9}/g;
/** Bare 11-digit 0-prefixed number not already caught by PHONE_RE. */
const PHONE_RE_BARE = /(?<!\d)0\d{10}(?!\d)/g;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

/** Masks an Iranian phone the same way the OTP layer does (0912***67). */
export function maskPhone(value: string): string {
  return maskMobile(value.replace(/[^\d+]/g, ""));
}

/** Scrubs a single string: phones, emails, IPv4 addresses. */
export function scrubString(input: string): string {
  return input
    .replace(PHONE_RE, (m) => maskPhone(m))
    .replace(PHONE_RE_BARE, (m) => maskPhone(m))
    .replace(EMAIL_RE, "***@***")
    .replace(IPV4_RE, "***.***.***.***");
}

/**
 * Deep-scrubs a value: string leaves are scrubbed; object/array shapes are
 * preserved (used for `extra`, `contexts`, `user`, tags, breadcrumbs…).
 */
export function scrubValue(value: unknown): unknown {
  if (typeof value === "string") return scrubString(value);
  if (Array.isArray(value)) return value.map((v) => scrubValue(v));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = scrubValue(val);
    }
    return out;
  }
  return value;
}

/**
 * Sentry `beforeSend` hook: scrubs every PII-bearing part of a captured
 * event. Works on the plain-JSON Sentry event shape without depending on SDK
 * internals. Mutates and returns the SAME event (never drops it —
 * observability is out-of-band, but PII removal is mandatory). Generic so it
 * satisfies Sentry's `ErrorEvent` typing at the call site without coupling
 * this module to the SDK.
 */
export function scrubEvent<T extends object>(event: T): T {
  const e = event as unknown as Record<string, unknown>;
  if (typeof e.message === "string") {
    e.message = scrubString(e.message);
  }
  if (typeof e.extra === "object" && e.extra !== null) {
    e.extra = scrubValue(e.extra) as Record<string, unknown>;
  }
  if (e.exception && typeof e.exception === "object") {
    const values = Array.isArray((e.exception as { values?: unknown }).values)
      ? ((e.exception as { values: unknown[] }).values as Array<Record<string, unknown>>)
      : [];
    for (const v of values) {
      if (typeof v.value === "string") v.value = scrubString(v.value);
      if (typeof v.type === "string") v.type = scrubString(v.type);
      const stack = v.stacktrace as { frames?: Array<Record<string, unknown>> } | undefined;
      if (stack?.frames) {
        for (const frame of stack.frames) {
          if (typeof frame.filename === "string") frame.filename = scrubString(frame.filename);
          if (typeof frame.function === "string") frame.function = scrubString(frame.function);
          if (typeof frame.context_line === "string") frame.context_line = scrubString(frame.context_line);
        }
      }
    }
  }
  if (typeof e.user === "object" && e.user !== null) {
    const user = e.user as Record<string, unknown>;
    if (typeof user.ip_address === "string") user.ip_address = scrubString(user.ip_address);
    if (typeof user.email === "string") user.email = scrubString(user.email);
    if (typeof user.phone === "string") user.phone = scrubString(user.phone);
    if (typeof user.username === "string") user.username = scrubString(user.username);
  }
  const contexts = e.contexts as Record<string, unknown> | undefined;
  if (contexts && typeof contexts === "object") {
    const request = contexts.request as Record<string, unknown> | undefined;
    if (request) {
      if (typeof request.headers === "object" && request.headers !== null) {
        request.headers = scrubValue(request.headers);
      }
      const url = request.url as string | undefined;
      if (typeof url === "string") request.url = scrubString(url);
      if (typeof request.query_string === "string") request.query_string = scrubString(request.query_string);
    }
    const device = contexts.device as Record<string, unknown> | undefined;
    if (device) {
      if (typeof device.ip_address === "string") device.ip_address = scrubString(device.ip_address);
    }
  }
  // Sweep the whole event one last time for anything we missed (breadcrumbs,
  // custom tags, module metadata) — preserves structure, removes PII.
  return scrubValue(e) as unknown as T;
}
