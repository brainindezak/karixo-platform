import type { NextRequest } from "next/server";

/** Same-origin cookie mutation. Server clients need not send Origin. */
export function allowsBrowserMutation(req: NextRequest): boolean {
  if (req.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = req.headers.get("origin");
  if (origin === null || origin === new URL(req.url).origin) return true;
  try { return origin === new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "").origin; }
  catch { return false; }
}
