import type { NextRequest } from "next/server";

/** KIV writes are browser-originated only; reject absent, opaque or cross-origin Origin headers. */
export function isSameOriginKivMutation(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") return false;
  try {
    const parsed = new URL(origin);
    // Next can construct nextUrl from the listener (e.g. private container
    // port) rather than the public ingress. Use the operator-configured
    // browser origin, not caller-provided Host or Forwarded headers.
    const configured = process.env.WEB_AUTHN_ORIGIN?.trim();
    const expected = configured ? new URL(configured) : req.nextUrl;
    if (configured && (configured !== expected.origin || (expected.protocol !== "https:" &&
        !(expected.protocol === "http:" && ["localhost","127.0.0.1","[::1]"].includes(expected.hostname))))) return false;
    if (origin !== parsed.origin || parsed.origin !== expected.origin) return false;
    const fetchSite = req.headers.get("sec-fetch-site");
    return !fetchSite || fetchSite === "same-origin";
  } catch {
    return false;
  }
}
