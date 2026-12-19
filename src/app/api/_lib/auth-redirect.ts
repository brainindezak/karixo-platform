// ─── KARIXO SERVER-SIDE AUTH DESTINATION RESOLVER ───────────────────────────
// Turns a JUST-AUTHENTICATED user row into the authoritative `redirectPath`.
// This is the ONLY place that should answer "where does this user go now?".
//
// It runs AFTER the session row + cookie have been created, and reads role /
// onboarding facts from the database. It never reads localStorage, never
// accepts a client-declared role, and never consults a client timestamp.

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import { specialistProfiles, specialistServices, services } from "@/db/schema";
import { activeServiceCategoryChain } from "@/db/catalog";
import { firstIncompleteSpecialistOnboardingPath } from "@/core/specialist/onboardingState";
import { isIdentityApproved } from "@/core/trust/identityStatus";
import { sanitizeRedirectUrl } from "@/core/security/redirect-url";
import { resolvePostAuthDestination } from "@/core/auth/destination";
import type { Role } from "@/core/auth/rbac";

/** Server-resolved facts used by both login redirects and enforcement gates. */
interface SpecialistOnboardingFacts {
  identityApproved: boolean;
  hasClaimedService: boolean;
}

async function readSpecialistOnboardingFacts(userId: string): Promise<SpecialistOnboardingFacts | null> {
  return runWithRlsUserIdentity({ kind: "user", subject: userId }, async () => {
    const [profile] = await db
      .select({ id: specialistProfiles.id, verificationStatus: specialistProfiles.verificationStatus })
      .from(specialistProfiles)
      .where(eq(specialistProfiles.userId, userId))
      .limit(1);
    if (!profile) return null;

    const [claimRow] = await db
      .select({ value: sql<number>`count(*)`.mapWith(Number) })
      .from(specialistServices)
      .innerJoin(services, eq(specialistServices.serviceId, services.id))
      .where(and(
        eq(specialistServices.specialistId, profile.id),
        eq(specialistServices.isActive, true),
        eq(services.isActive, true),
        activeServiceCategoryChain(services.categoryId),
      ));

    return {
      identityApproved: isIdentityApproved(profile.verificationStatus ?? null),
      hasClaimedService: Number(claimRow?.value ?? 0) > 0,
    };
  });
}

/**
 * True when the specialist has an active DB-catalog service and reviewer-approved
 * identity. `onboarding_state` and the document row list are not reinterpreted
 * here: the shared identity writer is authoritative, including legacy approved
 * profiles, and keeping this predicate aligned with capability eligibility
 * prevents verified specialists from being trapped on a redirect loop.
 */
export async function resolveSpecialistOnboardingComplete(userId: string): Promise<boolean> {
  const facts = await readSpecialistOnboardingFacts(userId);
  return Boolean(facts && firstIncompleteSpecialistOnboardingPath(facts) === null);
}

/** First persisted onboarding requirement still missing; dashboard when done. */
export async function resolveSpecialistOnboardingPath(userId: string): Promise<string> {
  const facts = await readSpecialistOnboardingFacts(userId);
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
