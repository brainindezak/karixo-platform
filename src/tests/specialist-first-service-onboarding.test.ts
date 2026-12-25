import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  firstIncompleteSpecialistOnboardingPath,
  resolveOnboardingState,
} from "@/core/specialist/onboardingState";
import {
  flattenSpecialistServiceCatalog,
  type CatalogCategoryNode,
} from "@/core/specialist/serviceCatalog";
import { projectPublicCatalogTree } from "@/core/catalog/publicProjection";
import type { CatalogTree } from "@/db/catalog";

const read = (path: string) => readFileSync(path, "utf8");
const configRoute = read("src/app/api/specialists/me/service-booking-configs/route.ts");
const page = read("src/app/specialist/services/page.tsx");
const specialtyPage = read("src/components/specialist/SpecialtySelector.tsx");
const specialtyRoute = read("src/app/api/specialists/me/specialties/route.ts");
const profilePage = read("src/app/specialist/profile/page.tsx");
const selectionDb = read("src/services/specialist/primary-service-selection.ts");
const capabilityGate = read("src/app/api/_lib/capability.ts");

test("a new specialist saves exactly one primary service and optional subcategories", () => {
  const beforeSelection = resolveOnboardingState({ step: "complete" }, {
    hasClaimedService: false,
    hasServiceConfiguration: false,
    identityVerified: false,
    hasSubmittedPersonnelPhoto: false,
    personnelPhotoApproved: false,
  });
  assert.equal(beforeSelection.state.step, "services");

  assert.match(page, /fetch\("\/api\/specialists\/me\/service-booking-configs",\s*\{\s*\n\s*method:\s*"POST"/,
    "the delivery configuration uses the owner-bound DB endpoint");
  assert.match(page, /serviceId:\s*primaryService\.serviceId/,
    "delivery settings are addressed only to the persisted primary service");
  assert.match(page, /subcategoryIds:\s*primaryService\.subcategoryIds/,
    "the optional subcategory tags remain attached to the selected service");
  assert.match(page, /<SpecialtySelector[\s\S]*?onSaved=\{handlePrimarySelectionSaved\}/,
    "the onboarding-accessible page receives the persisted single-primary selection");
  assert.match(page, /انتخاب یک خدمت اصلی/);
  assert.match(page, /زیرشاخهٔ مرتبط[\s\S]*خالی بودن زیرشاخه‌ها مانع ذخیره یا ادامهٔ ثبت‌نام نمی‌شود/);
  assert.match(page, /روش ارائه، قیمت و محدودهٔ زیر فقط برای/,
    "delivery capabilities are scoped to the primary service");
  assert.match(specialtyPage, /جستجو در خدمات فعال کاتالوگ/);
  assert.match(specialtyPage, /service\.keywords/,
    "catalog search retains the active service keywords");
  assert.doesNotMatch(specialtyPage, /\.slice\(\s*0\s*,\s*60\s*\)/,
    "global search does not hide active services beyond an arbitrary 60-result cap");
  assert.match(specialtyPage, /globalSearchResults\.length\.toLocaleString\("fa-IR"\)/,
    "the picker reports how many active services matched the query");
  assert.match(specialtyPage, /زیرشاخه‌های مرتبط با خدمت اصلی \(اختیاری، چندانتخابی\)/);
  assert.match(specialtyPage, /body:\s*JSON\.stringify\(\{ serviceId, subcategoryIds \}\)/);
  assert.match(specialtyPage, /تغییر خدمت اصلی/);
  assert.match(specialtyPage, /selectionCallbacks = useRef/,
    "parent callback identity changes do not refetch the required selection in a loop");
  assert.match(specialtyPage, /The request may have committed[\s\S]*await loadSelection\(\)/,
    "a lost response reloads the canonical selection instead of showing stale state");
  assert.match(profilePage, /const loadProfile = useCallback/,
    "the profile refresh passed to the selector is referentially stable");
  assert.doesNotMatch(specialtyPage, /removeSpecialty|toggleSpecialty/,
    "the selector cannot clear the required primary service");

  assert.match(specialtyRoute, /parsePrimaryServiceSelectionPayload/);
  assert.match(specialtyRoute, /validatePrimaryServiceSubcategories/);
  assert.match(specialtyRoute, /checkSelectableServices\(db, \[serviceId\]\)/,
    "the primary service is checked against the active server-side catalog");
  assert.match(specialtyRoute, /selectedCount:\s*1/);
  assert.match(specialtyRoute, /activeServiceCount:\s*activeRows\.length/);
  assert.match(configRoute, /parsePrimaryServiceSelectionPayload/,
    "delivery-config writes cannot bypass single-service validation");
  assert.match(configRoute, /resolveServiceBookingProfile\(db,\s*requestedServiceId\)/,
    "the submitted service must resolve against the active database catalog");
  assert.match(configRoute, /validatePrimaryServiceSubcategories/);
  assert.match(configRoute, /persistPrimaryServiceSelection\(tx,/);
  assert.match(configRoute, /INSERT INTO public\.service_booking_configs/);
  assert.match(selectionDb, /\.for\("update"\)/,
    "concurrent tabs serialize primary-service changes on the specialist profile");
  assert.match(selectionDb, /deactivatedServiceIds/);
  assert.match(selectionDb, /subcategory_ids/);

  const gateCall = configRoute.match(/requireCapability\(staff\.callerUser,\s*"services"(?<options>[^)]*)\)/s);
  assert.ok(gateCall, "the service write must retain the central capability gate");
  assert.match(gateCall.groups?.options ?? "", /allowDuringOnboarding:\s*true/,
    "the primary service can be selected during onboarding; unrelated gates stay fail-closed");
  assert.match(capabilityGate, /if \(!options\.allowDuringOnboarding && !\(await resolveSpecialistOnboardingComplete/,
    "the capability gate must continue to reject incomplete specialists by default");

  const escrowRelease = read("src/app/api/specialists/me/escrow-release/route.ts");
  const onboardingAccess = read("src/app/api/_lib/onboarding-access.ts");
  assert.match(escrowRelease, /requireCapability\(auth\.callerUser,\s*"jobs",\s*\{\s*allowDuringOnboarding:\s*true\s*\}\)/,
    "an existing escrow claim remains actionable, but only through the jobs capability");
  assert.match(onboardingAccess, /"\/api\/specialists\/me\/escrow-release":\s*\["POST"\]/,
    "the onboarding exemption is exact-path/method-scoped, not a broad specialist bypass");
  assert.match(onboardingAccess, /"\/api\/users\/profile\/delete":\s*\["POST"\]/,
    "specialists may close their own account before activation; the handler still protects active obligations");
});

test("the first-incomplete route is consistent and activates on the service setup alone (Mission 9)", () => {
  const missingService = {
    hasClaimedService: false, hasServiceConfiguration: false, identityVerified: false,
    hasSubmittedPersonnelPhoto: false, personnelPhotoApproved: false,
  };
  const serviceReady = {
    hasClaimedService: true, hasServiceConfiguration: true, identityVerified: false,
    hasSubmittedPersonnelPhoto: false, personnelPhotoApproved: false,
  };
  const identityOnly = { ...serviceReady, identityVerified: true };
  const complete = { ...identityOnly, hasSubmittedPersonnelPhoto: true, personnelPhotoApproved: true };
  assert.equal(firstIncompleteSpecialistOnboardingPath(missingService), "/specialist/services");
  // Mission 9: service setup alone activates — identity and photo are
  // optional trust steps and never appear in the mandatory route.
  assert.equal(firstIncompleteSpecialistOnboardingPath(serviceReady), null,
    "service setup alone activates the panel; identity inquiry is optional trust evidence");
  assert.equal(firstIncompleteSpecialistOnboardingPath(identityOnly), null);
  assert.equal(firstIncompleteSpecialistOnboardingPath(complete), null);
  assert.equal(firstIncompleteSpecialistOnboardingPath({ ...complete, hasServiceConfiguration: false }), "/specialist/services");

  const redirects = read("src/app/api/_lib/auth-redirect.ts");
  assert.match(redirects, /firstIncompleteSpecialistOnboardingPath/);
  assert.match(redirects, /return firstIncompleteSpecialistOnboardingPath\(facts\) \?\? "\/specialist\/dashboard"/);
  assert.doesNotMatch(redirects, /verificationDocuments|identityDocumentsComplete/,
    "the canonical reviewed identity state is not contradicted by a second document-row predicate");
});

test("the active catalog retains root, subcategory and group identity for the primary-service picker", () => {
  const service = (id: string) => ({
    id, slug: id, name: id, keywords: [], risk: "LOW" as const,
    requiresLicense: false, evidenceHints: [], riskSource: "override" as const,
    reasonFa: "private internal risk rationale",
  });
  const tree: CatalogCategoryNode[] = [{
    id: "home", name: "خانه", icon: null, keywords: ["منزل"],
    subcategories: [{
      id: "appliances", name: "لوازم", keywords: ["وسایل"],
      groups: [{ id: "cooling", name: "سرمایش", keywords: ["کولر"], specialties: [service("ac-repair")] }],
      specialties: [service("plumbing"), service("ac-repair")],
    }],
  }];
  const flat = flattenSpecialistServiceCatalog(tree);
  const groupedEntry = flat.find((entry) => entry.id === "ac-repair")!;
  assert.equal(groupedEntry.categoryId, "home");
  assert.equal(groupedEntry.subcategoryId, "appliances");
  assert.equal(groupedEntry.groupId, "cooling");
  assert.equal(Object.hasOwn(groupedEntry, "reasonFa"), false,
    "the specialist picker projection does not pass through internal catalog rationale");
  assert.equal(Object.hasOwn(groupedEntry, "riskSource"), false,
    "the specialist picker projection does not pass through risk-classifier provenance");
  assert.equal(flat.find((entry) => entry.id === "plumbing")?.groupId, null);

  assert.match(specialtyPage, /category\.subcategories/);
  assert.match(specialtyPage, /primaryCategory\.subcategories/);
  assert.match(specialtyPage, /groups:\s*CatalogGroup\[\]/,
    "the active picker preserves the catalog's third-level group nodes");
  assert.match(specialtyPage, /catalogGroup\.specialties\.map\(\(service\) => \(\{/,
    "global results retain the group path rather than flattening away taxonomy context");
  assert.match(specialtyPage, /groupKeywords:\s*sub\.groups\.find/,
    "service search can find a service by its active group's public keywords");
  assert.match(specialtyPage, /setActiveGroup\(item\.id\)/,
    "specialists can navigate into a group's selectable services");
  assert.match(specialtyPage, /service\.groupName \?\?/,
    "global search includes the visible group name and search-result context");
  assert.match(configRoute, /fetchCatalogTree\(db, \{ activeOnly: true, includeRisk: true \}\)/);
});

test("public catalog projection redacts decision notes and evidence guidance in flat and grouped branches", () => {
  const specialty = (id: string) => ({
    id, slug: id, name: id, sortOrder: 0, isActive: true, keywords: [],
    evidenceHints: ["مدرک نمونه"], risk: "HIGH" as const, requiresLicense: false,
    riskSource: "override" as const, reasonFa: "private internal risk rationale",
  });
  const tree: CatalogTree = {
    categories: [{
      id: "root", slug: "root", name: "Root", icon: null, sortOrder: 0, isActive: true, keywords: [],
      subcategories: [{
        id: "sub", slug: "sub", name: "Sub", icon: null, sortOrder: 0, isActive: true, keywords: [],
        groups: [{
          id: "group", slug: "group", name: "Group", sortOrder: 0, isActive: true, keywords: [],
          specialties: [specialty("grouped")],
        }],
        specialties: [specialty("grouped"), specialty("direct")],
      }],
    }],
  };
  const projected = projectPublicCatalogTree(tree);
  const subcategory = projected.categories[0].subcategories[0];
  const grouped = subcategory.groups[0].specialties[0];
  const groupedFlat = subcategory.specialties.find((item) => item.id === "grouped")!;
  const direct = subcategory.specialties.find((item) => item.id === "direct")!;
  for (const entry of [grouped, groupedFlat, direct]) {
    assert.equal(entry.risk, "HIGH", "the public risk tier remains available");
    assert.equal(Object.hasOwn(entry, "reasonFa"), false);
    assert.equal(Object.hasOwn(entry, "riskSource"), false,
      "internal risk-classifier provenance is not part of the public contract");
    assert.equal(Object.hasOwn(entry, "evidenceHints"), false,
      "specialist evidence instructions never leak through any public service projection");
  }
  const publicRoute = read("src/app/api/catalog/active/route.ts");
  assert.match(publicRoute, /projectPublicCatalogTree\(tree\)/);
});

test("the required primary service can be replaced but not removed", () => {
  assert.doesNotMatch(page, /method:\s*"DELETE"/,
    "the specialist UI does not offer a clear-selection action");
  assert.match(configRoute, /PRIMARY_SERVICE_REQUIRED/);
  assert.match(configRoute, /status:\s*409/);
  assert.match(read("src/core/specialist/primaryServiceSelection.ts"), /MULTIPLE_PRIMARY_SERVICES_NOT_ALLOWED/,
    "legacy multi-service requests are explicitly rejected");
  assert.match(read("drizzle/0119_specialist_primary_service_subcategories.sql"),
    /CREATE UNIQUE INDEX idx_specialist_services_one_active_primary/);
});
