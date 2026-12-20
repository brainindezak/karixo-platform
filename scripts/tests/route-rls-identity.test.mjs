import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(path, "utf8");

test("KYC upload resolution and insert share the caller's RLS transaction", () => {
  const source = read("src/app/api/specialists/me/documents/route.ts");
  assert.match(source, /withRlsUserTransaction\(/,
    "the route must open an explicit caller-scoped transaction");
  assert.match(source, /resolveOwnedPrivateDocumentUrlIn\(\s*tx\b/,
    "the upload must be resolved through the transaction handle, never the global pool");
  assert.match(source, /tx\s*\.execute\(sql`\s*insert into verification_documents\b/,
    "the verification document must be inserted through the same transaction");
  assert.match(source,
    /insert into verification_documents \(specialist_id, document_type, file_url, status\)/,
    "the insert must name only the caller-owned columns granted to the runtime role");
  assert.doesNotMatch(source, /(?:await\s+)?db\s*\.insert\(verificationDocuments\)/,
    "the global pool insert would be rejected by RLS in production");
});

test("qualification self-view runs owner and verification-document reads under the verified RLS identity", () => {
  const source = read("src/app/api/specialists/me/qualifications/route.ts");
  assert.match(source, /runWithRlsUserIdentity\(/,
    "the self-view must install the verified session identity before querying RLS-protected rows");
  assert.match(source, /subject:\s*auth\.callerUser\.user\.id/,
    "the RLS subject must come from the validated session, never request input");
  assert.match(source, /verificationDocuments/,
    "the scoped read includes private verification-document status");
});

test("every specialist self API binds a verified session identity for owner-scoped RLS access", () => {
  const root = "src/app/api/specialists/me";
  const walk = (directory) => {
    const entries = readdirSync(directory, { withFileTypes: true });
    return entries.flatMap((entry) => {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) return walk(path);
      return entry.isFile() && entry.name === "route.ts" ? [path] : [];
    });
  };
  const routes = walk(root);
  assert.ok(routes.length >= 20, "the inventory should cover the complete specialist self-service API namespace");
  for (const path of routes) {
    const source = read(path);
    assert.match(source, /(?:requireCallerUser|withCallerUser)\(/,
      `${path} must validate the caller against a server-side session`);
    assert.match(source, /(?:withCallerUser|runWithRlsUserIdentity|withRlsUserTransaction|enterRlsUserIdentity)\(/,
      `${path} must bind RLS to the verified session before reading or changing specialist-owned rows`);
  }
});

test("profile PATCH separates validation failures from internal failures", () => {
  const source = read("src/app/api/users/profile/route.ts");
  assert.match(source, /safeServiceErrorCode\(error\)/,
    "internal failures must be logged with a bounded code, never the driver message");
  assert.match(source, /status:\s*500/, "internal failures must not be reported as 400");
  assert.match(source, /invalid-location/, "province/city are validated before the write");
  assert.match(source, /from\(provinces\)/, "province ids are checked against the reference table");
  assert.match(source, /from\(cities\)/, "city ids are checked against the reference table");
});

test("onboarding keeps recovery, legacy evidence submission, and support paths explicit while gating business APIs", () => {
  const source = read("src/app/api/_lib/onboarding-access.ts");
  const facts = read("src/core/specialist/onboarding-facts.ts");
  assert.match(source, /"\/api\/specialists\/me\/documents":\s*\["POST"\]/,
    "legacy evidence may still be submitted without becoming a base activation fact");
  assert.match(source, /"\/api\/specialists\/me\/documents\/batch":\s*\["POST"\]/,
    "the bounded legacy batch route remains method-scoped during onboarding");
  assert.doesNotMatch(facts, /verificationDocuments|documentStatus/,
    "legacy document rows cannot complete the new service/identity/photo onboarding contract");
  assert.match(source, /"\/api\/appeals":\s*\["GET",\s*"POST"\]/,
    "locked specialists can read and submit an appeal through the owner-bound endpoint");
  assert.match(source, /"\/api\/tickets":\s*\["GET",\s*"POST"\]/,
    "locked specialists retain the scoped support ticket list and creation routes");
  assert.ok(source.includes("tickets\\/[0-9a-f]{8}-"),
    "ticket detail exemptions are restricted to canonical UUID routes");
  assert.match(source, /\["GET",\s*"POST"\]\.includes\(method\)/,
    "only reading a ticket or adding a reply is exempted, not arbitrary mutations");
  assert.doesNotMatch(source, /\/api\/specialists\/me\/cards/,
    "financial or profile APIs do not inherit the support exemption");
});

test("step-up assurance resolves the restricted session digest through the definer bootstrap", () => {
  const source = read("src/services/auth/step-up-service.ts");
  assert.doesNotMatch(source, /s\.token_hash\b/,
    "runtime has no SELECT grant on sessions.token_hash after 0077; direct predicates fail with 42501");
  const bootstraps = source.match(/public\.karixo_authenticate_session\(\$\d\)/g) ?? [];
  assert.equal(bootstraps.length, 3,
    "record, freshness read, and review consumption each resolve the live session by server-held digest");
  assert.match(source, /FROM public\.karixo_authenticate_session\(\$3\) AS valid_session[\s\S]*?WHERE u\.id=\$2 AND u\.role=\$7/);
  assert.match(source, /FROM public\.karixo_authenticate_session\(\$2\) AS valid_session[\s\S]*?WHERE u\.id=\$1 AND s\.user_id=\$1/);
  assert.match(source, /FROM public\.karixo_authenticate_session\(\$2\) AS valid_session[\s\S]*?WHERE u\.id=\$1 AND u\.role=\$3/);
  assert.match(source, /s\.revoked_at IS NULL AND s\.expires_at>clock_timestamp\(\)/);
  assert.match(source, /u\.must_change_password/);
});
