// ─── SENTRY CLIENT CONFIG (P5 — errors only) ─────────────────────────────
// Browser runtime (error.tsx / global-error.tsx + window errors). Errors
// only: `tracesSampleRate: 0`, no session replay, no PII by default, and the
// same mandatory `beforeSend` scrub as the server. The browser sends events
// to the ingest endpoint allowlisted in the CSP connect-src.

import * as Sentry from "@sentry/nextjs";
import { scrubEvent } from "@/core/observability/scrub";

if (process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN,
    environment:
      process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ||
      process.env.SENTRY_ENVIRONMENT ||
      (process.env.NODE_ENV === "production" ? "production" : "development"),
    tracesSampleRate: 0,
    sendDefaultPii: false,
    beforeSend: (event) => scrubEvent(event),
    // No session replay (would need replay SDK + replay-session CSP sources).
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
  });
}
