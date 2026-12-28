// ─── KARIXO SERVER-SIDE PAGE AUTH GUARD ────────────────────────────────────
// Real authorization for private App-Router pages. Unlike `RouteGuard.tsx`
// (client-only UI guard), this runs in the server layout and:
//
//   1. reads the HttpOnly session cookie (never localStorage),
//   2. resolves it against the sessions table (never trusts cookie presence),
//   3. redirects guests to the login ENTRY that owns this area (never a shared
//      catch-all), preserving `?next=`,
//   4. redirects logged-in-but-wrong-role users to their role home,
//   5. only then renders the protected UI.
//
// The existing `RouteGuard` remains as a client-side defense-in-depth layer.
// This is the layer that makes manual URL entry non-authoritative; `proxy.ts`
// stays the fastest cookie-presence bounce but must never be the security gate.
//
// Server-only: imports `@/db` (via session-manager) and Next server APIs.

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { validateSessionAccount, SESSION_COOKIE } from "./session-manager";
import { resolvePermissionsForUser } from "./authorization";
import { isStaffRole } from "@/core/security/accountStatus";
import { homeForRole } from "@/core/auth/destination";
import { authEntry, type AuthEntryKey } from "@/core/auth/entries";
import { sanitizeRedirectUrl } from "@/core/security/redirect-url";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import type { Role } from "@/core/auth/rbac";
import {
  resolveSpecialistOnboardingComplete,
  resolveSpecialistOnboardingPath,
} from "@/app/api/_lib/auth-redirect";
import {
  COMMISSION_PAYMENT_PATH,
  isCommissionLockExemptPage,
  specialistHasCommissionDue,
} from "@/app/api/_lib/commission-lock";

/** Where a staff member goes to replace a password the platform issued. */
export const PASSWORD_CHANGE_PATH = "/admin/account/password";

export interface AuthorizedPageUser {
  id: string;
  role: Role;
}

/**
 * Bounce to the login screen of the entry that owns the current area.
 *
 * The intended path is forwarded by `proxy.ts` in `x-karixo-path` for
 * cookie-bearing requests, so a session that expired or was revoked
 * server-side still returns the user to where they were going after they
 * log back in. The value is sanitized to a relative path before it is
 * echoed into the redirect — it is never trusted as a destination on its own.
 */
async function entryLoginUrl(entryKey: AuthEntryKey): Promise<string> {
  const entry = authEntry(entryKey);
  const requestHeaders = await headers();
  const intended = sanitizeRedirectUrl(requestHeaders.get("x-karixo-path"));

  return intended
    ? `${entry.path}?next=${encodeURIComponent(intended)}`
    : entry.path;
}

/**
 * Require the current server request to have an authenticated session whose
 * role is in `allow`. Redirects instead of rendering when the check fails.
 *
 * `entry` names the login screen that owns this area (defaults to the public
 * entry) so guests are never sent to a login screen for a different audience.
 *
 * Returns the server-resolved identity so a layout can use it if needed.
 */
export async function requireServerPageRole(
  allow: Role[],
  entry: AuthEntryKey = "public",
  options: { allowPendingPasswordChange?: boolean } = {}
): Promise<AuthorizedPageUser> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    // The edge proxy normally captures `?next=` before this runs. This branch
    // is the DB-backed fallback when a request reaches the server component.
    redirect(await entryLoginUrl(entry));
  }

  const account = await validateSessionAccount(token);
  if (!account) {
    redirect(await entryLoginUrl(entry));
  }

  const role = account.role as Role;
  if (!allow.includes(role)) {
    redirect(homeForRole(role));
  }

  if (role === "specialist") {
    const complete = await resolveSpecialistOnboardingComplete(account.id);
    if (!complete) {
      const requestHeaders = await headers();
      const forwardedPath = requestHeaders.get("x-karixo-path") ?? "";
      let pathname = "";
      try { pathname = new URL(forwardedPath, "https://karixo.invalid").pathname; } catch { /* fail closed below */ }
      const nextOnboardingPath = await resolveSpecialistOnboardingPath(account.id);
      // Mission 9: the ONLY mandatory onboarding step is the service setup
      // page. Verification/trust pages are optional trust surfaces inside
      // the trust center and stay reachable; everything else opens as soon
      // as the service is configured.
      const allowedForOnboarding =
        pathname === COMMISSION_PAYMENT_PATH || pathname.startsWith(`${COMMISSION_PAYMENT_PATH}/`) ||
        pathname === "/specialist/services" || pathname.startsWith("/specialist/services/") ||
        pathname === "/specialist/verification" || pathname.startsWith("/specialist/verification/") ||
        pathname === "/specialist/qualifications" || pathname.startsWith("/specialist/qualifications/") ||
        pathname === "/specialist/trust" || pathname.startsWith("/specialist/trust/") ||
        pathname === "/support" || pathname.startsWith("/support/") ||
        pathname === "/notifications" || pathname.startsWith("/notifications/");
      if (!allowedForOnboarding) {
        redirect(nextOnboardingPath);
      }
    }
    // The commission lock's PAGE layer is enforced site-wide from the root
    // layout (enforceSpecialistCommissionPageLock), which runs before this
    // layout guard — a locked specialist never reaches this far on any
    // non-payment page.
  }

  // A password issued by a super admin (or expired by policy) must be replaced
  // before the panel is usable. This is the server-side enforcement of
  // `users.must_change_password`; the login response only *points* here, it
  // does not enforce anything on its own. The signed session bootstrap returns
  // the authoritative account row, so this check does not depend on a direct
  // RLS-protected `users` query (which would silently return no rows outside
  // the verified identity scope).
  // Only organizational accounts can carry a platform-issued password; public
  // accounts never do.
  if (!options.allowPendingPasswordChange && isStaffRole(role) && account.mustChangePassword) {
    redirect(PASSWORD_CHANGE_PATH);
  }

  return { id: account.id, role };
}

/**
 * Site-wide commission lock (page layer), enforced from the root layout so
 * it covers EVERY page — private areas and public pages alike. A logged-in
 * specialist with an unpaid issued commission invoice can reach ONLY the
 * commission payment page; every other navigation (direct URL entry,
 * re-login after logout, a stale session, another device) redirects there.
 * The lock is derived from PostgreSQL on each request, so it survives
 * logout/login and lifts the moment the verified payment marks the invoice
 * paid. API routes never render layouts and keep their own guard (423 in
 * the caller slice) with its narrow exemptions.
 */
export async function enforceSpecialistCommissionPageLock(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return;

  const account = await validateSessionAccount(token);
  if (!account || (account.role as Role) !== "specialist") return;

  const requestHeaders = await headers();
  const pathname = (() => {
    try { return new URL(requestHeaders.get("x-karixo-path") ?? "", "https://karixo.invalid").pathname; }
    catch { return ""; }
  })();
  if (isCommissionLockExemptPage(pathname)) return;

  let due = false;
  try {
    due = await specialistHasCommissionDue(account.id);
  } catch (error) {
    // Fail open on a transient DB error rather than bricking every public
    // page for logged-in users; the lock re-derives on the next request and
    // the API layer still enforces 423 for protected calls.
    console.error("[commission-lock] page check failed", error);
    return;
  }
  if (due) redirect(COMMISSION_PAYMENT_PATH);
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
  permissionKeys: string[],
  entry: AuthEntryKey = "public"
): Promise<AuthorizedPageUser> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) redirect(await entryLoginUrl(entry));

  const account = await validateSessionAccount(token);
  if (!account) redirect(await entryLoginUrl(entry));

  const role = account.role as Role;
  // `user_roles` is RLS-protected. Bind the verified session identity for the
  // permission lookup; the previous direct `users` re-query ran without a
  // usable identity scope under the pool adapter and redirected legitimate
  // staff to the login screen.
  const permissions = await runWithRlsUserIdentity(
    { kind: "user", subject: account.id },
    () => resolvePermissionsForUser({ id: account.id, role }),
  );
  const allowed =
    permissions.includes("*") ||
    permissionKeys.some((k) => permissions.includes(k));
  if (!allowed) redirect(homeForRole(role));

  return { id: account.id, role };
}
