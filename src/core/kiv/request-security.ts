import type { NextRequest } from "next/server";

/** KIV writes are browser-originated only; reject absent, opaque or cross-origin Origin headers. */
export function isSameOriginKivMutation(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") return false;
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== req.nextUrl.origin) return false;
    const fetchSite = req.headers.get("sec-fetch-site");
    return !fetchSite || fetchSite === "same-origin";
  } catch {
    return false;
  }
}
