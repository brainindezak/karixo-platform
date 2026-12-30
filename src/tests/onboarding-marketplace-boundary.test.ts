import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveOnboardingState } from "@/core/specialist/onboardingState";
import { resolvePostAuthDestination } from "@/core/auth/destination";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const noService = {
  hasClaimedService: false,
  hasServiceConfiguration: false,
  identityVerified: true,
  hasSubmittedPersonnelPhoto: true,
  personnelPhotoApproved: true,
};
const selectedOnly = {
  hasClaimedService: true,
  hasServiceConfiguration: true,
  identityVerified: false,
  hasSubmittedPersonnelPhoto: false,
  personnelPhotoApproved: false,
};
const ready = {
  ...selectedOnly,
  identityVerified: true,
  hasSubmittedPersonnelPhoto: true,
  personnelPhotoApproved: true,
};

assert.equal(resolveOnboardingState({ step: "complete" }, noService).state.step, "services",
  "stored complete must not override a missing active service claim");
assert.equal(resolveOnboardingState({ step: "complete" }, selectedOnly).state.step, "identity",
  "stored complete must not override an unapproved identity");
assert.equal(resolveOnboardingState({ step: "services" }, ready).state.step, "complete",
  "legacy/stale stored progress is repaired from real persisted facts");
assert.equal(resolvePostAuthDestination({
  role: "specialist", requestedPath: "/specialist/dashboard", specialistOnboardingComplete: false,
  specialistOnboardingPath: "/specialist/verification",
}), "/specialist/verification", "crafted next cannot bypass onboarding");

const pageGuard = read("src/app/api/_lib/page-guard.ts");
const capabilityGate = read("src/app/api/_lib/capability.ts");
const specialistLayout = read("src/app/specialist/layout.tsx");
const marketLayout = read("src/app/specialists/layout.tsx");
const marketDirectory = read("src/app/specialists/page.tsx");
const directory = read("src/app/api/specialists/route.ts");
const explore = read("src/app/api/explore/specialists/route.ts");
const exploreProfile = read("src/app/api/explore/specialists/[id]/route.ts");
const agentSearch = read("src/app/api/agent/search/route.ts");
const availability = read("src/app/api/specialists/[id]/availability/route.ts");
const search = read("src/app/api/search/route.ts");
const searchService = read("src/services/search/specialistSearch.ts");
const selector = read("src/components/specialist/SpecialtySelector.tsx");
const runtimeDocker = read("Dockerfile");
const fileUpload = read("src/app/api/files/upload/route.ts");
const profileApi = read("src/app/api/specialists/me/route.ts");
const userProfileApi = read("src/app/api/users/profile/route.ts");
const directUpload = read("src/app/api/files/direct/route.ts");
const onboardingApi = read("src/app/api/specialists/me/onboarding/route.ts");
const specialtyApi = read("src/app/api/specialists/me/specialties/route.ts");
const primarySelectionDb = read("src/services/specialist/primary-service-selection.ts");
const avatarBoundaryMigration = read("drizzle/0113_specialist_avatar_publication_boundary.sql");
const bankCardsApi = read("src/app/api/specialists/me/cards/route.ts");
const serviceConfigsApi = read("src/app/api/specialists/me/service-booking-configs/route.ts");

assert.match(specialistLayout, /requireServerPageRole\(ALLOWED\)/,
  "the specialist workspace is protected by a server-side, database-backed role guard before rendering");
assert.match(pageGuard, /resolveSpecialistOnboardingComplete/);
assert.match(pageGuard, /allowedForOnboarding/);
  assert.match(pageGuard, /pathname === "\/specialist\/services"/,
  "the single-primary-service picker is placed on an onboarding-accessible server-guarded page");
assert.doesNotMatch(pageGuard, /pathname === "\/specialist\/profile"/,
  "the picker cannot rely on the profile page, which remains protected until onboarding completes");
assert.match(capabilityGate, /ONBOARDING_REQUIRED/);
assert.match(capabilityGate, /allowDuringOnboarding/);
assert.doesNotMatch(capabilityGate, /new Set\(\[\s*"profile"/);
assert.match(marketDirectory, /requireServerPageRole\(\["client"\]\)/,
  "the authenticated specialists directory page guards itself server-side");
assert.doesNotMatch(marketLayout, /requireServerPageRole/,
  "the specialists layout must not subtree-guard public [id] profiles");
for (const route of [directory, explore, exploreProfile, availability, agentSearch]) {
  assert.match(route, /requireMarketplaceClient/);
}
assert.match(search, /auth\.callerUser\.user\.role === "client"/,
  "global search must not disclose specialist names to other audiences");
assert.match(searchService, /PUBLIC_QUALIFIED_SERVICE_CONDITION/);
assert.match(searchService, /q\.status = 'approved'/);
assert.match(searchService, /svc\.attributes::text ilike/);
assert.match(selector, /جستجو در خدمات فعال کاتالوگ/);
assert.match(selector, /service\.keywords/);
assert.match(selector, /زیرشاخه‌های مرتبط با خدمت اصلی \(اختیاری، چندانتخابی\)/);
assert.doesNotMatch(selector, /removeSpecialty|toggleSpecialty/,
  "the required primary service has no remove/clear control");
assert.match(runtimeDocker, /scripts\/hash-password\.mjs/);
assert.doesNotMatch(fileUpload, /specialistProfilePhotoStaging/,
    "specialist avatar uploads publish immediately (no private review staging lane)");
assert.match(fileUpload, /folder !== "avatar" && folder !== "avatars" && folder !== "profile"/,
  "avatar folders are exempt from the specialist service-ready upload gate");
assert.match(fileUpload, /scan === "unavailable" && \(isProductionRuntime\(\) \|\| hasConfiguredScanner\(\)/);
assert.match(directUpload, /!isProductionRuntime\(\) && !hasConfiguredScanner\(\)/);
assert.match(selector, /selectionError/);
assert.match(selector, /برای جلوگیری از تغییر ناخواسته/);
assert.match(selector, /disabled=\{saving \|\| loadingSelection \|\| selectionError\}/);
assert.doesNotMatch(bankCardsApi, /allowDuringOnboarding: true/);
assert.match(serviceConfigsApi, /requireCapability\(staff\.callerUser, "services", \{ allowDuringOnboarding: true \}\)/,
  "the service-claim/configuration endpoint is the explicit first onboarding write; other capability routes remain gated");
assert.doesNotMatch(directUpload, /intent\.folder === 'avatars' && user\.role === 'specialist'/,
  "direct-upload completion publishes specialist avatars immediately (no private review staging)");
assert.doesNotMatch(directUpload, /chatError\(403, 'PHOTO_REVIEW_REQUIRED'\)/,
  "direct uploads never demand photo review for avatars");
assert.match(userProfileApi, /auth\.callerUser\.user\.role === "specialist"/);
assert.match(onboardingApi, /enterRlsUserIdentity/);
assert.match(specialtyApi, /enterRlsUserIdentity/);
assert.match(primarySelectionDb, /for\("update"\)/,
  "the primary-service replacement locks the owner profile before changing claims");
assert.match(avatarBoundaryMigration, /AS RESTRICTIVE FOR SELECT TO karixo_runtime/);
assert.match(avatarBoundaryMigration, /AS RESTRICTIVE FOR INSERT TO karixo_runtime/);
assert.match(avatarBoundaryMigration, /karixo_rls_is_specialist_account/);
assert.doesNotMatch(profileApi, /error: "PHOTO_REVIEW_REQUIRED"/,
  "specialists/me accepts a validated avatarUrl string (immediate publication)");
assert.match(profileApi, /storedFileIdFromAccessPath\(body\.avatarUrl\)/,
  "specialists/me validates the avatar value with the shared safety rule");
assert.doesNotMatch(userProfileApi, /error: "PHOTO_REVIEW_REQUIRED"/,
  "users/profile no longer rejects direct specialist avatar publishing");

// Public pages must not call the customer-only specialist directory for
// guests or non-client sessions (it returns 401/403 by design).
const explorePageClient = read("src/components/explore/ExplorePageClient.tsx");
const featuredBento = read("src/components/landing/InteractiveBentoShowcase.tsx");
for (const [name, src] of [
  ["ExplorePageClient", explorePageClient],
  ["InteractiveBentoShowcase", featuredBento],
] as const) {
  assert.match(src, /isLoading: sessionLoading/, `${name} must wait for the session before fetching`);
  assert.match(src, /user\?\.role === "client"/, `${name} must gate customer-only specialist fetches to client sessions`);
  assert.match(src, /sessionLoading \|\| !isClient/, `${name} must skip the specialist fetch for guests and non-clients`);
}

console.log("Onboarding, marketplace, media privacy, ClamAV and customer-boundary contracts passed.");
