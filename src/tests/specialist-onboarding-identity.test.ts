// Specialist onboarding identity — the integrated registration flow's two
// live api.ir inquiries (Shahkar + PersonInfo), exercised with a fake
// transport (no network, no real provider call is ever made from tests).
//
// Contracts pinned here:
//   • PersonInfo names are TAKEN from the provider response (the account's
//     future locked legal name), but only when the echoed national code is
//     exactly the locked one, the person is alive, and the gender code is in
//     the owner-confirmed list.
//   • The direct onboarding provider fails closed without APIIR_TOKEN /
//     confirmed gender codes, and never fabricates a verdict.
//   • Activation completes on service + configuration + live identity alone;
//     the personnel photo is informational only.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { personInfoExtraction, providerFailureKind } from "../core/identity/domain";
import { safeDbErrorDetail } from "../core/observability/error-code";
import {
  apiIrOnboardingConfig,
  fetchOnboardingPersonInfo,
  verifyOnboardingShahkar,
} from "../services/identity/apiir";
import {
  firstIncompleteSpecialistOnboardingPath,
  inferOnboardingState,
} from "../core/specialist/onboardingState";

const CODE = "0012345679"; // checksum-valid fixture used across identity suites
const BIRTH_JALALI = "1370/1/1";
const ENV = { APIIR_TOKEN: "test-token-0123456789abcdef", APIIR_PERSONINFO_GENDER_CODES: "1,2" };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
type Transport = (url: string, init: RequestInit) => Promise<Response | null>;

test("personInfoExtraction: official names come from the response, gated exactly", () => {
  const ok = personInfoExtraction(CODE, {
    nationalCode: CODE, firstName: "علی", lastName: "نوری", fatherName: "حسن", alive: true, gender: 1,
  }, [1, 2]);
  assert.equal(ok.status, "VERIFIED");
  assert.deepEqual(ok.person, { nationalCode: CODE, firstName: "علی", lastName: "نوری", fatherName: "حسن" });

  // Nullable father name in the api.ir contract is accepted as empty.
  const noFather = personInfoExtraction(CODE, {
    nationalCode: CODE, firstName: "علی", lastName: "نوری", fatherName: null, alive: true, gender: "2",
  }, [1, 2]);
  assert.equal(noFather.status, "VERIFIED");
  assert.equal(noFather.person?.fatherName, "");

  // Echoed national code must be exactly the locked one.
  assert.equal(personInfoExtraction(CODE, {
    nationalCode: "0012345680", firstName: "علی", lastName: "نوری", fatherName: null, alive: true, gender: 1,
  }, [1, 2]).status, "INCOMPLETE"); // checksum-invalid echo cannot canonicalize
  assert.equal(personInfoExtraction(CODE, {
    nationalCode: "0499370899", firstName: "علی", lastName: "نوری", fatherName: null, alive: true, gender: 1,
  }, [1, 2]).status, "MISMATCH");

  assert.equal(personInfoExtraction(CODE, {
    nationalCode: CODE, firstName: "علی", lastName: "نوری", fatherName: null, alive: false, gender: 1,
  }, [1, 2]).reason, "NOT_ALIVE");
  assert.equal(personInfoExtraction(CODE, {
    nationalCode: CODE, firstName: "", lastName: "نوری", fatherName: null, alive: true, gender: 1,
  }, [1, 2]).status, "INCOMPLETE");
  assert.equal(personInfoExtraction(CODE, {
    nationalCode: CODE, firstName: "علی", lastName: "نوری", fatherName: null, alive: true, gender: 9,
  }, [1, 2]).status, "INCOMPLETE", "unconfirmed gender code can never verify");
  assert.equal(personInfoExtraction(CODE, null, [1, 2]).status, "INCOMPLETE");
});

test("direct onboarding provider configuration fails closed", () => {
  assert.deepEqual(apiIrOnboardingConfig({}), { shahkar: false, personInfo: false });
  assert.deepEqual(apiIrOnboardingConfig({ APIIR_TOKEN: "short" }), { shahkar: false, personInfo: false });
  assert.equal(apiIrOnboardingConfig({ APIIR_TOKEN: ENV.APIIR_TOKEN }).shahkar, true);
  assert.equal(apiIrOnboardingConfig({ APIIR_TOKEN: ENV.APIIR_TOKEN }).personInfo, false,
    "PersonInfo stays disabled until gender codes are owner-confirmed");
  assert.deepEqual(apiIrOnboardingConfig(ENV), { shahkar: true, personInfo: true });
  assert.deepEqual(
    apiIrOnboardingConfig({ ...ENV, NODE_TLS_REJECT_UNAUTHORIZED: "0" }),
    { shahkar: false, personInfo: false },
    "disabled TLS verification disables the provider entirely",
  );
});

test("Shahkar direct call: wire contract and verdict mapping (fake transport)", async () => {
  const seen: Array<{ url: string; body: string }> = [];
  const okTransport: Transport = async (url, init) => {
    seen.push({ url, body: String(init.body) });
    return jsonResponse({ success: true, data: true });
  };
  const verified = await verifyOnboardingShahkar({ mobile: "09123456789", nationalCode: CODE }, ENV, okTransport);
  assert.equal(verified.status, "VERIFIED");
  assert.equal(verified.source, "apiir-live");
  assert.equal(seen[0]?.url, "https://s.api.ir/api/sw1/Shahkar");
  assert.deepEqual(JSON.parse(seen[0]?.body ?? "{}"), { mobile: "09123456789", nationalCode: CODE, isCompany: false });

  const mismatch = await verifyOnboardingShahkar(
    { mobile: "09123456789", nationalCode: CODE }, ENV,
    async () => jsonResponse({ success: true, data: false }),
  );
  assert.equal(mismatch.status, "MISMATCH");

  const rejected = await verifyOnboardingShahkar(
    { mobile: "09123456789", nationalCode: CODE }, ENV,
    async () => jsonResponse({ success: false, data: true }),
  );
  assert.equal(rejected.status, "PROVIDER_REJECTED", "success:false is never a match, even with data:true");

  const unavailable = await verifyOnboardingShahkar(
    { mobile: "09123456789", nationalCode: CODE }, {},
    async () => { throw new Error("must not be called"); },
  );
  assert.equal(unavailable.status, "PROVIDER_UNAVAILABLE");

  const invalid = await verifyOnboardingShahkar(
    { mobile: "09123456789", nationalCode: "123" }, ENV,
    async () => { throw new Error("must not be called"); },
  );
  assert.equal(invalid.status, "INCOMPLETE");
});

test("PersonInfo direct call: names extracted only on exact, gated match", async () => {
  const personTransport: Transport = async (url, init) => {
    assert.equal(url, "https://s.api.ir/api/sw1/PersonInfo");
    assert.deepEqual(JSON.parse(String(init.body)), { nationalCode: CODE, birthDate: BIRTH_JALALI });
    return jsonResponse({
      success: true,
      data: { nationalCode: CODE, firstName: "علی", lastName: "نوری", fatherName: "حسن", alive: true, gender: 1 },
    });
  };
  const evidence = await fetchOnboardingPersonInfo({ nationalCode: CODE, birthDate: BIRTH_JALALI }, ENV, personTransport);
  assert.equal(evidence.status, "VERIFIED");
  assert.deepEqual(evidence.person, { nationalCode: CODE, firstName: "علی", lastName: "نوری", fatherName: "حسن" });

  const noGenderConfig = await fetchOnboardingPersonInfo(
    { nationalCode: CODE, birthDate: BIRTH_JALALI },
    { APIIR_TOKEN: ENV.APIIR_TOKEN },
    async () => { throw new Error("must not be called"); },
  );
  assert.equal(noGenderConfig.status, "PROVIDER_UNAVAILABLE");
});

test("activation predicate: photo approval is not part of completion", () => {
  const facts = {
    hasClaimedService: true,
    hasServiceConfiguration: true,
    identityVerified: true,
    hasSubmittedPersonnelPhoto: false,
    personnelPhotoApproved: false,
    identityEverVerified: true,
  };
  assert.equal(firstIncompleteSpecialistOnboardingPath(facts), null,
    "service + configuration + Shahkar/PersonInfo success activates the panel without any photo");
  const state = inferOnboardingState(facts);
  assert.ok(state.completedSteps.includes("identity"));
  assert.ok(state.completedSteps.includes("complete"));
  assert.ok(!state.completedSteps.includes("photo"),
    "photo progress stays informational until an admin approves the photo");

  assert.equal(firstIncompleteSpecialistOnboardingPath({ ...facts, identityVerified: false }), null,
    "Mission 9: identity is optional — unverified still activates on service setup alone");
  assert.equal(firstIncompleteSpecialistOnboardingPath({ ...facts, hasServiceConfiguration: false }), "/specialist/services");
});

test("verification UI gates each inquiry by its own provider flag; photo upload needs only the service setup (Mission 9)", () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
  const ui = read("src/app/specialist/verification/SpecialistOnboardingVerification.tsx");
  assert.match(ui, /const shahkarReady = Boolean\(identityState\?\.providerConfigured\.shahkar\)/,
    "Shahkar readiness must depend only on the Shahkar provider flag");
  assert.match(ui, /const personInfoReady = Boolean\(identityState\?\.providerConfigured\.shahkar && identityState\?\.providerConfigured\.personInfo\)/,
    "PersonInfo readiness must depend on both provider flags");
  assert.doesNotMatch(ui, /const providerReady =/,
    "a missing PersonInfo gender-code config must not disable the configured Shahkar button");
  assert.match(ui, /disabled=\{shahkarBusy \|\| !canRunShahkar\}/,
    "the Shahkar button must be gated by the full readiness predicate (state + mobile + provider + inputs), with the blocking reason shown");
  assert.match(ui, /disabled=\{personBusy \|\| !personInfoReady\}/);
  assert.match(ui, /const canUploadPhoto = serviceConfigured && photo\?\.status !== "pending"/,
    "Mission 9: photo upload requires the service setup only — never identity verification");
  assert.doesNotMatch(ui, /const canUploadPhoto = serviceConfigured && identityVerified &&/);

  const photoRoute = read("src/app/api/specialists/me/personnel-photo/route.ts");
  assert.doesNotMatch(photoRoute, /IDENTITY_VERIFICATION_REQUIRED/,
    "Mission 9: the personnel-photo route must NOT require identity verification (optional trust evidence, RLS policy 0126 mirrors this)");
  const uploadRoute = read("src/app/api/files/upload/route.ts");
  assert.doesNotMatch(uploadRoute, /folder === "personnel-photo" && !facts\.identityVerified/,
    "Mission 9: personnel-photo uploads require the service setup only, never identity verification");
});

test("providerFailureKind: timeout, credential, rejected and outage stay distinct", () => {
  assert.equal(providerFailureKind({ status: "PROVIDER_UNAVAILABLE", reason: "TIMEOUT" }), "timeout");
  assert.equal(providerFailureKind({ status: "PROVIDER_UNAVAILABLE", reason: "HTTP_FAILURE", httpStatus: 401 }), "auth");
  assert.equal(providerFailureKind({ status: "PROVIDER_UNAVAILABLE", reason: "HTTP_FAILURE", httpStatus: 403 }), "auth");
  assert.equal(providerFailureKind({ status: "PROVIDER_REJECTED", reason: "UPSTREAM_NOT_SUCCESSFUL" }), "rejected");
  assert.equal(providerFailureKind({ status: "INCOMPLETE", reason: "INVALID_ENVELOPE" }), "invalid_response");
  assert.equal(providerFailureKind({ status: "PROVIDER_UNAVAILABLE", reason: "CONNECTION_FAILED" }), "unavailable");
  assert.equal(providerFailureKind({ status: "PROVIDER_UNAVAILABLE", reason: "HTTP_FAILURE", httpStatus: 500 }), "unavailable",
    "a 5xx outage is not a credential failure");
});

test("onboarding provider config tolerates whitespace-pasted env values", () => {
  assert.equal(apiIrOnboardingConfig({ APIIR_TOKEN: "  test-token-0123456789abcdef\n" }).shahkar, true,
    "a token pasted with stray whitespace must still configure the provider");
  assert.equal(apiIrOnboardingConfig({ APIIR_TOKEN: ENV.APIIR_TOKEN, APIIR_PERSONINFO_GENDER_CODES: " 1,2 " }).personInfo, true);
  assert.equal(apiIrOnboardingConfig({ APIIR_TOKEN: "   " }).shahkar, false,
    "trimming must never turn an absent token into a configured one");
});

test("Shahkar transport outcomes: timeout, credential rejection and disconnect are distinguishable", async () => {
  const timeout = await verifyOnboardingShahkar({ mobile: "09123456789", nationalCode: CODE }, ENV, async () => {
    throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
  });
  assert.equal(timeout.status, "PROVIDER_UNAVAILABLE");
  assert.equal(timeout.reason, "TIMEOUT");
  assert.equal(providerFailureKind(timeout), "timeout");

  const credential = await verifyOnboardingShahkar({ mobile: "09123456789", nationalCode: CODE }, ENV,
    async () => jsonResponse({ success: false }, 401));
  assert.equal(credential.status, "PROVIDER_UNAVAILABLE");
  assert.equal(credential.httpStatus, 401);
  assert.equal(providerFailureKind(credential), "auth");

  const disconnect = await verifyOnboardingShahkar({ mobile: "09123456789", nationalCode: CODE }, ENV, async () => {
    throw new TypeError("fetch failed");
  });
  assert.equal(disconnect.status, "PROVIDER_UNAVAILABLE");
  assert.equal(disconnect.reason, "CONNECTION_FAILED");
  assert.equal(providerFailureKind(disconnect), "unavailable");
});

test("onboarding-identity route: mobile is account-sourced, client cannot supply it, failures stay distinct, logs carry no PII", () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
  const route = read("src/app/api/specialists/me/onboarding-identity/route.ts");
  assert.match(route, /phone: users\.phone/, "the verified mobile must come from the registered users row");
  assert.match(route, /mobile: user\?\.phone \?\? null/, "the displayed mobile must be the registered account phone");
  assert.match(route, /z\.strictObject\(\{\s*\n\s*action: z\.literal\("shahkar"\)/,
    "unknown client fields must be rejected, so a forged mobile can never reach the inquiry");
  assert.doesNotMatch(route, /mobile: z\./, "the client must never supply the mobile");
  assert.doesNotMatch(route, /specialistPrivateProfiles/, "locked columns are read only via the signed 0123 RPC");
  assert.match(route, /lockedIdentityReadable/, "the degraded locked-read path must be explicit in the response");
  for (const code of ["PROVIDER_TIMEOUT", "PROVIDER_AUTH_FAILED", "PROVIDER_REJECTED", "PROVIDER_INVALID_RESPONSE", "PROVIDER_UNAVAILABLE"]) {
    assert.ok(route.includes(code), `route must distinguish ${code}`);
  }
  // The mobile used for the inquiry is read inside runShahkar from the DB row
  // loaded above — never from the request body (asserted structurally here):
  assert.match(route, /const mobile = user\?\.phone \? canonicalMobile\(user\.phone\) : null;/);
  const piiLogLines = route.split("\n").filter(
    (line) => /console\.(log|warn|error|info)/.test(line) && /(nationalCode|birthDate|mobile|token)/i.test(line),
  );
  assert.deepEqual(piiLogLines, [], "route logs must never interpolate identity values or secrets");
});

test("verification UI: reads settle independently, missing mobile is explicit, block reasons and provider errors are distinct", () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
  const ui = read("src/app/specialist/verification/SpecialistOnboardingVerification.tsx");
  assert.match(ui, /Promise\.allSettled\(/, "one failing read must not blank the other sections");
  assert.match(ui, /setIdentityReadFailed\(true\)/, "an identity-read failure must surface its own alert");
  assert.match(ui, /شماره موبایل در حساب ثبت نشده است/, "a missing registered mobile gets its own notice, not a bare dash");
  assert.match(ui, /shahkarBlockReason/, "the disabled Shahkar button must say why");
  assert.match(ui, /value=\{identityState\?\.mobile \?\? "—"\}/, "the mobile field reads the account mobile from identity state");
  for (const code of ["PROVIDER_TIMEOUT", "PROVIDER_AUTH_FAILED", "PROVIDER_REJECTED", "PROVIDER_INVALID_RESPONSE"]) {
    assert.ok(ui.includes(code), `UI must map ${code} to its own message`);
  }
});

test("safeDbErrorDetail: extracts the real SQLSTATE from behind a Drizzle wrapper, without leaking bound values", () => {
  const wrapped = Object.assign(
    new Error("Failed query: SELECT national_code FROM public.karixo_specialist_onboarding_read_identity($1)\nparams: a9999999-9999-5999-8999-999999999999"),
    { params: ["a9999999-9999-5999-8999-999999999999"], cause: { code: "42804", message: "structure of query does not match function result type" } },
  );
  const detail = safeDbErrorDetail(wrapped);
  assert.equal(detail.sqlstate, "42804",
    "the SQLSTATE lives on the cause — a top-level .code check sees nothing (the production 'UNAVAILABLE' bug)");
  assert.match(detail.detail, /structure of query does not match/);
  assert.ok(!detail.detail.includes("a9999999"), "bound parameter values must never reach the log detail");
  assert.ok(!JSON.stringify(detail).includes("a9999999"));

  const cast = safeDbErrorDetail({ cause: { code: "22P02", message: 'invalid input syntax for type uuid: "a1111111-1111-5111-8111-111111111111"' } });
  assert.equal(cast.sqlstate, "22P02");
  assert.match(cast.detail, /invalid input syntax for type uuid/);
  assert.ok(!cast.detail.includes("a1111111"), "quoted offending values must be redacted");

  const missingColumn = safeDbErrorDetail({ code: "42703", message: "column u.deleted_at does not exist" });
  assert.equal(missingColumn.sqlstate, "42703");
  assert.match(missingColumn.detail, /deleted_at/, "bare identifiers stay visible for diagnosis");

  assert.deepEqual(safeDbErrorDetail(new Error("boom")), { sqlstate: "unavailable", detail: "" });
  assert.deepEqual(safeDbErrorDetail(null), { sqlstate: "unavailable", detail: "" });
  assert.deepEqual(safeDbErrorDetail({ code: "42501", message: "password authentication failed for user secret-token" }),
    { sqlstate: "42501", detail: "" }, "credential-bearing messages are dropped entirely");
});

test("migration 0124 typefix: explicit casts, no widened grants, route diagnostics use safeDbErrorDetail", () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
  const sql0124 = read("drizzle/0124_specialist_onboarding_identity_read_typefix.sql");
  assert.match(sql0124, /spp\.national_code::text/, "varchar(10) -> text requires an explicit cast in RETURN QUERY (42804 otherwise)");
  assert.match(sql0124, /spp\.birth_date::timestamptz/);
  assert.doesNotMatch(sql0124, /GRANT[\s\S]{0,120}TO PUBLIC/, "EXECUTE must never be granted to PUBLIC");
  assert.doesNotMatch(sql0124, /GRANT (SELECT|UPDATE|INSERT|DELETE)[\s\S]{0,80}specialist_private_profiles/,
    "0124 must not issue any table/column grant on the private profiles table");
  assert.match(sql0124, /GRANT EXECUTE ON FUNCTION public\.karixo_specialist_onboarding_read_identity\(text,text,bigint,uuid,text\) TO karixo_runtime/);

  const route = read("src/app/api/specialists/me/onboarding-identity/route.ts");
  assert.equal([...route.matchAll(/safeDbErrorDetail\(cause\)/g)].length, 2,
    "both the degraded GET read and the POST failure path must log the extracted SQLSTATE detail");
});
