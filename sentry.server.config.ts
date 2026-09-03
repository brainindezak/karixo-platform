// ─── SENTRY SERVER CONFIG (P5 — errors only) ─────────────────────────────
// Server/route-handler runtime. Errors-only: no tracing spans, no session
// replay. PII scrub is mandatory (`scrubEvent` beforeSend) and the SDK never
// sends default PII. If SENTRY_DSN is absent (dev, or DSN not yet configured)
// the SDK is not initialized — `captureException` calls then no-op and the
// app is completely unaffected (observability is out-of-band).

import * as Sentry from "@sentry/nextjs";
import { scrubEvent } from "@/core/observability/scrub";

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment:
      process.env.SENTRY_ENVIRONMENT ||
      (process.env.NODE_ENV === "production" ? "production" : "development"),
    // Errors only (per approved P5 scope): tracing stays off until explicitly
    // enabled after staging validation.
    tracesSampleRate: 0,
    sendDefaultPii: false,
    beforeSend: (event) => scrubEvent(event),
  });
}
