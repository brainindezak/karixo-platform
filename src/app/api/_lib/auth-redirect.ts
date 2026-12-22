// ─── KARIXO SERVER-SIDE AUTH DESTINATION RESOLVER ───────────────────────────
// Turns a JUST-AUTHENTICATED user row into the authoritative `redirectPath`.
// This is the ONLY place that should answer "where does this user go now?".
//
// It runs AFTER the session row + cookie have been created, and reads role /
// onboarding facts from the database. It never reads localStorage, never
// accepts a client-declared role, and never consults a client timestamp.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import { specialistProfiles } from "@/db/schema";
import { readSpecialistOnboardingFacts } from "@/core/specialist/onboarding-facts";
import { firstIncompleteSpecialistOnboardingPath, type OnboardingFacts } from "@/core/specialist/onboardingState";
import { sanitizeRedirectUrl } from "@/core/security/redirect-url";
import { resolvePostAuthDestination } from "@/core/auth/destination";
import type { Role } from "@/core/auth/rbac";

/** Server-resolved facts used by both login redirects and enforcement gates. */
async function readSpecialistFacts(userId: string): Promise<OnboardingFacts | null> {
  return runWithRlsUserIdentity({ kind: "user", subject: userId }, async () => {
    const [profile] = await db
      .select({ id: specialistProfiles.id })
      .from(specialistProfiles)
      .where(eq(specialistProfiles.userId, userId))
      .limit(1);
    if (!profile) return null;
    return readSpecialistOnboardingFacts(db, profile.id);
  });
}

/**
 * True only when the active primary service has an active delivery setup and
 * both approved API.ir identity checks (Shahkar + PersonInfo) passed. The
 * private personnel photo is collected and admin-reviewed on the same page
 * but never gates activation. UX `onboarding_state` and legacy document rows
 * are never authorization inputs.
 */
export async function resolveSpecialistOnboardingComplete(userId: string): Promise<boolean> {
  const facts = await readSpecialistFacts(userId);
  return Boolean(facts && firstIncompleteSpecialistOnboardingPath(facts) === null);
}

/** First persisted onboarding requirement still missing; dashboard when done. */
export async function resolveSpecialistOnboardingPath(userId: string): Promise<string> {
  const facts = await readSpecialistFacts(userId);
  if (!facts) return "/specialist/services";
  return firstIncompleteSpecialistOnboardingPath(facts) ?? "/specialist/dashboard";
}

export interface AuthDestinationContext {
  role: Role;
  /** Raw `?next=` value from the client request body/query. */
  requestedPath?: string | null;
  /** True when this flow created a brand-new account. */
  isRegistration?: boolean;
  /** For specialists: whether the profile is onboarding-complete. */
  specialistOnboardingComplete?: boolean;
  /** First incomplete onboarding path, resolved from persisted facts. */
  specialistOnboardingPath?: string;
}

/**
 * Resolve and return the authoritative post-auth `redirectPath`.
 *
 * The value is always relative, role-appropriate and open-redirect-safe.
 * Callers MUST already have created the session + set the cookie; this only
 * decides where the browser should go next.
 */
export function resolveAuthRedirectPath(ctx: AuthDestinationContext): string {
  const safeRequested = sanitizeRedirectUrl(ctx.requestedPath);
  return resolvePostAuthDestination({
    role: ctx.role,
    requestedPath: safeRequested,
    isRegistration: ctx.isRegistration,
    specialistOnboardingComplete: ctx.specialistOnboardingComplete,
    specialistOnboardingPath: ctx.specialistOnboardingPath,
  });
}
