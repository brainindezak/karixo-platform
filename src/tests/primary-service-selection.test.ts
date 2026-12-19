import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parsePrimaryServiceSelectionPayload } from "@/core/specialist/primaryServiceSelection";

const read = (path: string) => readFileSync(path, "utf8");

test("one primary service is required while related subcategories are optional", () => {
  const withoutSubcategories = parsePrimaryServiceSelectionPayload({ serviceId: "svc_primary" });
  assert.deepEqual(withoutSubcategories, {
    ok: true,
    value: { serviceId: "svc_primary", subcategoryIds: [] },
  });

  const withRelatedSubcategories = parsePrimaryServiceSelectionPayload({
    serviceId: "svc_primary",
    subcategoryIds: ["cat_related_a", "cat_related_b", "cat_related_a"],
  });
  assert.deepEqual(withRelatedSubcategories, {
    ok: true,
    value: { serviceId: "svc_primary", subcategoryIds: ["cat_related_a", "cat_related_b"] },
  }, "repeated tags are normalized without changing their order");
});

test("legacy serviceIds requests are accepted only when they identify exactly one primary", () => {
  assert.deepEqual(parsePrimaryServiceSelectionPayload({ serviceIds: ["svc_primary"] }), {
    ok: true,
    value: { serviceId: "svc_primary", subcategoryIds: [] },
  });

  const multiple = parsePrimaryServiceSelectionPayload({ serviceIds: ["svc_primary", "svc_second"] });
  assert.equal(multiple.ok, false);
  if (!multiple.ok) assert.equal(multiple.error, "MULTIPLE_PRIMARY_SERVICES_NOT_ALLOWED");

  const emptyLegacyList = parsePrimaryServiceSelectionPayload({ serviceIds: [] });
  assert.equal(emptyLegacyList.ok, false);
  if (!emptyLegacyList.ok) assert.equal(emptyLegacyList.error, "PRIMARY_SERVICE_REQUIRED");
});

test("malformed primary services and subcategory lists fail closed", () => {
  for (const input of [null, [], {}, { serviceId: "   " }]) {
    const parsed = parsePrimaryServiceSelectionPayload(input);
    assert.equal(parsed.ok, false, `invalid primary selection should fail: ${JSON.stringify(input)}`);
  }
  for (const subcategoryIds of ["cat_a", [""], ["  "], Array.from({ length: 41 }, (_, i) => `cat_${i}`)]) {
    const parsed = parsePrimaryServiceSelectionPayload({ serviceId: "svc_primary", subcategoryIds });
    assert.equal(parsed.ok, false, "invalid optional subcategory input must not be silently accepted");
  }
});

test("UI, routes and persistence enforce a one-service primary invariant", () => {
  const selector = read("src/components/specialist/SpecialtySelector.tsx");
  const page = read("src/app/specialist/services/page.tsx");
  const specialtiesRoute = read("src/app/api/specialists/me/specialties/route.ts");
  const configRoute = read("src/app/api/specialists/me/service-booking-configs/route.ts");
  const selectionDb = read("src/services/specialist/primary-service-selection.ts");
  const schema = read("src/db/schema.ts");
  const migration = read("drizzle/0119_specialist_primary_service_subcategories.sql");
  const catalog = read("src/db/catalog.ts");
  const bookingResolver = read("src/db/service-booking-db.ts");
  const adminMapping = read("src/app/api/admin/catalog/unmapped/[id]/route.ts");
  const adminMappingRls = read("drizzle/0120_admin_specialist_service_mapping_rls.sql");

  assert.match(selector, /تغییر خدمت اصلی/);
  assert.match(selector, /زیرشاخه‌های مرتبط با خدمت اصلی \(اختیاری، چندانتخابی\)/);
  assert.doesNotMatch(selector, /حذف .*?خدمت اصلی|removeSpecialty|toggleSpecialty/,
    "the required primary service cannot be cleared from the picker");
  assert.match(page, /serviceId:\s*primaryService\.serviceId/);
  assert.match(page, /configLoadSequence\.current/,
    "out-of-order or unmounted configuration responses cannot overwrite the latest load");
  assert.match(page, /!response\.ok \|\| !data\?\.success/,
    "HTTP and API errors fail closed instead of presenting blank defaults as saved state");
  assert.match(page, /configLoading \|\| configLoadError/,
    "configuration writes stay disabled until persisted state is confirmed");
  assert.match(page, /تنظیمات ذخیره‌شده دریافت نشد/,
    "the page exposes a recovery action when persisted configuration loading fails");
  assert.match(page, /روش ارائه، قیمت و محدودهٔ زیر فقط برای/);
  assert.match(specialtiesRoute, /parsePrimaryServiceSelectionPayload/);
  assert.match(specialtiesRoute, /validatePrimaryServiceSubcategories/);
  assert.match(configRoute, /parsePrimaryServiceSelectionPayload/);
  assert.match(selectionDb, /idx_specialist_services_one_active_primary|specialistServices\.isActive/);
  assert.match(selectionDb, /subcategory_ids,?/);
  assert.match(schema, /idx_specialist_services_one_active_primary/);
  assert.match(migration, /CREATE UNIQUE INDEX idx_specialist_services_one_active_primary/);
  assert.match(migration, /ADD COLUMN subcategory_ids text\[\] NOT NULL DEFAULT ARRAY\[\]::text\[\]/);
  assert.match(migration, /WITH RECURSIVE service_category_path/,
    "legacy claims are reconciled against the same selectable active catalog ancestry");
  assert.match(catalog, /if \(!chain\.top \|\| !chain\.sub\)/,
    "a service attached directly to a top-level category is not a selectable catalog item");
  assert.match(catalog, /count\(\*\) between 2 and 3/,
    "the shared SQL ancestry predicate accepts only root → subcategory → optional group paths");
  assert.match(catalog, /currentId === null && byDepth\.length >= 2 && byDepth\.length <= 3/,
    "runtime selection rejects deep, broken, or root-only category paths just like the migration");
  assert.match(bookingResolver, /Boolean\(chain\.top && chain\.sub\)/,
    "the booking configuration API uses the same root-plus-subcategory invariant");
  assert.match(adminMapping, /withStaffAccess\(req, "admin\.services\.manage"/,
    "staff mapping runs within the verified staff-bound RLS identity");
  assert.match(adminMapping, /\.for\("update"\)/,
    "admin mapping serializes with the specialist's primary-service change");
  assert.match(adminMapping, /targetIsSelectable = \(await checkSelectableServices\(tx, \[service\.id\]\)\)\.selectable\.length === 1/);
  assert.match(adminMapping, /const isPrimary = targetIsSelectable &&/);
  assert.match(adminMapping, /if \(!isPrimary\)[\s\S]*serviceBookingConfigs[\s\S]*isActive: false/,
    "a non-primary legacy map cannot leave active delivery settings behind");
  assert.match(adminMapping, /ensureQualificationRows\(tx,/,
    "the service claim, derived qualification, and mapping status share one transaction");
  assert.match(adminMappingRls, /karixo_specialist_services_admin_insert[\s\S]*admin\.services\.manage/,
    "the database allows only specifically authorized staff to create an admin-mapped claim");
  assert.match(adminMappingRls, /karixo_service_booking_configs_admin_update[\s\S]*admin\.services\.manage/,
    "the database permits those staff to retire the mapped service's stale delivery config");
});
