// ─── SPECIALIST ONBOARDING STATE — server-derived flow and UX progress ──────
// `specialist_private_profiles.onboarding_state` remains a UX-only progress
// cache. The authorization facts below come from owned database records and
// are recomputed by `auth-redirect.ts` on every page/API request.
//
// SECURITY CONTRACT
//   A client-writable `step` never authorizes anything. Panel access is based
//   only on an active primary service WITH an active delivery configuration
//   and successful Shahkar + PersonInfo results from the approved live
//   provider (api.ir). The private personnel photo is collected on the same
//   verification page and reviewed by an admin, but it is deliberately NOT
//   an activation prerequisite: the two live inquiries alone confirm the
//   identity and unlock the panel. Legacy card/selfie uploads cannot bypass
//   the new flow.
//
// BACK-COMPAT
//   Older UX rows used `documents` for the final evidence rung. They normalize
//   to `photo`; progress is still re-derived from current database facts, so a
//   stale legacy `complete` value cannot grant access.

/** The registration ladder, in the order the server enforces it. */
export const ONBOARDING_STEPS = ["services", "identity", "photo", "complete"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

const LEGACY_DOCUMENT_STEP = "documents";

export function isOnboardingStep(value: unknown): value is OnboardingStep {
  return typeof value === "string" && (ONBOARDING_STEPS as readonly string[]).includes(value);
}

export interface OnboardingState {
  /** Furthest UX step reached. It is never an authorization input. */
  step: OnboardingStep | null;
  completedSteps: OnboardingStep[];
  serviceSelectedAt: string | null;
  dismissedAt: string | null;
}

export const EMPTY_ONBOARDING_STATE: OnboardingState = {
  step: null,
  completedSteps: [],
  serviceSelectedAt: null,
  dismissedAt: null,
};

function normalizeStep(value: unknown): OnboardingStep | null {
  if (value === LEGACY_DOCUMENT_STEP) return "photo";
  return isOnboardingStep(value) ? value : null;
}

function validIso(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime()) || parsed.getTime() > Date.now() + 60_000) return null;
  return parsed.toISOString();
}

export function normalizeOnboardingState(raw: unknown): OnboardingState {
  if (!raw || typeof raw !== "object") return { ...EMPTY_ONBOARDING_STATE };
  const input = raw as Record<string, unknown>;
  const step = normalizeStep(input.step);
  const completedSteps: OnboardingStep[] = [];
  if (Array.isArray(input.completedSteps)) {
    for (const entry of input.completedSteps) {
      const normalized = normalizeStep(entry);
      if (normalized && !completedSteps.includes(normalized)) completedSteps.push(normalized);
    }
  }
  completedSteps.sort((a, b) => ONBOARDING_STEPS.indexOf(a) - ONBOARDING_STEPS.indexOf(b));
  return {
    step,
    completedSteps,
    serviceSelectedAt: validIso(input.serviceSelectedAt),
    dismissedAt: validIso(input.dismissedAt),
  };
}

export interface OnboardingStatePatch {
  step?: OnboardingStep | null;
  serviceSelectedAt?: string | null;
  dismissedAt?: string | null;
}

export function applyOnboardingPatch(current: OnboardingState, patch: OnboardingStatePatch): OnboardingState {
  const next: OnboardingState = {
    step: current.step,
    completedSteps: [...current.completedSteps],
    serviceSelectedAt: current.serviceSelectedAt,
    dismissedAt: current.dismissedAt,
  };
  if (patch.step !== undefined) {
    if (patch.step === null) {
      next.step = null;
    } else if (isOnboardingStep(patch.step)) {
      const currentRank = next.step ? ONBOARDING_STEPS.indexOf(next.step) : -1;
      const nextRank = ONBOARDING_STEPS.indexOf(patch.step);
      if (nextRank >= currentRank) {
        next.step = patch.step;
        for (let i = 0; i <= nextRank; i++) {
          const step = ONBOARDING_STEPS[i];
          if (!next.completedSteps.includes(step)) next.completedSteps.push(step);
        }
        next.completedSteps.sort((a, b) => ONBOARDING_STEPS.indexOf(a) - ONBOARDING_STEPS.indexOf(b));
      }
    }
  }
  if (patch.serviceSelectedAt !== undefined) {
    next.serviceSelectedAt = validIso(patch.serviceSelectedAt) ?? next.serviceSelectedAt;
  }
  if (patch.dismissedAt !== undefined) {
    next.dismissedAt = validIso(patch.dismissedAt) ?? next.dismissedAt;
  }
  return next;
}

/** Facts are populated only from server-side, owner-bound database reads. */
export interface OnboardingFacts {
  hasClaimedService: boolean;
  /** The active primary service also has an active saved delivery configuration. */
  hasServiceConfiguration: boolean;
  /** Both Shahkar and PersonInfo passed from the explicitly approved live provider. */
  identityVerified: boolean;
  hasSubmittedPersonnelPhoto: boolean;
  /**
   * Latest submitted personnel photo was approved by an authorized reviewer.
   * Informational only — the photo is collected and reviewed on the same
   * verification page, but Shahkar + PersonInfo alone activate the panel.
   */
  personnelPhotoApproved: boolean;
  /** True once the live inquiries have ever verified for this account.
   *  Locks the inquiry-derived name/surname/phone even after evidence expiry. */
  identityEverVerified?: boolean;
}

export function firstIncompleteSpecialistOnboardingPath(
  facts: OnboardingFacts,
): "/specialist/services" | null {
  // Mission 9 (free activity): choosing the primary service, its delivery
  // mode and the essential activity settings is the ENTIRE mandatory
  // onboarding. Identity inquiries, photos, documents and portfolio are
  // optional trust steps in the trust center — they never redirect.
  if (!facts.hasClaimedService || !facts.hasServiceConfiguration) return "/specialist/services";
  return null;
}

export function inferOnboardingState(facts: OnboardingFacts): OnboardingState {
  const complete = firstIncompleteSpecialistOnboardingPath(facts) === null;
  const servicesComplete = facts.hasClaimedService && facts.hasServiceConfiguration;
  const completedSteps: OnboardingStep[] = [];
  if (servicesComplete) completedSteps.push("services");
  if (servicesComplete && facts.identityVerified) completedSteps.push("identity");
  // The photo rung is tracked for UX progress only; it never blocks activation.
  if (servicesComplete && facts.identityVerified && facts.personnelPhotoApproved) completedSteps.push("photo");
  if (complete) completedSteps.push("complete");

  const step: OnboardingStep = !servicesComplete
    ? "services"
    : !facts.identityVerified
      ? "identity"
      : !facts.personnelPhotoApproved
        ? "photo"
        : "complete";
  return {
    step,
    completedSteps,
    serviceSelectedAt: null,
    dismissedAt: null,
  };
}

/**
 * Progress is derived from verified service/configuration, provider, and
 * reviewer facts. Stored JSON preserves only harmless UX timestamps.
 */
export function resolveOnboardingState(
  stored: unknown,
  facts: OnboardingFacts,
): { state: OnboardingState; inferred: boolean } {
  const normalized = normalizeOnboardingState(stored);
  return {
    state: {
      ...inferOnboardingState(facts),
      serviceSelectedAt: normalized.serviceSelectedAt,
      dismissedAt: normalized.dismissedAt,
    },
    inferred: normalized.step === null && normalized.dismissedAt === null,
  };
}
