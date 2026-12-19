import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildSkillIndex, mapSkill } from "@/core/specialist/skills-mapping";

const migration = readFileSync("scripts/migrate-skills-to-specialties.mjs", "utf8");

test("legacy skill mapping is exact, normalized, and fails closed on ambiguity", () => {
  const index = buildSkillIndex([
    { id: "svc_plumbing", slug: "plumbing", name: "لوله کشی" },
    { id: "svc_electrical", slug: "electrical", name: "برق کاری" },
  ]);
  assert.deepEqual(mapSkill("لوله‌كشى", index), { status: "mapped", serviceId: "svc_plumbing" });
  assert.deepEqual(mapSkill("unlisted skill", index), { status: "unmatched" });

  const ambiguous = buildSkillIndex([
    { id: "svc_one", slug: "first", name: "خدمت تکراری" },
    { id: "svc_two", slug: "second", name: "خدمت تکراری" },
  ]);
  const result = mapSkill("خدمت تکراری", ambiguous);
  assert.equal(result.status, "ambiguous");
  if (result.status === "ambiguous") assert.deepEqual(new Set(result.candidateIds), new Set(["svc_one", "svc_two"]));
});

test("legacy skills migration considers only selectable catalog services and retires every extra active claim", () => {
  assert.match(migration, /WITH RECURSIVE category_path\(service_id,category_id,parent_id,all_active,depth\)/);
  assert.match(migration, /HAVING count\(\*\) BETWEEN 2 AND 3[\s\S]*bool_and\(all_active\)[\s\S]*bool_or\(parent_id IS NULL\)/,
    "a candidate must have an active root and subcategory, plus at most one group level");
  assert.match(migration, /claim\.service_id=ANY\(\$2::text\[\]\)/,
    "an existing primary survives only when it is still selectable from the active catalog");
  assert.match(migration, /UPDATE public\.specialist_services[\s\S]*service_id<>\$2::text/,
    "active claims outside the legacy skills payload are retired too");
  assert.match(migration, /UPDATE public\.service_booking_configs[\s\S]*is_active=false/,
    "stale delivery configurations are retired with their non-primary claims");
  assert.match(migration, /subcategory_ids\)\s*VALUES \(\$1,\$2,\$3,ARRAY\[\]::text\[\]\)/,
    "newly mapped legacy claims start with no invented subcategory tags");
});
