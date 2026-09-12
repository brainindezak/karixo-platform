// ─── KARIXO SERVER-SIDE PAGE AUTH GUARD ────────────────────────────────────
// Real authorization for private App-Router pages. Unlike `RouteGuard.tsx`
// (client-only UI guard), this runs in the server layout and:
//
//   1. reads the HttpOnly session cookie (never localStorage),
//   2. resolves it against the sessions table (never trusts cookie presence),
//   3. redirects guests to /login,
//   4. redirects logged-in-but-wrong-role users to their role home,
//   5. only then renders the protected UI.
//
// The existing `RouteGuard` remains as a client-side defense-in-depth layer.
// This is the layer that makes manual URL entry non-authoritative; `proxy.ts`
// stays the fastest cookie-presence bounce but must never be the security gate.
//
// Server-only: imports `@/db` (via session-manager) and Next server APIs.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { validateSession, SESSION_COOKIE } from "./session-manager";
import { resolvePermissionsForUser } from "./authorization";
import { homeForRole } from "@/core/auth/destination";
import type { Role } from "@/core/auth/rbac";

export interface AuthorizedPageUser {
  id: string;
  role: Role;
}

/**
 * Require the current server request to have an authenticated session whose
 * role is in `allow`. Redirects instead of rendering when the check fails.
 *
 * Returns the server-resolved identity so a layout can use it if needed.
 */
export async function requireServerPageRole(allow: Role[]): Promise<AuthorizedPageUser> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    // The edge proxy normally captures `?next=` before this runs. This branch
    // is the DB-backed fallback when a request reaches the server component.
    redirect("/login");
  }

  const sessionUser = await validateSession(token);
  if (!sessionUser) {
    redirect("/login");
  }

  const role = sessionUser.role as Role;
  if (!allow.includes(role)) {
    redirect(homeForRole(role));
  }

  return { id: sessionUser.id, role };
}

/** Any authenticated user (all roles except guest). */
export const ANY_AUTHENTICATED_ROLES: Role[] = [
  "client",
  "specialist",
  "moderator",
  "support_agent",
  "financial_manager",
  "admin",
  "super_admin",
];

/**
 * Require the caller to hold at least one of `permissionKeys` (or the "*"
 * wildcard). Uses the SAME DB permission resolver as the API routes, so a page
 * can never grant what the API would reject. Redirects to the role home when
 * the permission is absent.
 */
export async function requireServerPagePermission(
  permissionKeys: string[]
): Promise<AuthorizedPageUser> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) redirect("/login");

  const sessionUser = await validateSession(token);
  if (!sessionUser) redirect("/login");

  const [user] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .limit(1);
  if (!user) redirect("/login");

  const role = user.role as Role;
  const permissions = await resolvePermissionsForUser(user);
  const allowed =
    permissions.includes("*") ||
    permissionKeys.some((k) => permissions.includes(k));
  if (!allowed) redirect(homeForRole(role));

  return { id: user.id, role };
}
