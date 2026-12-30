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
    // innerJoin 8: the 0107 public-marketplace pass moved seventeen public
    // `users` joins onto the karixo_marketplace_specialist_accounts view —
    // ten in the directory/search/profile paths plus seven in the agent
    // matchmaker, the AI search tool and the SEO supply queries — so the
    // unauthenticated directory no longer touches an identity-bound table.
    // UUID-based document review no longer joins users just to fetch unused
    // specialist names for the audit record. The 0111 identity-review RLS
    // migration moves remaining pre-auth account-state reads and the
    // super-admin bootstrap insert behind signed SECURITY DEFINER RPCs.
    // Server page guards now resolve the session account through that signed
    // bootstrap and bind the verified RLS identity for permission lookup, so
    // both direct `users` reads leave page-guard. Together with the earlier
    // marketplace/report-target reductions this narrows product access to
    // from 42 / insert 2 / update 16. The personnel-photo staff listing and
    // private-file association each add a minimal user-state join inside an
    // authenticated, permission-gated RLS scope; neither exposes a new public
    // users query. Every change narrows or tightly scopes direct access;
    // nothing may be raised without a fresh review.
    // The integrated onboarding-identity route adds two authenticated-owner
    // reads (session user id in WHERE, explicit id/phone/firstName/lastName
    // projections, no wildcard): the owner identity-state reader and the
    // registration-phone lookup for the Shahkar step. Reviewed together with
    // migration 0122; they widen no public or pre-auth surface.
    // The GET display path additionally reads the same owner row through the
    // proven plain-read path (session user id in WHERE, identical explicit
    // projection) so the registered mobile survives a signed-RPC outage;
    // locked identity values still require the 0123 RPC. Owner-scoped only.
    // Mission 9 (professional trust center): the staff-only trust-queue API
    // adds three innerJoins to users to render each pending item's specialist
    // display name inside the authenticated, permission-gated staff scope
    // (explicit firstName/lastName projections, no wildcard, no public or
    // pre-auth surface). Approving a profile photo adds one UPDATE writing
    // users.avatarUrl to the just-approved file inside the same transaction
    // as the visibility promotion — the single sanctioned promotion path;
    // direct specialist avatar writes remain forbidden (PHOTO_REVIEW_REQUIRED).
    // Marketplace v2 (0130): the owner-only sent-invitations GET adds one
    // innerJoin to users to render each invited specialist's display name
    // inside the authenticated request-owner/staff scope (owner check before
    // the query, explicit firstName/lastName projections, no wildcard, no
    // public or pre-auth surface).
    // Conversation archive (0139): the permission-gated, audit-logged staff
    // archive endpoint adds one from(users) (customer display name by id)
    // and one innerJoin to users via specialist_profiles (specialist display
    // name) inside the platform-admin / disputes.manage RLS scope; explicit
    // firstName/lastName projections, no wildcard, no public surface.
    // Supplementary mission #2: the shared account-deletion pipeline moves
    // the self-service route's users accesses into _lib/account-deletion.ts
    // unchanged (neutral), and the Super-Admin DELETE adds ONE from(users)
    // existence/role pre-check with an explicit id/role/deletedAt projection
    // inside the super_admin + step-up + typed-confirmation scope; the
    // pipeline itself re-reads under the admin RLS identity. No wildcard,
    // no new public or pre-auth surface.
    // Mission 3 (earnings relabel): the owner-only commission-invoices GET
    // adds two leftJoins to users to render each invoice's / redemption's
    // customer display name next to the contract request title — scoped by
    // the session specialist's own profile id (auth.callerUser.user.id),
    // explicit firstName/lastName projections, no wildcard, no phone, no
    // public or pre-auth surface.
    // Specialist profile-photo review (0145): the private-avatar branch of
    // authorizeStoredFile adds one innerJoin to users to confirm the staging
    // owner is still an active, non-deleted, non-suspended specialist before
    // returning the private file to that owner or to verify-permission staff
    // (explicit id/role/isActive/deletedAt/suspendedAt projections, no
    // wildcard, no public or pre-auth surface). It only serves files already
    // bound to a profile-kind personnel-photo row for that owner.
    // The personnel-photo 'profile' kind now publishes immediately: its
    // submission adds one authenticated-owner users UPDATE (WHERE id =
    // caller, sets only avatarUrl/updatedAt, no wildcard) promoting the
    // just-bound photo in the same transaction — the removed admin-review
    // condition for profile pictures (migration 0147). Update 17 -> 18;
    // no new public or pre-auth surface.

    from: 47, innerJoin: 16, leftJoin: 25, rightJoin: 0, fullJoin: 0,
    insert: 2, update: 18, delete: 0,
  });
  assert.equal(inventory.drizzle.filter(entry => entry.category !== "test-only" && entry.operation === "delete").length, 0,
    "no production/service file may issue direct DELETE users");
});

test("product queries never return complete user rows", () => {
  const wildcard = inventory.drizzle.filter(entry => entry.category !== "test-only" && entry.wildcardProjection)
    .map(entry => `${entry.file}:${entry.line}`);
  assert.deepEqual(wildcard, [], "use reviewed column projections, especially before authentication");
});

test("pre-auth account state and super-admin bootstrap stay on signed RPCs", () => {
  const product = inventory.drizzle.filter(entry => entry.category !== "test-only" && entry.operation === "from");
  const directReadPaths = [
    "src/app/api/auth/otp/verify/route.ts",
    "src/services/auth/staff-provisioning.ts",
  ];
  const reads = product.filter(entry => directReadPaths.includes(entry.file));
  assert.ok(reads.length >= directReadPaths.length, "remaining direct reads stay inventoried");
  for (const entry of reads) {
    assert.equal(entry.wildcardProjection, false, `${entry.file}:${entry.line}`);
    assert.ok(!entry.referencedColumns.some(column => ["avatarUrl", "lastLoginAt", "otpCode", "refreshToken"].includes(column)),
      `${entry.file}:${entry.line} must not select unrelated contact, profile or credential fields`);
  }

  const preauth = readFileSync("src/services/auth/preauth-account.ts", "utf8");
  assert.match(preauth, /signedAuthCall/);
  assert.match(preauth, /karixo_auth_account_state\(/);
  assert.match(preauth, /karixo_auth_account_state_by_id\(/);
  const bootstrap = readFileSync("src/services/auth/super-admin-bootstrap.ts", "utf8");
  assert.match(bootstrap, /signedAuthTxCall/);
  assert.match(bootstrap, /karixo_auth_super_admin_bootstrap_create\(/);
  assert.doesNotMatch(bootstrap, /db\.select\([^)]*\)\.from\(users\)/,
    "bootstrap must not bypass its signed create-only database function");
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
