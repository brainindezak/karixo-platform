// ─── KARIXO WEB AUTHN RELYING PARTY RESOLUTION ─────────────────────────────
// Resolves the WebAuthn origin/rpID from the real server request so the
// browser and the verifier agree on the same site origin. `WEB_AUTHN_ORIGIN`
// is the production override for proxies/edge; when absent the request origin
// (host proven by the browser) is used so localhost and deploy previews work.

import type { NextRequest } from "next/server";
import { resolveRpConfig, type RpConfig } from "@/services/webauthn/webauthn-service";

export function rpConfigForRequest(req: NextRequest): RpConfig {
  const originHeader =
    req.headers.get("x-forwarded-origin")?.trim() ||
    req.headers.get("origin")?.trim();
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host")?.trim();
  const proto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    req.nextUrl.protocol.replace(":", "");
  const fallbackOrigin =
    originHeader ||
    (host ? `${proto}://${host}` : req.nextUrl.origin);
  return resolveRpConfig(fallbackOrigin);
}
