import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const result = spawnSync(process.execPath, ["scripts/audit-users-access.mjs", "--json"], {
  cwd: process.cwd(), encoding: "utf8", timeout: 30_000,
});
assert.equal(result.status, 0, result.stderr);
const inventory = JSON.parse(result.stdout);

// This snapshot is deliberately explicit: an access-site change requires an
// inventory/authorization review, rather than silently widening direct access.
test("users Drizzle access-site snapshot stays reviewed", () => {
  assert.deepEqual(inventory.counts.drizzleProduct, {
    from: 51, innerJoin: 25, leftJoin: 23, rightJoin: 0, fullJoin: 0,
    insert: 4, update: 17, delete: 0,
  });
  assert.equal(inventory.drizzle.filter(entry => entry.category !== "test-only" && entry.operation === "delete").length, 0,
    "no production/service file may issue direct DELETE users");
});

test("high-risk whole-row account reads remain visible for the pre-auth refactor", () => {
  const wildcard = inventory.drizzle.filter(entry => entry.category !== "test-only" && entry.wildcardProjection)
    .map(entry => `${entry.file}:${entry.line}`);
  assert.deepEqual(wildcard, [
    "src/app/api/auth/otp/request/route.ts:84",
    "src/app/api/auth/otp/verify/route.ts:171",
    "src/app/api/auth/otp/verify/route.ts:288",
    "src/app/api/auth/otp/verify/route.ts:309",
    "src/app/api/auth/otp/verify/route.ts:323",
    "src/app/api/auth/recovery/verify/route.ts:106",
    "src/app/api/auth/webauthn/login/verify/route.ts:119",
    "src/services/auth/staff-provisioning.ts:153",
    "src/services/auth/super-admin-bootstrap.ts:107",
    "src/services/auth/super-admin-bootstrap.ts:118",
  ]);
});

test("the checked-in JSON inventory matches the current source scan", () => {
  const checkedIn = JSON.parse(readFileSync("docs/users-access-inventory-2026-11.json", "utf8"));
  assert.deepEqual(checkedIn, inventory, "refresh and review the committed inventory when access sites change");
});

test("the identity role epoch is represented in Drizzle and its database migration", () => {
  const schema = readFileSync("src/db/schema.ts", "utf8");
  const migration = readFileSync("drizzle/0060_identity_dispatch_fence.sql", "utf8");
  assert.match(schema, /identityRoleEpoch: integer\("identity_role_epoch"\)\.notNull\(\)\.default\(0\)/);
  assert.match(migration, /ALTER TABLE users ADD COLUMN identity_role_epoch integer NOT NULL DEFAULT 0/);
});

test("raw SQL discovery includes identity and ticket workflows, with heuristic caveat", () => {
  assert.match(inventory.caveat, /heuristics/);
  const rawFiles = new Set(inventory.rawSql.filter(entry => entry.category !== "test-only").map(entry => entry.file));
  for (const file of [
    "src/services/identity/assurance.ts",
    "src/services/identity/billing.ts",
    "src/services/identity/changes.ts",
    "src/services/auth/step-up-service.ts",
    "src/services/tickets/ticket-routing.ts",
  ]) assert.ok(rawFiles.has(file), `raw SQL access must remain tracked for ${file}`);
});
