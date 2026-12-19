// ─── KARIXO AUTHORITATIVE POST-AUTH DESTINATION ─────────────────────────────
// Pure, server-first module that decides where an authenticated user should be
// taken. This is the SINGLE source of truth for redirect destinations:
//   - the OTP / recovery verify flow returns `redirectPath`
//   - the server-side page guard uses the same role-home + path-allowed table
//
// This module intentionally contains NO React, NO NextRequest, NO DB and NO
// client/global state. The login/register pages must NOT guess the destination
// from `localStorage`/role anymore — they consume the value computed here.

import type { Role } from "./rbac";

/** Home dashboard per role. `guest` only has a login destination. */
export const ROLE_HOME: Record<Role, string> = {
  guest: "/login",
  client: "/client/dashboard",
  moderator: "/moderator",
  support_agent: "/support/desk",
  financial_manager: "/finance",
  specialist: "/specialist/dashboard",
  admin: "/admin/dashboard",
  super_admin: "/super-admin",
};

/** Role(s) allowed to enter a private path. Pure table used by the server
 *  page guard AND by the redirect resolver when a `next` path is presented. */
const PATH_ALLOWED_ROLES: Array<{ prefix: string; roles: Role[]; exact?: boolean }> = [
  { prefix: "/super-admin", roles: ["super_admin"] },
  { prefix: "/moderator", roles: ["moderator", "admin", "super_admin"] },
  { prefix: "/finance", roles: ["financial_manager", "admin", "super_admin"] },
  { prefix: "/support/desk", roles: ["support_agent", "admin", "super_admin"] },
  {
    prefix: "/admin",
    roles: ["moderator", "support_agent", "financial_manager", "admin", "super_admin"],
  },
  { prefix: "/client", roles: ["client", "admin", "super_admin"] },
  { prefix: "/specialist", roles: ["specialist", "admin", "super_admin"] },
  // Generic authenticated surfaces — any session (incl. staff) may enter.
  { prefix: "/profile", roles: ["client", "specialist", "moderator", "support_agent", "financial_manager", "admin", "super_admin"] },
  { prefix: "/chat", roles: ["client", "specialist", "moderator", "support_agent", "financial_manager", "admin", "super_admin"] },
  { prefix: "/support", exact: true, roles: ["client", "specialist", "moderator", "support_agent", "financial_manager", "admin", "super_admin"] },
  { prefix: "/notifications", roles: ["client", "specialist", "moderator", "support_agent", "financial_manager", "admin", "super_admin"] },
  { prefix: "/requests", roles: ["client", "specialist", "moderator", "support_agent", "financial_manager", "admin", "super_admin"] },
];

/** Longest-prefix match (most specific wins) against the role table. */
function allowedRolesForPath(path: string): Role[] | null {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  let best: { prefix: string; roles: Role[] } | null = null;
  for (const entry of PATH_ALLOWED_ROLES) {
    const matches =
      normalized === entry.prefix || (!entry.exact && normalized.startsWith(`${entry.prefix}/`));
    if (
      matches &&
      (best === null || entry.prefix.length > best.prefix.length)
    ) {
      best = entry;
    }
  }
  return best?.roles ?? null;
}

/** True when the (already sanitized, relative-only) path is one this role may
 *  enter. Used to validate a `?next=` value before trusting it. */
export function canRoleAccessPath(role: Role, path: string): boolean {
  const roles = allowedRolesForPath(path);
  if (!roles) return false;
  return roles.includes(role);
}

/** The role's home destination. */
export function homeForRole(role: Role): string {
  return ROLE_HOME[role] ?? "/login";
}

/** The private-path guard list used by the server page guard. */
export function pathGuardFor(role: Role, path: string): boolean {
  return canRoleAccessPath(role, path);
}

export interface PostAuthDestinationInput {
  role: Role;
  /** A `?next=` path already sanitized by `sanitizeRedirectUrl`. */
  requestedPath?: string | null;
  /** True when the flow created a brand-new account. */
  isRegistration?: boolean;
  /** For specialists: whether onboarding is complete/can be skipped. */
  specialistOnboardingComplete?: boolean;
  /** Server-resolved first incomplete step (only services or verification). */
  specialistOnboardingPath?: string;
}

/**
 * Resolve the authoritative post-auth destination.
 *
 * Order of precedence:
 *   1. A role-appropriate `requestedPath` (never an out-of-role path).
 *   2. Registration flow: specialist → services onboarding.
 *   3. Existing incomplete specialist → services onboarding (resume).
 *   4. Role home.
 */
export function resolvePostAuthDestination(input: PostAuthDestinationInput): string {
  const { role, requestedPath } = input;

  // Incomplete specialists cannot use a crafted `next` path to skip onboarding.
  // The step/path comes from server-resolved database facts, never request state.
  if (role === "specialist" && input.specialistOnboardingComplete === false) {
    const path = input.specialistOnboardingPath ?? "/specialist/services";
    return path === "/specialist/services" ? `${path}?onboarding=1` : path;
  }

  // A next-path the caller is allowed to enter. This is where staff who were
  // redirected from a private area return after login.
  if (requestedPath && canRoleAccessPath(role, requestedPath)) {
    return requestedPath;
  }

  // Fresh registration starts with service selection.
  if (input.isRegistration && role === "specialist") {
    return "/specialist/services?onboarding=1";
  }

  return homeForRole(role);
}
