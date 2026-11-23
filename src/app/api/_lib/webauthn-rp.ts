// ─── KARIXO WEB AUTHN RELYING PARTY RESOLUTION ─────────────────────────────
// Resolves the WebAuthn origin/rpID from the one trusted source: the explicit
// operator configuration (WEB_AUTHN_ORIGIN / WEB_AUTHN_RP_ID), falling back
// to the request's own nextUrl.
//
// Deliberately NOT consulted — they are client-suppliable headers a caller
// can set in any request:
//   - x-forwarded-origin  (anything browsing the request would be accepted as origin)
//   - x-forwarded-host    (leads to wrong rpID)
//   - origin              (a direct curl can set it to any string)
//
// The KIV security boundary uses the same rule (see
// src/core/kiv/request-security.ts): the browser-facing listener is the only
// origin signal that is not caller-controlled, or the operator-configured
// WEB_AUTHN_ORIGIN from the environment.

import type { NextRequest } from "next/server";
import { resolveRpConfig, type RpConfig } from "@/services/webauthn/webauthn-service";

export function rpConfigForRequest(req: NextRequest): RpConfig {
  return resolveRpConfig(process.env.WEB_AUTHN_ORIGIN?.trim() || req.nextUrl.origin);
}
