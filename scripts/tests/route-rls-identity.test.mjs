import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("profile PATCH separates validation failures from internal failures", () => {
  const source = read("src/app/api/users/profile/route.ts");
  assert.match(source, /safeServiceErrorCode\(error\)/,
    "internal failures must be logged with a bounded code, never the driver message");
  assert.match(source, /status:\s*500/, "internal failures must not be reported as 400");
  assert.match(source, /invalid-location/, "province/city are validated before the write");
  assert.match(source, /from\(provinces\)/, "province ids are checked against the reference table");
  assert.match(source, /from\(cities\)/, "city ids are checked against the reference table");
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
