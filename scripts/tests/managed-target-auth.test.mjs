import assert from "node:assert/strict";
import test from "node:test";
import { managedTargetQuery, matchesManagedEndpoint, parseManagedTargetId } from "../managed-target.mjs";
import { checkManagedAuth } from "../check-managed-auth.mjs";

const valid = {
  NODE_ENV: "production",
  AUTH_PASSWORD_PEPPER: "P".repeat(16),
  OTP_HMAC_SECRET: "H".repeat(32),
  NEXT_PUBLIC_SITE_URL: "https://app.invalid/",
  WEB_AUTHN_ORIGIN: "https://app.invalid",
  WEB_AUTHN_RP_ID: "app.invalid",
};

test("target identity is explicit UUID v4 and database query binds scope", () => {
  const fixture = "00000000-0000-4000-8000-000000000001";
  assert.equal(parseManagedTargetId(fixture), fixture);
  for (const value of [undefined, "", "synthetic", `${fixture}\n`, "00000000-0000-0000-0000-000000000000"]) {
    assert.equal(parseManagedTargetId(value), null);
  }
  const query = managedTargetQuery(fixture, "dummy-db", "dummy-role");
  assert.deepEqual(query.values, [fixture, "dummy-db", "dummy-role"]);
  assert.ok(query.values.every((value) => !query.text.includes(value)));
});

test("the approved endpoint is independent from the URL and includes the port", () => {
  assert.equal(matchesManagedEndpoint({ host: "db.invalid", port: 5432 }, "db.invalid:5432"), true);
  assert.equal(matchesManagedEndpoint({ host: "::1", port: 5432 }, "[::1]:5432"), true);
  assert.equal(matchesManagedEndpoint({ host: "clone.invalid", port: 5432 }, "db.invalid:5432"), false);
  assert.equal(matchesManagedEndpoint({ host: "db.invalid", port: 6432 }, "db.invalid:5432"), false);
  for (const endpoint of [undefined, "db.invalid", "postgresql://db.invalid:5432"]) {
    assert.equal(matchesManagedEndpoint({ host: "db.invalid", port: 5432 }, endpoint), false);
  }
});

test("valid auth settings do not imply continuity and do not expose any values", () => {
  const result = checkManagedAuth(valid);
  assert.deepEqual(result, { status: "configuration_ok", issues: [], credentialContinuity: "not_verified" });
  assert.ok(Object.values(valid).every((value) => !JSON.stringify(result).includes(value)));
});

test("blocks old fallback inputs, malformed/mismatched origins and test auth", () => {
  const blocked = checkManagedAuth({ ...valid, OTP_HMAC_SECRET: " ", AUTH_PASSWORD_PEPPER: "short",
    WEB_AUTHN_ORIGIN: "https://other.invalid", ALLOW_TEST_AUTH: "1" });
  assert.equal(blocked.status, "blocked");
  for (const code of ["OTP_USES_FALLBACK", "STAFF_PEPPER_UNCONFIGURED", "WEBAUTHN_ORIGIN_MISMATCH",
    "WEBAUTHN_RP_ID_MISMATCH", "TEST_AUTH_OR_MOCK_FLAG_ENABLED"]) assert.ok(blocked.issues.includes(code));
  for (const url of ["http://app.invalid", "https://app.invalid/admin", "https://fixture@app.invalid", "https://app.invalid?query"]) {
    assert.ok(checkManagedAuth({ ...valid, NEXT_PUBLIC_SITE_URL: url }).issues.includes("WEBAUTHN_ORIGIN_MISMATCH"));
  }
});
