import type { NextRequest } from "next/server";

/** Same-origin cookie mutation. Server clients need not send Origin. */
export function allowsBrowserMutation(req: NextRequest): boolean {
  if (req.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = req.headers.get("origin");
  if (origin === null) return true;

  // Secrets invoked with a real fetch in the browser always carry an origin.
  // The current request URL also serves as the same-origin allowlist entry;
  // use the hostname as a fallback so tests that stub nextUrl remain valid.
  const requestUrl = req.url ?? req.nextUrl?.href ?? null;
  if (requestUrl) {
    try {
      if (origin === new URL(requestUrl).origin) return true;
    } catch {}
  }
  try {
    if (origin === new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "").origin) return true;
  } catch {}
  return false;
}
