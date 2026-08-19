// ─── KARIXO EDGE PROXY ────────────────────────────────────────────────────
// Defense in depth for private pages.
//
// Authorization is, and remains, enforced in two places that this file does
// NOT replace:
//   1. every API route resolves the caller against the database (401), and
//   2. <RouteGuard> checks the real role client-side before rendering.
//
// What this adds is an edge-level bounce for requests that carry no session
// cookie at all. Without it, a logged-out visitor to /admin/dashboard gets a
// 200 and downloads the entire admin bundle before the client guard decides
// to redirect them. That is wasted bandwidth, a slower redirect, and it puts
// privileged page chunks in the caches of people who never had an account.
//
// Deliberately cookie-presence only: this runs on the edge runtime,
// where the pg driver cannot run, so it must not be trusted to decide *who*
// the caller is or *what role* they hold. A forged cookie gets past this file
// and is then rejected by (1) and (2). Never move a real authorization
// decision here.

import { NextRequest, NextResponse } from "next/server";
// Import from the dependency-free module, NOT from `session-manager`: that
// path reaches `@/db` → `pg`, which Turbopack treats as an async external and
// which would make this entry an async module with empty synchronous exports
// (Netlify then fails with "nextHandler is not a function").
import { SESSION_COOKIE } from "@/app/api/_lib/session-cookie";

/** Page prefixes that make no sense without a session. */
const PRIVATE_PREFIXES = [
  "/admin",
  "/super-admin",
  "/moderator",
  "/specialist",
  "/client",
  "/finance",
  "/profile",
  "/chat",
  "/notifications",
  "/requests",
];

export default function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  // API routes must keep returning JSON 401s from their own auth guards —
  // NEVER an HTML redirect to /login. Explicit and first, so a future prefix
  // addition can never accidentally swallow the API namespace.
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const isPrivate = PRIVATE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (!isPrivate) return NextResponse.next();

  // Presence only — validity is decided by the API layer against the DB.
  if (req.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();

  // Preserve the intended destination so login can return the user to it,
  // matching the `?next=` contract RouteGuard already uses.
  const loginUrl = new URL("/login", req.url);
  loginUrl.searchParams.set("next", `${pathname}${search}`);

  const res = NextResponse.redirect(loginUrl);
  // A redirect that depends on a cookie must never be served from a shared cache.
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export const config = {
  // The proxy ONLY runs against the protected page prefixes listed above.
  // Everything else — static assets, public files, the image optimizer, and
  // metadata routes such as /manifest.webmanifest, /robots.txt, /sitemap.xml,
  // /opengraph-image and /twitter-image — never reaches this file, so it can
  // never be 401'd or bounced to /login by the edge layer.
  //
  // API routes are likewise untouched here: they do their own DB-backed
  // authorization and must keep returning JSON 401s rather than an HTML
  // redirect.
  matcher: [
    "/admin/:path*",
    "/super-admin/:path*",
    "/moderator/:path*",
    "/specialist/:path*",
    "/client/:path*",
    "/finance/:path*",
    "/profile/:path*",
    "/chat/:path*",
    "/notifications/:path*",
    "/requests/:path*",
  ],
};
