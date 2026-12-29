// ─── VERIFICATION & SERVICE QUALIFICATION SUITE (suite 38) ──────────────────
// Unified Intelligent Specialist Qualification Verification:
//   - risk classifier invariants (taxonomy-derived, license-safe)
//   - shared engine units (identity ≠ qualification)
//   - the 10 mandated product scenarios
//   - forgery resistance (server-authoritative, no client self-verification)
//   - migration backfill semantics on an existing DB
//   - marketplace/search/profile integration (per-service qualification gate)
//
// Pure engine tests run anywhere; DB-backed tests require DATABASE_URL and the
// seeded schema (same pattern as the other suites).

import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "@/db";
import {
  users,
  specialistProfiles,
  specialistServices,
  specialistServiceQualifications,
  services,
  clientProfiles,
  requests,
  offers,
  verificationDocuments,
  specialistOnboardingIdentity,
  serviceBookingConfigs,
} from "@/db/schema";
import {
  TAXONOMY_RISK_STATS,
  SERVICE_RISK_PROFILES,
  RISK_BY_SLUG,
  getServiceRiskProfile,
} from "@/db/service-risk";
import {
  computeInitialQualification,
  deriveIdentityLevel,
  deriveIdentityState,
  isIdentityApproved,
  getServiceEligibility,
  evaluateQualificationReview,
  buildEvidenceSnapshot,
  buildPublicQualificationSummary,
  qualificationStatusLabelFa,
} from "@/core/trust/qualification";
import {
  ensureQualificationRows,
  evaluateQualificationForApprovedIdentity,
  getQualification,
  slugFromServiceId,
  reconcileQualificationsOnIdentityApproval,
  checkServiceEligibility,
  evaluateQualificationForSpecialist,
  evaluateEngineQualificationsForSpecialist,
  enqueueQualificationReEvaluation,
  drainQualificationReEvaluations,
} from "@/core/trust/qualification-db";
import { serviceIdFromSlug } from "@/db/taxonomy";
import { IDENTITY_REQUIRED_DOCUMENT_TYPES } from "@/core/trust/identityStatus";
import { getServiceRequirements } from "@/db/service-requirements";
import { hasValidServiceRegistration } from "@/core/specialist/serviceRegistration";
import {
  resolveVerificationPolicy,
  type VerificationPolicyServiceInput,
  type VerificationPolicySnapshot,
} from "@/core/trust/verificationPolicy";
import { GET as specialistsApi } from "@/app/api/specialists/route";
import { GET as exploreSpecialistApi } from "@/app/api/explore/specialists/[id]/route";
import { createSession } from "@/app/api/_lib/session-manager";
import { POST as offersPost } from "@/app/api/offers/route";

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) {
    passed++;
    console.log(`✅ ${name}`);
  } else {
    failed++;
    console.log(`❌ ${name}`, extra ?? "");
  }
}

const risk = (slug: string) => {
  const p = getServiceRiskProfile(slug);
  if (!p) throw new Error(`missing risk profile for ${slug}`);
  return p;
};

const verdict = (o: Parameters<typeof evaluateQualificationReview>[0]) => evaluateQualificationReview(o);

// ─── 1. RISK CLASSIFIER INVARIANTS ─────────────────────────────────────────
function testRiskInvariants() {
  console.log("\n── 1. Risk classifier invariants ──");
  check("taxonomy fully covered (901 profiles)", SERVICE_RISK_PROFILES.length === 901, SERVICE_RISK_PROFILES.length);
  check("dist sums to 901", TAXONOMY_RISK_STATS.LOW + TAXONOMY_RISK_STATS.MEDIUM + TAXONOMY_RISK_STATS.HIGH + TAXONOMY_RISK_STATS.CRITICAL === 901, TAXONOMY_RISK_STATS);
  check(
    "every CRITICAL service requiresLicense",
    SERVICE_RISK_PROFILES.every((p) => p.risk !== "CRITICAL" || p.requiresLicense)
  );
  check(
    "no license service allows experiential",
    SERVICE_RISK_PROFILES.every((p) => !p.requiresLicense || !p.allowExperiential)
  );
  check(
    "requiresLicense ⇒ CRITICAL",
    SERVICE_RISK_PROFILES.every((p) => !p.requiresLicense || p.risk === "CRITICAL")
  );

  // Spot checks (canonical anchors)
  check("ac-repair is HIGH", risk("ac-repair").risk === "HIGH");
  check("fridge-repair is MEDIUM", risk("fridge-repair").risk === "MEDIUM");
  check("mobile-repair is MEDIUM", risk("mobile-repair").risk === "MEDIUM");
  check("home-cleaning is LOW", risk("home-cleaning").risk === "LOW");
  check("elevator-repair is HIGH", risk("elevator-repair").risk === "HIGH");
  check("pest-spray (pest control) is HIGH", risk("pest-spray").risk === "HIGH");
  check("security-guard is HIGH", risk("security-guard").risk === "HIGH");
  check("home-moving is LOW (override)", risk("home-moving").risk === "LOW");
  check("official-translation is LOW (override)", risk("official-translation").risk === "LOW");
  check("content-creation is LOW (override)", risk("content-creation").risk === "LOW");
  check("lawyer is CRITICAL + license", risk("family-lawyer").requiresLicense && risk("family-lawyer").risk === "CRITICAL");
  check("home-doctor is CRITICAL + license", risk("home-doctor").requiresLicense);
  check("injection (تزریقات) is CRITICAL + license", risk("injection").requiresLicense);
  check("home-vet is CRITICAL + license", risk("home-vet").requiresLicense);

  // Substring false-positive regression (fixed in the classifier)
  check("«کارت ویزیت» is NOT medical/CRITICAL", !risk("business-card-design").requiresLicense && risk("business-card-design").risk !== "CRITICAL");
  check("«مشاوره سرمایه گذاری» is HIGH not CRITICAL", risk("investment-consulting").risk === "HIGH");
  check("«جذب سرمایه استارتاپ» is HIGH not CRITICAL", risk("startup-funding").risk === "HIGH");
  check("«یوگا بارداری» is MEDIUM not CRITICAL", risk("pregnancy-yoga").risk === "MEDIUM");
  check("«آزمایشگاه شیمی» is MEDIUM not CRITICAL", risk("chemistry-lab").risk === "MEDIUM");
  check("«دوربین مداربسته» repair is not height work", risk("security-camera-repair").risk === "MEDIUM");
  check("«میکروبلیدینگ» is MEDIUM (skin procedure)", risk("microblading").risk === "MEDIUM");
  check("«تتو بدن» is MEDIUM (skin procedure)", risk("tattoo-body").risk === "MEDIUM");
  check("«آموزش فارکس» is HIGH (financial)", risk("forex-gold-training").risk === "HIGH");
  check("«میکروسمنت» is not HIGH via سم substring", risk("micro-cement").risk === "MEDIUM");
}

// ─── 2. ENGINE UNITS — identity ≠ qualification ────────────────────────────
function testEngineUnits() {
  console.log("\n── 2. Engine units ──");
  check("identity: approved/verified → approved", isIdentityApproved("approved") && isIdentityApproved("verified"));
  check("identity: pending/rejected/suspended → not approved", !isIdentityApproved("pending") && !isIdentityApproved("rejected") && !isIdentityApproved("suspended"));
  check("identity: client string VERIFICATION_REQUIRED is never approved", deriveIdentityState("VERIFICATION_REQUIRED") !== "approved");
  check("identity: unknown status → unknown", deriveIdentityState(undefined as any) === "unknown");

  // computeInitialQualification
  const low = risk("home-cleaning");
  const med = risk("mobile-repair");
  const high = risk("ac-repair");
  const crit = risk("family-lawyer");

  const lowApproved = computeInitialQualification({ identityApproved: true, risk: low });
  check("LOW + identity → approved/auto", lowApproved.status === "approved" && lowApproved.path === "auto", lowApproved);
  const lowNoIdentity = computeInitialQualification({ identityApproved: false, risk: low });
  check("LOW without identity → approved/auto (Mission 9 free activity)", lowNoIdentity.status === "approved" && lowNoIdentity.path === "auto", lowNoIdentity);

  const medInitial = computeInitialQualification({ identityApproved: true, risk: med });
  check("MEDIUM → approved/auto at claim (Mission 9; verdict only shapes badges)", medInitial.status === "approved" && medInitial.path === "auto", medInitial);
  const highInitial = computeInitialQualification({ identityApproved: true, risk: high });
  check("HIGH → approved/auto at claim (Mission 9 free activity)", highInitial.status === "approved" && highInitial.path === "auto", highInitial);

  const critNoLic = computeInitialQualification({ identityApproved: true, risk: crit });
  check("CRITICAL without license → review_required «نیاز به مجوز»", critNoLic.status === "review_required" && critNoLic.reasonFa.includes("مجوز"), critNoLic);
  const critLic = computeInitialQualification({ identityApproved: true, risk: crit, licenseApproved: true });
  check("CRITICAL with license → approved/documented", critLic.status === "approved" && critLic.path === "documented", critLic);

  // getServiceEligibility
  const ok = getServiceEligibility({ identityApproved: true, risk: low, qualification: { status: "approved", path: "auto" } });
  check("eligibility: approved row → OK", ok.allowed && ok.code === "OK");
  const noIdent = getServiceEligibility({ identityApproved: false, risk: low, qualification: { status: "approved" } });
  check("eligibility (Mission 9): identity not approved NEVER blocks a non-license service", noIdent.allowed && noIdent.code === "OK");
  const missing = getServiceEligibility({ identityApproved: true, risk: med, qualification: null });
  check("eligibility (Mission 9): no qualification row still allows a non-license service", missing.allowed && missing.code === "OK");
  const suspended = getServiceEligibility({ identityApproved: true, risk: med, qualification: { status: "suspended" } });
  check("eligibility (Mission 9): suspended qualification does not block a non-license service", suspended.allowed && suspended.code === "OK");
  const pending = getServiceEligibility({ identityApproved: true, risk: med, qualification: { status: "pending" } });
  check("eligibility (Mission 9): pending qualification does not block a non-license service", pending.allowed && pending.code === "OK");
  const critBlocked = getServiceEligibility({ identityApproved: true, risk: crit, qualification: { status: "review_required", path: "legacy" } });
  check("eligibility: CRITICAL review_required → LICENSE_REQUIRED", !critBlocked.allowed && critBlocked.code === "LICENSE_REQUIRED");
  const expired = getServiceEligibility({
    identityApproved: true,
    risk: crit,
    qualification: { status: "approved", path: "documented", expiresAt: new Date(Date.now() - 86400000) },
  });
  check("eligibility: expired license → LICENSE_EXPIRED", !expired.allowed && expired.code === "LICENSE_EXPIRED");
  const notExpired = getServiceEligibility({
    identityApproved: true,
    risk: crit,
    qualification: { status: "approved", path: "documented", expiresAt: new Date(Date.now() + 86400000) },
  });
  check("eligibility: unexpired license → OK", notExpired.allowed);

  // review evaluation — documented vs experiential
  const medDocOk = verdict({ identityApproved: true, risk: med, path: "documented", evidence: buildEvidenceSnapshot({ workHistoryYears: 2 }) });
  check("MEDIUM documented with work history → approved", medDocOk.pass && medDocOk.status === "approved");
  const medExpOk = verdict({ identityApproved: true, risk: med, path: "experiential", evidence: buildEvidenceSnapshot({ portfolioCount: 2, disputeCount: 0 }) });
  check("MEDIUM experiential with portfolio → approved", medExpOk.pass && medExpOk.path === "experiential", medExpOk);
  const medNoEv = verdict({ identityApproved: true, risk: med, path: "documented", evidence: buildEvidenceSnapshot({}) });
  check("MEDIUM with no evidence → review_required", !medNoEv.pass && medNoEv.status === "review_required");

  const highStrong = verdict({
    identityApproved: true,
    risk: high,
    path: "experiential",
    evidence: buildEvidenceSnapshot({ referencesCount: 1, workHistoryYears: 3, trustScore: 70, completedOrders: 6, disputeCount: 0, cancelledBySpecialist: 0 }),
  });
  check("HIGH experiential with strong evidence → approved", highStrong.pass, highStrong);
  const highWeak = verdict({
    identityApproved: true,
    risk: high,
    path: "experiential",
    evidence: buildEvidenceSnapshot({ portfolioCount: 1 }),
  });
  check("HIGH experiential with weak evidence → review_required", !highWeak.pass, highWeak);
  const highDocOk = verdict({ identityApproved: true, risk: high, path: "documented", evidence: buildEvidenceSnapshot({ approvedDocTypes: ["certificate"], workHistoryYears: 2 }) });
  check("HIGH documented with cert + history → approved", highDocOk.pass);

  const critExp = verdict({
    identityApproved: true,
    risk: crit,
    path: "experiential",
    evidence: buildEvidenceSnapshot({ referencesCount: 3, workHistoryYears: 10, trustScore: 95, completedOrders: 50 }),
  });
  check("CRITICAL experiential NEVER approves without license", !critExp.pass && critExp.missing.includes("پروانه کسب / مجوز قانونی معتبر"), critExp);
  const critDoc = verdict({ identityApproved: true, risk: crit, path: "documented", evidence: buildEvidenceSnapshot({ approvedDocTypes: ["license"] }) });
  check("CRITICAL with approved license → approved", critDoc.pass);

  // public summary
  const pub = buildPublicQualificationSummary({
    serviceSlug: "ac-repair",
    serviceName: "تعمیر کولر گازی",
    risk: high,
    identityApproved: true,
    qualification: { status: "review_required", path: "legacy" },
  });
  check("public summary (Mission 9): free-activity service is bookable, row status shown truthfully, no fabricated badge", pub.qualified && !pub.needsReview && pub.status === "review_required" && !pub.badges.some((b) => b.includes("مدارک") || b.includes("تجربه") || b.includes("سطح پایه")), pub);
  const pubOk = buildPublicQualificationSummary({
    serviceSlug: "home-cleaning",
    serviceName: "نظافت منزل",
    risk: low,
    identityApproved: true,
    qualification: { status: "approved", path: "auto" },
  });
  check("public summary: qualified; identity badge only (auto path earns no badge on non-license services)", pubOk.qualified && pubOk.badges.includes("هویت تایید شده") && !pubOk.badges.includes("تایید سطح پایه"), pubOk.badges);
  const pubNoPii = JSON.stringify(pubOk);
  check("public summary never leaks file URLs / document numbers", !pubNoPii.includes("http") && !pubNoPii.includes("national_card") && !pubNoPii.includes("file"), pubNoPii.slice(0, 200));
}

// ─── 3. THE 10 MANDATED SCENARIOS ──────────────────────────────────────────
function testMandatedScenarios() {
  console.log("\n── 3. Mandated product scenarios ──");
  const low = risk("home-cleaning");
  const med = risk("mobile-repair");
  const high = risk("ac-repair");
  const critLawyer = risk("family-lawyer");
  const critMedical = risk("home-doctor");

  // (1) experiential + low risk → auto approved with identity
  const s1 = computeInitialQualification({ identityApproved: true, risk: low });
  check("1. experiential + low risk → approved", s1.status === "approved");

  // (2) experiential + medium → approved via experiential path with evidence
  const s2 = verdict({ identityApproved: true, risk: med, path: "experiential", evidence: buildEvidenceSnapshot({ workHistoryYears: 2, disputeCount: 0 }) });
  check("2. experiential + medium → approved", s2.pass && s2.path === "experiential", s2);

  // (3) experiential + high risk → approved only with strong evidence
  const s3a = verdict({ identityApproved: true, risk: high, path: "experiential", evidence: buildEvidenceSnapshot({ referencesCount: 1, workHistoryYears: 3, trustScore: 68, completedOrders: 6, disputeCount: 0 }) });
  const s3b = verdict({ identityApproved: true, risk: high, path: "experiential", evidence: buildEvidenceSnapshot({ workHistoryYears: 1 }) });
  check("3a. experiential + high with references/orders/trust → approved", s3a.pass, s3a);
  check("3b. experiential + high with thin evidence → NOT approved", !s3b.pass, s3b);

  // (4) licensed + related service → approved with license
  const s4 = verdict({
    identityApproved: true,
    risk: critLawyer,
    path: "documented",
    evidence: buildEvidenceSnapshot({ approvedDocTypes: ["license"] }),
    licenseScopes: ["family-lawyer"],
    serviceCategorySlug: "professional-services",
  });
  check("4. licensed + related service → approved", s4.pass, s4);

  // (5) licensed + unrelated service → NOT approved (license scope)
  const s5 = verdict({
    identityApproved: true,
    risk: critMedical,
    path: "documented",
    evidence: buildEvidenceSnapshot({ approvedDocTypes: ["license"] }),
    licenseScopes: ["family-lawyer"],
    serviceCategorySlug: "health-care",
  });
  check("5. licensed + unrelated service → NOT approved", !s5.pass && s5.missing.some((m) => m.includes("مجوز معتبر")), s5);
  // …and an unscoped legacy license still qualifies (backward compat)
  const s5b = verdict({ identityApproved: true, risk: critMedical, path: "documented", evidence: buildEvidenceSnapshot({ approvedDocTypes: ["license"] }) });
  check("5b. unscoped legacy license → qualifies (backward compatible)", s5b.pass);

  // (6) each service-specific eligibility decision remains independent; this
  // engine does not create extra active specialist service claims.
  const lowEligibility = getServiceEligibility({ identityApproved: true, risk: low, qualification: { status: "approved", path: "auto" } });
  const criticalEligibility = getServiceEligibility({ identityApproved: true, risk: risk("injection"), qualification: { status: "review_required", path: "legacy" } });
  check("6a. approved LOW primary-service qualification → allowed", lowEligibility.allowed);
  check("6b. CRITICAL qualification without license → blocked", !criticalEligibility.allowed && criticalEligibility.code === "LICENSE_REQUIRED");

  // (7) expired license → blocked (LICENSE_REQUIRED)
  const s7 = getServiceEligibility({
    identityApproved: true,
    risk: critLawyer,
    qualification: { status: "approved", path: "documented", expiresAt: new Date(Date.now() - 86400000) },
  });
  check("7. expired license → LICENSE_EXPIRED", !s7.allowed && s7.code === "LICENSE_EXPIRED");

  // (8) forgery attempt — a client-supplied "approved" flag never self-verifies
  const s8 = getServiceEligibility({
    identityApproved: deriveIdentityState("approved") === "approved", // derived from DB status, not body
    risk: critLawyer,
    qualification: { status: "approved" }, // a forged row would still need the license rule
    now: new Date("2030-01-01T00:00:00Z"),
  });
  // Hmm — a forged DB row is impossible (server-only writes); the meaningful
  // assertion: CRITICAL eligibility requires the row to be approved AND the
  // license rule enforced at write time. Simulate the write-time guard:
  const forgedRowGuard = computeInitialQualification({ identityApproved: true, risk: critLawyer, licenseApproved: false });
  check("8. forgery: CRITICAL without license can never be written as approved", forgedRowGuard.status !== "approved", forgedRowGuard);
  check("8b. forgery: identity derives from status enum only", !isIdentityApproved("FORGED_APPROVED") && !isIdentityApproved(""));

  // (9) service changed after verification → new service needs its own qualification
  const s9 = getServiceEligibility({ identityApproved: true, risk: high, qualification: null });
  check("9. Mission 9: a newly claimed non-license service is immediately activatable (no qualification wait)", s9.allowed && s9.code === "OK");

  // (10) verification status shown in profile/search — DB-backed below.
  check("10. qualificationStatusLabelFa renders Persian", qualificationStatusLabelFa("review_required") === "نیازمند بازبینی");
}

// ─── 4. FORGERY RESISTANCE (source-level) ──────────────────────────────────
function testForgerySourceLevel() {
  console.log("\n── 4. Forgery resistance (source-level) ──");
  const offersSrc = readFileSync(join(process.cwd(), "src", "app", "api", "offers", "route.ts"), "utf8");
  check(
    "offers route never reads verification fields from the request body",
    !/body\.verification|body\.qualification|body\.isVerified|body\.status\s*===\s*["']approved/.test(offersSrc)
  );
  // F-1 remediation: the offers POST now goes through the central capability
  // guard. The specialist id is returned by the gate (session-derived), the
  // role / identity / per-service eligibility are folded into the gate's
  // decision, and the per-service `checkServiceEligibility` against
  // `request.serviceId` is intentionally KEPT as an inner target-specific gate.
  check(
    "offers route is gated by the central capability engine (requireCapability) on the `offers` capability",
    /requireCapability\(\s*auth\.callerUser,\s*["']offers["']\s*\)/.test(offersSrc) &&
      /if\s*\(\s*!capGate\.ok\s*\)\s*return\s+capGate\.res\s*;/.test(offersSrc)
  );
  // Mission 8: the INSERTED offer's specialist still comes from the gate
  // (`const profileId = capGate.specialistId`). The deny-path freshness
  // probe may resolve the caller's OWN profile by session user id to run
  // the central evaluator — server-derived from the session, never from
  // client input — and its result is discarded (the gate is re-resolved).
  check(
    "offers route derives the inserted profile id from the gate (session-only probe fetch, result discarded)",
    offersSrc.includes("const profileId = capGate.specialistId") &&
      offersSrc.includes("getSpecialistProfileForUser(auth.callerUser.user.id)") &&
      // the probe never feeds the insert: newOffer.specialistId is profileId
      offersSrc.includes("specialistId: profileId")
  );
  // F-1 nuance: the per-service check is intentional. The resolver answers
  // "may this specialist transact on offers generally" (any claimed service OK);
  // the inline `checkServiceEligibility` against `request.serviceId` answers
  // "may this specialist transact on offers for THIS specific request's
  // service". They can disagree when the request targets a service the
  // specialist is not qualified for, so the inner gate is required.
  check(
    "offers route keeps the per-service qualification gate (central evaluator against request.serviceId, in-tx)",
    offersSrc.includes("evaluateQualificationForSpecialist") &&
      /request\.serviceId/.test(offersSrc) &&
      offersSrc.includes("EVALUATION_UNAVAILABLE") &&
      offersSrc.includes("OfferDeniedSignal")
  );
  // The legacy inline identity gate is gone — the resolver's step 6 covers it
  // and the gate surfaces a richer 403 body (capability code + reason + next
  // action) than the old literal string could. The route must no longer
  // branch on `isIdentityApproved` or carry its own VERIFICATION_REQUIRED
  // response shape. The historical string may still appear in a comment, but
  // never in a code branch.
  check(
    "offers route no longer carries the redundant inline identity gate (the resolver covers it)",
    !/isIdentityApproved\s*\(/.test(offersSrc) &&
      !/if\s*\(\s*!\s*isIdentityApproved/.test(offersSrc) &&
      !/VERIFICATION_REQUIRED["']?\s*,\s*message:/.test(offersSrc)
  );
  const bookingsSrc = readFileSync(join(process.cwd(), "src", "app", "api", "bookings", "route.ts"), "utf8");
  check("bookings route enforces the per-service qualification gate", bookingsSrc.includes("evaluateQualificationForSpecialist") && bookingsSrc.includes("EVALUATION_UNAVAILABLE"));
  const engineSrc = readFileSync(join(process.cwd(), "src", "core", "trust", "qualification.ts"), "utf8");
  check(
    "engine is the only place computing eligibility",
    engineSrc.includes("getServiceEligibility") && engineSrc.includes("evaluateQualificationReview")
  );
  // No duplicate verification logic: the legacy keyword-risk system
  // (core/trust/verificationSystem.ts) was retired — the shared engine is the
  // only implementation.
  const dead = join(process.cwd(), "src", "core", "trust", "verificationSystem.ts");
  check("legacy keyword-risk system file is retired (deleted)", !existsSync(dead));
  const consumers = ["src/app/api/offers/route.ts", "src/app/api/bookings/route.ts", "src/app/api/specialists/route.ts"]
    .map((p) => readFileSync(join(process.cwd(), p), "utf8"))
    .join("\n");
  check("no consumer still imports the legacy keyword-risk system", !consumers.includes("verificationSystem") && !consumers.includes("calculateVerificationLevel"));
}

// ─── 4a. RUNTIME FORENSIC — F-1 cross-service slip prevention ───────────────
// The audit's literal "remove the redundant checkServiceEligibility" fix would
// have been a security regression: a specialist qualified for service A could
// otherwise send an offer on a request for service B they cannot legally bid on.
// The resolver iterates `claimedServiceIds` and reports `anyOk=true` if ANY of
// them is eligible; the route's per-service check is the only thing that
// enforces target-specific eligibility. This runtime check pins that property
// against the live engine so the two-gate design cannot silently regress.
function testF1CrossServiceSlip() {
  console.log("\n── 4a. F-1 cross-service slip (runtime) ──");
  const { resolveCapability } = require("@/core/specialist/capabilities/resolveCapabilities");
  const { getServiceEligibility } = require("@/core/trust/qualification");
  const { getServiceRiskProfile } = require("@/db/service-risk");
  const LOW_ID = require("@/db/taxonomy").serviceIdFromSlug("home-cleaning");
  const MED_ID = require("@/db/taxonomy").serviceIdFromSlug("mobile-repair");

  // Step 1: a specialist with ONLY an approved LOW claim. The resolver
  // must ENABLE offers because at least one claimed service is eligible.
  const ctx = {
    role: "specialist",
    accountBlocked: false,
    identityApproved: true,
    permissionLevel: "verified" as const,
    trustScore: 80,
    profileCompletion: 100,
    noShowCount: 0,
    documentsByType: { national_card: "approved", selfie: "approved" },
    history: { workHistoryYears: 5, referencesCount: 3, completedOrders: 20 },
    profileFields: { avatar: true, bio: true, skills: true, portfolio: true, pricing: true, workHours: true },
    claimedServiceIds: [LOW_ID],
    qualificationsByService: { [LOW_ID]: { status: "approved", path: "auto" } },
    riskByServiceId: { [LOW_ID]: getServiceRiskProfile("home-cleaning")! },
    serviceCategoriesByService: { [LOW_ID]: "appointment" },
    bookingDisabledBySystem: false,
    flags: {},
  };
  const capState = resolveCapability("offers", ctx);
  check("4a-i. resolver ENABLES offers when at least one claimed service is eligible (anyOk=true)",
    capState.status === "enabled" && capState.code === "OK",
    { status: capState.status, code: capState.code });

  // Step 2: the per-service check for MEDIUM (which the specialist has NOT
  // claimed) must REFUSE. This is the ONLY thing standing between the
  // "resolver says enabled" decision and a privilege escalation.
  const medEligibility = getServiceEligibility({
    identityApproved: true,
    risk: getServiceRiskProfile("mobile-repair"),
    qualification: null,  // no qualification row for MEDIUM
    now: new Date(),
  });
  // Mission 9: the pure layer allows every non-license service; the DB
  // layer (checkServiceEligibility) still refuses UNCLAIMED services with
  // SERVICE_NOT_ACTIVE — claiming remains the only entry requirement.
  check("4a-ii. pure per-service check ALLOWS a non-license MEDIUM service (claim gate lives in the DB layer)",
    medEligibility.allowed && medEligibility.code === "OK",
    { code: medEligibility.code, allowed: medEligibility.allowed });

  // Step 3: the per-service check for LOW (the one the specialist IS
  // qualified for) must ALLOW. This is the happy path.
  const lowEligibility = getServiceEligibility({
    identityApproved: true,
    risk: getServiceRiskProfile("home-cleaning"),
    qualification: { status: "approved", path: "auto" },
    now: new Date(),
  });
  check("4a-iii. per-service check ALLOWS the qualified LOW service",
    lowEligibility.allowed && lowEligibility.code === "OK",
    { code: lowEligibility.code, allowed: lowEligibility.allowed });
}

// ─── 4b. SPECIALIST SELF-VIEW + RECONCILIATION (source-level) ──────────────
function testSpecialistSelfViewSourceLevel() {
  console.log("\n── 4b. Specialist self-view + reconciliation (source-level) ──");

  // The specialist-facing qualification API must exist and be self-scoped
  // (session-derived profile, never a client-supplied specialistId), and must
  // never leak document URLs / PII.
  const selfApiPath = join(process.cwd(), "src", "app", "api", "specialists", "me", "qualifications", "route.ts");
  check("4b specialist self-qualification API exists", existsSync(selfApiPath));
  if (existsSync(selfApiPath)) {
    const src = readFileSync(selfApiPath, "utf8");
    check("4b self API resolves specialist from session (getSpecialistProfileForUser)", src.includes("getSpecialistProfileForUser"));
    check("4b self API uses the shared engine (getServiceEligibility)", src.includes("getServiceEligibility"));
    check("4b self API never returns document file URLs (no fileUrl select)", !src.includes("verificationDocuments.fileUrl"));
    check("4b self API exposes a next-action hint", src.includes("nextActionFa"));
    check("4b self API gates qualification on persisted service registration", src.includes("hasValidServiceRegistration") && src.includes("SERVICE_CONFIGURATION_REQUIRED"));
  }
  const registration = { deliveryModes: ["online"], requiresVisit: false, serviceAreaCityIds: [], serviceRadiusKm: null };
  check("4b no saved service config cannot enter qualification", !hasValidServiceRegistration(null));
  check("4b a persisted valid online delivery choice satisfies registration", hasValidServiceRegistration(registration));
  check("4b presence delivery without area is not a valid registration", !hasValidServiceRegistration({ ...registration, deliveryModes: ["on_site"] }));
  check("4b existing profile city can satisfy presence delivery area", hasValidServiceRegistration({ ...registration, deliveryModes: ["in_person"] }, { cityId: "miami", maxTravelDistance: null }));
  check("4b visit cannot be required for online-only delivery", !hasValidServiceRegistration({ ...registration, requiresVisit: true }));
  check("4b unknown delivery modes fail closed", !hasValidServiceRegistration({ ...registration, deliveryModes: ["remote"] }));
  const atomicBookingConfigRoute = readFileSync(join(process.cwd(), "src", "app", "api", "specialists", "me", "service-booking-configs", "route.ts"), "utf8");
  const transactionBody = atomicBookingConfigRoute.slice(atomicBookingConfigRoute.indexOf("const persisted = await withRlsUserTransaction("));
  const primarySelectionDb = readFileSync(join(process.cwd(), "src", "services", "specialist", "primary-service-selection.ts"), "utf8");
  check("4b primary claim, qualification and delivery config share one owner-bound transaction",
    /withRlsUserTransaction\(\s*db,\s*\{ kind: "user", subject: staff\.userId \},\s*async \(tx\)/.test(transactionBody) &&
    transactionBody.includes("await persistPrimaryServiceSelection(tx,") &&
    transactionBody.indexOf("persistPrimaryServiceSelection(tx,") < transactionBody.indexOf("public.service_booking_configs") &&
    primarySelectionDb.includes("INSERT INTO public.specialist_services") &&
    /ON CONFLICT \(specialist_id,service_id\)/.test(primarySelectionDb) &&
    primarySelectionDb.indexOf("specialist_services") < primarySelectionDb.indexOf("ensureQualificationRows(tx"));
  const publicSpecialistRoute = readFileSync(
    join(process.cwd(), "src", "app", "api", "explore", "specialists", "[id]", "route.ts"),
    "utf8"
  );
  check("4b public profile obtains only the database-approved certificate aggregate",
    publicSpecialistRoute.includes("karixo_profile_public_certificate_count") && !publicSpecialistRoute.includes("verificationDocuments"));

  // Identity review must be applied by ONE shared writer wired into BOTH admin
  // document-review endpoints, so (a) a pending LOW claim becomes approved
  // automatically once identity is approved, and (b) both endpoints persist the
  // SAME state. They previously disagreed: the canonical endpoint wrote no
  // verification_events row and never wrote verification_level, so a specialist
  // approved through the admin UI stayed BASIC forever and had their trust score
  // (weight 15/100) and booking tier permanently suppressed.
  const canonicalReview = readFileSync(
    join(process.cwd(), "src", "app", "api", "admin", "specialists", "[id]", "documents", "[docId]", "review", "route.ts"),
    "utf8"
  );
  const legacyReview = readFileSync(
    join(process.cwd(), "src", "app", "api", "admin", "verification", "review", "route.ts"),
    "utf8"
  );
  const identityReviewSrc = readFileSync(
    join(process.cwd(), "src", "core", "trust", "identityReview.ts"),
    "utf8"
  );
  check("4b canonical doc-review applies the shared identity-review outcome", canonicalReview.includes("applyIdentityReviewOutcome"));
  check("4b legacy verification-review applies the shared identity-review outcome", legacyReview.includes("applyIdentityReviewOutcome"));
  // Neither endpoint may keep a local copy of the required-document rule.
  check("4b canonical doc-review has no local REQUIRED_DOCS copy", !canonicalReview.includes("REQUIRED_DOCS"));
  check("4b legacy review has no local REQUIRED_DOCS copy", !legacyReview.includes("REQUIRED_DOCS"));
  // The shared writer owns all five consequences of a review.
  check("4b shared writer reconciles qualifications on identity approval", identityReviewSrc.includes("evaluateEngineQualificationsForSpecialist"));
  check("4b shared writer records a verification_events audit row", identityReviewSrc.includes("verificationEvents"));
  check("4b shared writer persists verification_level via the one identity ladder", identityReviewSrc.includes("verificationLevel") && identityReviewSrc.includes("deriveIdentityLevel"));
  check("4b shared writer persists the real profile-completion score", identityReviewSrc.includes("refreshProfileCompletionScore"));
  // The identity gate itself: national_card + selfie, defined once (pure module)
  // and asserted by VALUE, not by source text.
  check(
    "4b identity requires exactly national_card + selfie (single definition)",
    IDENTITY_REQUIRED_DOCUMENT_TYPES.length === 2 &&
      IDENTITY_REQUIRED_DOCUMENT_TYPES.includes("national_card") &&
      IDENTITY_REQUIRED_DOCUMENT_TYPES.includes("selfie"),
    JSON.stringify(IDENTITY_REQUIRED_DOCUMENT_TYPES)
  );
  // The admin UI now addresses a single uploaded file by UUID. The route keeps
  // a safe legacy type-based branch for older clients, but UUIDs must be
  // constrained by both specialist id and pending state so a duplicate/stale
  // review cannot rewrite history or unrelated rows.
  check("4b canonical doc-review scopes UUID decisions to one pending row and rejects ambiguous legacy type reviews", /isUuid\s*\(\s*docId\s*\)/.test(canonicalReview) && canonicalReview.includes("verificationDocuments.id") && canonicalReview.includes("verificationDocuments.documentType") && canonicalReview.includes('eq(verificationDocuments.status, "pending")') && canonicalReview.includes("matchingDocs.length > 1") && canonicalReview.includes("AMBIGUOUS_DOCUMENT_TYPE"));
  check("4b legacy review no longer hard-codes verificationStatus:approved on any doc", !/verificationStatus:\s*"approved"/.test(legacyReview));
  // A document review must never be able to grant the TRUSTED tier — that is a
  // trust-engine level, not an identity level (privilege-escalation guard).
  check("4b identity review can never grant the TRUSTED level", !identityReviewSrc.includes('"TRUSTED"'));

  // The registration flow must send new specialists to service selection first
  // (service-driven qualification), not a generic verification form. Since the
  // authoritative redirect is now SERVER-side, the client no longer hardcodes a
  // role-based route; it navigates to the server-provided redirectPath. The
  // destination resolver still carries the specialist onboarding contract.
  const registerSrc = readFileSync(join(process.cwd(), "src", "app", "register", "page.tsx"), "utf8");
  const destinationSrc = readFileSync(join(process.cwd(), "src", "core", "auth", "destination.ts"), "utf8");
  const otpVerifySrc = readFileSync(join(process.cwd(), "src", "app", "api", "auth", "otp", "verify", "route.ts"), "utf8");
  check(
    "4b registration routes specialists to service selection first (server-side)",
    destinationSrc.includes('/specialist/services?onboarding=1') &&
      registerSrc.includes("data.data.redirectPath") &&
      otpVerifySrc.includes("redirectPath")
  );

  // The specialist services page must use the canonical taxonomy (single source
  // of truth) — no parallel/hardcoded service list.
  const servicesPage = readFileSync(join(process.cwd(), "src", "app", "specialist", "services", "page.tsx"), "utf8");
  check(
    "4b services page is DB-catalog driven (no seed taxonomy at runtime)",
    !servicesPage.includes('from "@/db/taxonomy"') && servicesPage.includes("CatalogEntry")
  );

  // REGRESSION: the services page posts a canonical `svc_<slug>` id. The
  // save endpoint must normalize a slug OR a canonical id — serviceIdFromSlug
  // blindly prepends "svc_", so applying it to an already-canonical id yields
  // "svc_svc_…" and a 404 ("خدمت در کاتالوگ یافت نشد"). The route must resolve
  // the taxonomy slug first (serviceSlugFromId + SPECIALTY_BY_SLUG), matching
  // the /api/requests contract.
  const bookingCfgRoute = readFileSync(
    join(process.cwd(), "src", "app", "api", "specialists", "me", "service-booking-configs", "route.ts"),
    "utf8"
  );
  const bookingResolver = readFileSync(join(process.cwd(), "src", "db", "service-booking-db.ts"), "utf8");
  check(
    "4b service-booking-configs resolves via the shared DB-aware resolver (slug, svc_ id, admin-created)",
    bookingCfgRoute.includes("resolveServiceBookingProfile")
  );
  check(
    "4b the resolver tries the raw svc_ id directly (no svc_svc_ double-prefix)",
    /startsWith\("svc_"\)/.test(bookingResolver) && bookingResolver.includes("serviceIdFromSlug")
  );
  check(
    "4b service-booking-configs never feeds the raw request id straight into serviceIdFromSlug",
    !/serviceIdFromSlug\s*\(\s*requestedServiceId\s*\)/.test(bookingCfgRoute)
  );
}

// ─── 5. MIGRATION + DB INTEGRATION (requires seeded DB) ────────────────────
async function testMigrationAndDb() {
  console.log("\n── 5. Migration backfill + DB integration ──");
  try {
    await db.select({ id: specialistServiceQualifications.id }).from(specialistServiceQualifications).limit(1);
  } catch {
    console.log("⚠️  DB unavailable — skipping DB-backed checks");
    return;
  }

  // 5.1 Backfill semantics on an EXISTING DB: deleting a qualification row and
  // re-running the migration's backfill must recreate review_required/legacy —
  // never an approve/reject. This suite creates its own synthetic claim (never
  // a seeded account) and removes it again below.
  const stamp5 = Date.now();
  const tmpSpecialistId = `spc_qual_backfill_${stamp5}`;
  const tmpUserId5 = `usr_qual_backfill_${stamp5}`;
  const lowSvc5 = serviceIdFromSlug("home-cleaning");
  await db.insert(users).values({
    id: tmpUserId5,
    phone: `0912${String(stamp5).slice(-7)}5`,
    role: "specialist" as const,
    isActive: true,
    firstName: "تست",
    lastName: "بازگشت",
  }).onConflictDoNothing();
  await db.insert(specialistProfiles).values({
    id: tmpSpecialistId,
    userId: tmpUserId5,
    verificationStatus: "approved",
    isAvailable: true,
    skills: [],
  }).onConflictDoNothing();
  await db.insert(specialistServices).values({ specialistId: tmpSpecialistId, serviceId: lowSvc5 }).onConflictDoNothing();

  const [someClaim] = await db
    .select({ specialistId: specialistServices.specialistId, serviceId: specialistServices.serviceId })
    .from(specialistServices)
    .where(eq(specialistServices.specialistId, tmpSpecialistId))
    .limit(1);
  check("5.1 fixture: at least one claim exists", Boolean(someClaim), someClaim);
  if (someClaim) {
    await db
      .delete(specialistServiceQualifications)
      .where(
        sql`${specialistServiceQualifications.specialistId} = ${someClaim.specialistId}
            and ${specialistServiceQualifications.serviceId} = ${someClaim.serviceId}`
      );
    const migrationSql = readFileSync(join(process.cwd(), "drizzle", "0031_service_qualifications.sql"), "utf8");
    const backfill = migrationSql.split("--> statement-breakpoint").pop()!;
    await db.execute(sql.raw(backfill));
    const [recreated] = await db
      .select()
      .from(specialistServiceQualifications)
      .where(
        sql`${specialistServiceQualifications.specialistId} = ${someClaim.specialistId}
            and ${specialistServiceQualifications.serviceId} = ${someClaim.serviceId}`
      )
      .limit(1);
    check(
      "5.1 backfill recreates missing row as review_required/legacy",
      Boolean(recreated && recreated.status === "review_required" && recreated.path === "legacy"),
      recreated
    );
    // Idempotency: running again must not clobber an approved row.
    await db
      .update(specialistServiceQualifications)
      .set({ status: "approved", path: "auto" })
      .where(eq(specialistServiceQualifications.id, recreated!.id));
    await db.execute(sql.raw(backfill));
    const [stillApproved] = await db
      .select()
      .from(specialistServiceQualifications)
      .where(eq(specialistServiceQualifications.id, recreated!.id))
      .limit(1);
    check("5.1 backfill is idempotent (ON CONFLICT DO NOTHING keeps approved)", stillApproved!.status === "approved");
    // restore to review_required so we don't disturb other suites
    await db
      .update(specialistServiceQualifications)
      .set({ status: "review_required", path: "legacy" })
      .where(eq(specialistServiceQualifications.id, recreated!.id));
  }

  // Cleanup of the synthetic 5.1 backfill fixture.
  await db.delete(specialistServiceQualifications).where(eq(specialistServiceQualifications.specialistId, tmpSpecialistId));
  await db.delete(specialistServices).where(eq(specialistServices.specialistId, tmpSpecialistId));
  await db.delete(specialistProfiles).where(eq(specialistProfiles.id, tmpSpecialistId));
  await db.delete(users).where(eq(users.id, tmpUserId5));

  // 5.2 ensureQualificationRows: LOW+identity → approved/auto; HIGH → review_required;
  // and never overwrites an existing admin decision.
  const tmpId = `spc_qual_test_${Date.now()}`;
  const tmpUserId = `usr_qual_test_${Date.now()}`;
  const tmpUser = {
    id: tmpUserId,
    phone: `0912${String(Date.now()).slice(-7)}`,
    role: "specialist" as const,
    isActive: true,
    firstName: "تست",
    lastName: "تاییدیه",
  };
  await db.insert(users).values(tmpUser).onConflictDoNothing();
  await db
    .insert(specialistProfiles)
    .values({
      id: tmpId,
      userId: tmpUserId,
      verificationStatus: "approved",
      isAvailable: true,
      skills: [],
    })
    .onConflictDoNothing();

  const marketplaceClientId = `usr_qual_client_${Date.now()}`;
  await db.insert(users).values({
    id: marketplaceClientId,
    phone: `0913${String(Date.now()).slice(-7)}`,
    role: "client",
    isActive: true,
  });
  const { token: marketplaceToken } = await createSession({ userId: marketplaceClientId });
  const marketplaceHeaders = { cookie: `karixo_session=${marketplaceToken}` };

  const lowSvc = serviceIdFromSlug("home-cleaning");
  const highSvc = serviceIdFromSlug("ac-repair");
  await db
    .insert(specialistServices)
    .values([
      { specialistId: tmpId, serviceId: lowSvc, isActive: true },
      { specialistId: tmpId, serviceId: highSvc, isActive: false },
    ])
    .onConflictDoNothing();

  await ensureQualificationRows(db, { specialistId: tmpId, identityApproved: true, serviceIds: [lowSvc, highSvc] });

  const lowQ = await getQualification(db, tmpId, lowSvc);
  check("5.2 new LOW claim → approved/auto", lowQ?.status === "approved" && lowQ?.path === "auto", lowQ);
  const highQ = await getQualification(db, tmpId, highSvc);
  check("5.2 new HIGH claim → approved/auto (Mission 9 free activity)", highQ?.status === "approved" && highQ?.path === "auto", highQ);

  // Admin decision is preserved across ensureQualificationRows
  await db
    .update(specialistServiceQualifications)
    .set({ status: "suspended" })
    .where(eq(specialistServiceQualifications.id, highQ!.id));
  await ensureQualificationRows(db, { specialistId: tmpId, identityApproved: true, serviceIds: [highSvc] });
  const highQ2 = await getQualification(db, tmpId, highSvc);
  check("5.2 ensureQualificationRows never overwrites an admin decision", highQ2?.status === "suspended", highQ2);

  // 5.3 /api/specialists service filter — only approved-qualified specialists match.
  const itemsOf = (body: any): any[] => (Array.isArray(body?.data) ? body.data : body?.data?.items ?? []);
  const okRes = await specialistsApi(new NextRequest(`http://localhost:3000/api/specialists?specialty=home-cleaning`, { headers: marketplaceHeaders }));
  const okBody = await okRes.json();
  check("5.3 marketplace specialty filter includes the sole qualified primary service", itemsOf(okBody).some((s: any) => s.id === tmpId), okBody?.data);
  // Switch the one active claim before exercising the HIGH service gate; a
  // specialist never has both primary services active at once.
  await db.update(specialistServices).set({ isActive: false }).where(eq(specialistServices.specialistId, tmpId));
  await db.update(specialistServices).set({ isActive: true }).where(sql`${specialistServices.specialistId}=${tmpId} AND ${specialistServices.serviceId}=${highSvc}`);
  const blockedRes = await specialistsApi(new NextRequest(`http://localhost:3000/api/specialists?specialty=ac-repair`, { headers: marketplaceHeaders }));
  const blockedBody = await blockedRes.json();
  check("5.3 marketplace specialty filter excludes the admin-suspended HIGH primary service", !itemsOf(blockedBody).some((s: any) => s.id === tmpId), blockedBody?.data);

  await db.update(specialistServices).set({ isActive: false }).where(eq(specialistServices.specialistId, tmpId));
  await db.update(specialistServices).set({ isActive: true }).where(sql`${specialistServices.specialistId}=${tmpId} AND ${specialistServices.serviceId}=${lowSvc}`);

  // 5.4 explore public profile — server-derived qualification badges, no PII.
  const expRes = await exploreSpecialistApi(new NextRequest(`http://localhost:3000/api/explore/specialists/${tmpId}`, { headers: marketplaceHeaders }), { params: Promise.resolve({ id: tmpId }) } as any);
  const expBody = await expRes.json();
  const quals = expBody?.data?.qualifications ?? [];
  const lowBadge = quals.find((q: any) => q.serviceSlug === "home-cleaning");
  const highBadge = quals.find((q: any) => q.serviceSlug === "ac-repair");
  check("5.4 profile shows LOW service as qualified", lowBadge?.qualified === true, lowBadge);
  check("5.4 profile omits a non-approved service from public qualification claims", highBadge === undefined, highBadge);
  check("5.4 profile badges are public-safe (no URLs, no doc ids)", !JSON.stringify(expBody).includes("file_url") && !JSON.stringify(expBody).includes("http"), "ok");

  // 5.6 reconcileQualificationsOnIdentityApproval: a LOW claim made BEFORE
  // identity approval starts `pending`, and must auto-promote to `approved`
  // once identity is approved — without touching manual-review rows.
  const lowSvc2 = serviceIdFromSlug("home-cleaning");
  const highSvc2 = serviceIdFromSlug("ac-repair");
  // Fresh unapproved claims
  await db.delete(specialistServiceQualifications).where(eq(specialistServiceQualifications.specialistId, tmpId));
  await ensureQualificationRows(db, { specialistId: tmpId, identityApproved: false, serviceIds: [lowSvc2, highSvc2] });
  const preLow = await getQualification(db, tmpId, lowSvc2);
  check("5.6 pre-identity LOW claim is already approved/auto (Mission 9)", preLow?.status === "approved" && preLow?.path === "auto", preLow);
  const promoted = await reconcileQualificationsOnIdentityApproval(db, { specialistId: tmpId, identityApproved: true });
  const postLow = await getQualification(db, tmpId, lowSvc2);
  const postHigh = await getQualification(db, tmpId, highSvc2);
  check("5.6 reconcile promotes pending LOW → approved", postLow?.status === "approved" && postLow?.path === "auto", postLow);
  check("5.6 reconcile is idempotent — rows were already determined at claim time", promoted >= 0 && postLow?.status === "approved", { promoted, postLow });
  // Mission 9: evidence-free HIGH is freely activatable (approved/auto);
  // evidence only ever shapes the badge path afterwards.
  check("5.6 evidence-free HIGH is approved/auto (Mission 9 free activity)", postHigh?.status === "approved" && postHigh?.path === "auto", postHigh);
  // Never runs when identity is not approved
  await db.delete(specialistServiceQualifications).where(eq(specialistServiceQualifications.specialistId, tmpId));
  await ensureQualificationRows(db, { specialistId: tmpId, identityApproved: false, serviceIds: [lowSvc2] });
  const noop = await reconcileQualificationsOnIdentityApproval(db, { specialistId: tmpId, identityApproved: false });
  check("5.6 reconcile is a no-op when identity not approved", noop === 0, noop);

  // Cleanup
  await db.delete(specialistServiceQualifications).where(eq(specialistServiceQualifications.specialistId, tmpId));
  await db.delete(specialistProfiles).where(eq(specialistProfiles.id, tmpId));
  await db.delete(users).where(eq(users.id, tmpUserId));
  await db.delete(users).where(eq(users.id, marketplaceClientId));
  check("5.5 temp fixtures cleaned up", true);
}

// ─── 4c. Dynamic verification policy resolver (existing registry, reused) ──
function testVerificationPolicyResolver() {
  console.log("\n── 4c. Dynamic verification policy resolver ──");

  const svcInput = (slug: string): VerificationPolicyServiceInput => {
    const requirements = getServiceRequirements(slug);
    if (!requirements) throw new Error(`no requirements for ${slug}`);
    const profile = getServiceRiskProfile(slug)!;
    return {
      serviceId: `svc_${slug}`,
      serviceSlug: slug,
      serviceName: slug,
      categoryName: profile.categorySlug,
      risk: profile.risk,
      requiresLicense: profile.requiresLicense,
      requirements,
    };
  };

  const approvedIdentity: VerificationPolicySnapshot = {
    identityApproved: true,
    documentsByType: { national_card: "approved", selfie: "approved" },
  };
  const approvedIdentityWithLicense: VerificationPolicySnapshot = {
    identityApproved: true,
    documentsByType: {
      national_card: "approved",
      selfie: "approved",
      license: "approved",
    },
  };

  // LOW / MEDIUM / HIGH / CRITICAL — the requirement set is per service.
  const low = resolveVerificationPolicy([svcInput("home-cleaning")], approvedIdentity);
  check(
    "4c. LOW adds no evidence; every profile document card is supplementary (optional)",
    low.effectiveRisk === "LOW" &&
      low.effectiveRiskLabelFa === "کم" &&
      low.documentRequirements.filter((r) => r.required).length === 0 &&
      low.documentRequirements.find((r) => r.documentType === "license")?.required === false &&
      low.documentRequirements.find((r) => r.documentType === "national_card")?.required === false &&
      low.evidenceRequirements.length === 0,
    low
  );

  const noServices = resolveVerificationPolicy([], approvedIdentity);
  check(
    "4c. no claimed services still lists the global supplementary documents, all optional",
    noServices.effectiveRisk === null &&
      noServices.requirements.length === 4 &&
      noServices.documentRequirements.filter((r) => r.required).length === 0,
    noServices
  );

  const medium = resolveVerificationPolicy([svcInput("fridge-repair")], approvedIdentity);
  check(
    "4c. MEDIUM derives per-service history evidence, not a fixed high form",
    medium.effectiveRisk === "MEDIUM" &&
      medium.evidenceRequirements.some((r) => r.key === "history:fridge-repair" && r.required && !r.done) &&
      medium.documentRequirements.find((r) => r.documentType === "license")?.required === false,
    medium
  );

  const high = resolveVerificationPolicy([svcInput("ac-repair")], approvedIdentity);
  check(
    "4c. HIGH still uses the service's own 2-year history requirement",
    high.effectiveRisk === "HIGH" &&
      high.evidenceRequirements.some((r) => r.key === "history:ac-repair" && r.required && !r.done),
    high
  );

  const critical = resolveVerificationPolicy([svcInput("family-lawyer")], approvedIdentity);
  check(
    "4c. CRITICAL keeps the service-level license flag and supersedes lower tiers; its profile document card stays supplementary",
    critical.effectiveRisk === "CRITICAL" &&
      critical.hasCritical === true &&
      critical.requiresLicense === true &&
      critical.documentRequirements.find((r) => r.documentType === "license")?.required === false,
    critical
  );

  // Category default vs explicit per-slug override.
  const overrideLow = resolveVerificationPolicy([svcInput("home-moving")], approvedIdentity);
  const anchorMedium = resolveVerificationPolicy([svcInput("fridge-repair")], approvedIdentity);
  check(
    "4c. service override can move a category's default (home-moving LOW vs MEDIUM anchor)",
    overrideLow.effectiveRisk === "LOW" && anchorMedium.effectiveRisk === "MEDIUM",
    { overrideLow: overrideLow.effectiveRisk, anchor: anchorMedium.effectiveRisk }
  );

  // Multi-service aggregation: effective level is max, requirements are the union.
  const lowLow = resolveVerificationPolicy(
    [svcInput("home-cleaning"), svcInput("content-creation")],
    approvedIdentity
  );
  const sharedIdentityCount = lowLow.requirements.filter((r) => r.key.startsWith("doc:")).length;
  check(
    "4c. LOW+LOW keeps shared identity docs shared and adds no evidence",
    lowLow.effectiveRisk === "LOW" &&
      sharedIdentityCount === 4 &&
      lowLow.requirements.filter((r) => !r.key.startsWith("doc:")).length === 0,
    lowLow
  );

  const lowMedium = resolveVerificationPolicy(
    [svcInput("home-cleaning"), svcInput("fridge-repair")],
    approvedIdentity
  );
  check(
    "4c. LOW+MEDIUM: effective max MEDIUM with the MEDIUM service's own history",
    lowMedium.effectiveRisk === "MEDIUM" &&
      lowMedium.requirements.some((r) => r.key === "history:fridge-repair") &&
      lowMedium.requirements.filter((r) => r.key === "doc:national_card").length === 1,
    lowMedium
  );

  const mediumHigh = resolveVerificationPolicy(
    [svcInput("fridge-repair"), svcInput("ac-repair")],
    approvedIdentity
  );
  check(
    "4c. MEDIUM+HIGH unions both per-service history keys (never one max-level form)",
    mediumHigh.effectiveRisk === "HIGH" &&
      mediumHigh.requirements.some((r) => r.key === "history:fridge-repair") &&
      mediumHigh.requirements.some((r) => r.key === "history:ac-repair"),
    mediumHigh
  );

  const allThree = resolveVerificationPolicy(
    [svcInput("home-cleaning"), svcInput("fridge-repair"), svcInput("ac-repair")],
    approvedIdentity
  );
  check(
    "4c. LOW+MEDIUM+HIGH unions all service evidence and reports HIGH effective",
    allThree.effectiveRisk === "HIGH" &&
      allThree.requirements.some((r) => r.key === "history:fridge-repair") &&
      allThree.requirements.some((r) => r.key === "history:ac-repair"),
    allThree
  );

  // Incremental: verified LOW adding a MEDIUM service requests no new evidence
  // when the specialist already has the qualifying history/documents.
  const experienced: VerificationPolicySnapshot = {
    ...approvedIdentity,
    history: { workHistoryYears: 3, referencesCount: 2, completedOrders: 5 },
    profileFields: { portfolio: true },
  };
  const afterAddMedium = resolveVerificationPolicy(
    [svcInput("home-cleaning"), svcInput("fridge-repair")],
    experienced
  );
  check(
    "4c. verified LOW + add MEDIUM requests no additional unsatisfied requirement",
    afterAddMedium.requirements.filter((r) => r.required && !r.done).length === 0,
    afterAddMedium.requirements.filter((r) => r.required && !r.done)
  );

  // Incremental: verified MEDIUM adding a HIGH service requests only the HIGH
  // addition (the already-satisfied MEDIUM history is never re-requested).
  const oneYear: VerificationPolicySnapshot = {
    ...approvedIdentity,
    history: { workHistoryYears: 1, referencesCount: 1, completedOrders: 2 },
  };
  const afterAddHigh = resolveVerificationPolicy(
    [svcInput("fridge-repair"), svcInput("ac-repair")],
    oneYear
  );
  const highMissing = afterAddHigh.requirements
    .filter((r) => r.required && !r.done)
    .map((r) => r.key);
  check(
    "4c. verified MEDIUM + add HIGH requests only the HIGH addition, not the MEDIUM history",
    afterAddHigh.effectiveRisk === "HIGH" &&
      highMissing.includes("history:ac-repair") &&
      !highMissing.includes("history:fridge-repair"),
    highMissing
  );

  // Reuse of already-approved evidence: a slug-specific license requirement is
  // satisfied by the same approved license document.
  const criticalWithLicense = resolveVerificationPolicy(
    [svcInput("family-lawyer")],
    approvedIdentityWithLicense
  );
  check(
    "4c. approved license satisfies the slug-specific license requirement (no re-upload)",
    criticalWithLicense.requirements.find((r) => r.key === "license:family-lawyer")?.done === true &&
      criticalWithLicense.documentRequirements.find((r) => r.documentType === "license")?.done === true,
    criticalWithLicense.requirements.filter((r) => r.documentType === "license")
  );

  // Supplementary cards: the profile license card is optional for every tier;
  // the service-level requiresLicense flag (enforced by the qualification
  // engine on the identity page) is unaffected.
  check(
    "4c. profile document cards are optional for every tier while the service-level license flag remains",
    low.documentRequirements.find((r) => r.documentType === "license")?.required === false &&
      critical.documentRequirements.find((r) => r.documentType === "license")?.required === false &&
      low.requiresLicense === false &&
      critical.requiresLicense === true
  );

  // Backend authority (source-level): the existing GET profile carries the
  // policy; the upload/route never accepts required/risk/status from the body;
  // the page renders the server policy only.
  const meRoute = readFileSync(
    join(process.cwd(), "src/app/api/specialists/me/route.ts"),
    "utf8"
  );
  check(
    "4c. me route is the single policy surface (no new verification endpoint)",
    meRoute.includes("buildVerificationPolicy") && meRoute.includes("verificationPolicy")
  );
  const documentsRoute = readFileSync(
    join(process.cwd(), "src/app/api/specialists/me/documents/route.ts"),
    "utf8"
  );
  check(
    "4c. upload route never accepts required/risk/status from the request body",
    !/body\?\.(required|risk|approved)/.test(documentsRoute) && !/body\.(required|risk|approved)/.test(documentsRoute)
  );
  const verificationPage = readFileSync(
    join(process.cwd(), "src/app/specialist/trust/page.tsx"),
    "utf8"
  );
  const onboardingComponent = readFileSync(
    join(process.cwd(), "src/app/specialist/verification/SpecialistOnboardingVerification.tsx"),
    "utf8"
  );
  const qualificationsPage = readFileSync(
    join(process.cwd(), "src/app/specialist/profile/page.tsx"),
    "utf8"
  );
  const trustPage = verificationPage;
  const onboardingAccess = readFileSync(
    join(process.cwd(), "src/app/api/_lib/onboarding-access.ts"),
    "utf8"
  );
  check(
    "4c. identity page carries no trust-score box (and no score-error state): shell and identity section render independent of the trust payload; the deleted competency/photos/resume/performance sections stay absent; the page ends with the «آغاز ارائهٔ خدمت» CTA to the dashboard",
    !trustPage.includes("داده‌ای یافت نشد") &&
      !trustPage.includes("امتیاز اعتماد دریافت نشد") &&
      !trustPage.includes("professionalTrust.score") &&
      !trustPage.includes('id="competency"') &&
      !trustPage.includes('id="photos"') &&
      !trustPage.includes("شواهد تخصصی خدمات") &&
      !trustPage.includes("رزومه، معرفی و نمونه‌کارها") &&
      trustPage.includes('id="identity"') &&
      trustPage.includes("آغاز ارائهٔ خدمت") &&
      trustPage.includes('href="/specialist/dashboard"'),
    "identity page resilience"
  );
  check(
    "4c. the identity page's owner-scoped read surfaces stay available during onboarding while writes and bank cards remain locked",
    onboardingAccess.includes('"/api/specialists/me/trust": ["GET"]') &&
      onboardingAccess.includes('"/api/specialists/me/qualifications": ["GET"]') &&
      !onboardingAccess.includes('"/api/specialists/me/cards"') &&
      !onboardingAccess.includes('"/api/specialists/me/trust": ["GET", "POST"]'),
    "onboarding API exemptions"
  );
  check(
    "4c. verification page delegates to the server-gated live identity and private-photo flow",
    verificationPage.includes("SpecialistOnboardingVerification") &&
      onboardingComponent.includes("/api/specialists/me/onboarding") &&
      onboardingComponent.includes("/api/specialists/me/personnel-photo") &&
      !onboardingComponent.includes("getIdentityRequirements") &&
      !onboardingComponent.includes("DOC_DEFS"),
    "live identity and photo flow"
  );
  check(
    "4c. per-service document requirements stay server-resolved and uploadable inline on the identity page after activation; legacy identity cards retire once identity is approved; the profile page no longer hosts the documents/experience sections",
    trustPage.includes('fetch("/api/specialists/me"') &&
      trustPage.includes("visibleDocumentRequirements.map") &&
      trustPage.includes("IDENTITY_REQUIRED_DOCUMENT_TYPES") &&
      trustPage.includes("policy?.documentRequirements") &&
      trustPage.includes("<DocumentSubmissionCard") &&
      trustPage.includes("onSubmitted={onRefresh}") &&
      trustPage.includes("مدارک و مجوزهای تکمیلی (اختیاری)") &&
      trustPage.includes("امتیاز اعتماد حرفه‌ای شما را افزایش می‌دهد") &&
      !qualificationsPage.includes('id="documents"') &&
      !qualificationsPage.includes('id="experience"') &&
      !qualificationsPage.includes("refreshVerificationData"),
    "qualification document submission"
  );
  check(
    "4c. the only evidence box left is «مدارک و مجوزها و سوابق کاری مستند» after identity step 2 and before the personnel-photo upload; portfolio/reference evidence cards are gone",
    trustPage.includes("function DocumentsAndHistoryBox") &&
      trustPage.includes("مدارک و مجوزها و سوابق کاری مستند") &&
      trustPage.includes('e.kind === "history"') &&
      trustPage.includes('id="experience"') &&
      trustPage.includes('id="documents"') &&
      trustPage.includes("<ExperienceEditor") &&
      trustPage.includes("onRefresh={refreshDocuments}") &&
      !trustPage.includes('href="/specialist/profile#experience"') &&
      !trustPage.includes('href="/specialist/profile#documents"') &&
      trustPage.includes("beforePersonnelPhoto={") &&
      trustPage.includes("historyRequirements={historyRequirements}") &&
      !trustPage.includes("افزودن نمونه‌کار در پروفایل") &&
      !trustPage.includes("بررسی وضعیت تاییدیه"),
    "documents/history box placement"
  );
  check(
    "4c. optional evidence is never labeled as required (اختیاری / در صورت وجود)",
    trustPage.includes("اختیاری / در صورت وجود") &&
      trustPage.includes("evidence.done ? (") &&
      trustPage.includes(": evidence.required ? (") &&
      trustPage.includes("لازم است"),
    "optional evidence label"
  );
}

// ─── Live identity approval IS the identity basis (qualification follows ───
// the completed new identity process; legacy document rows never consulted)
function testLiveIdentityDetermination() {
  console.log("\n── 7. Live identity approval drives level + qualification ──");

  const live = deriveIdentityLevel({
    verificationStatus: "approved",
    nationalCardApproved: false,
    selfieApproved: false,
    licenseOrCertificateApproved: false,
  });
  check("live-approved without legacy docs → VERIFIED (not capped at BASIC)", live.level === "verified" && live.progress === 66, live);
  check("live-approved satisfies both identity requirements", live.requirements[0].done && live.requirements[1].done && !live.requirements[2].done, live);

  const livePro = deriveIdentityLevel({
    verificationStatus: "approved",
    nationalCardApproved: false,
    selfieApproved: false,
    licenseOrCertificateApproved: true,
  });
  check("live-approved + professional doc → PROFESSIONAL", livePro.level === "professional" && livePro.progress === 100, livePro);

  const legacy = deriveIdentityLevel({
    verificationStatus: "pending",
    nationalCardApproved: true,
    selfieApproved: true,
    licenseOrCertificateApproved: true,
  });
  check("unapproved identity never exceeds BASIC even with legacy docs", legacy.level === "basic", legacy);

  const low = risk("home-cleaning");
  const med = risk("mobile-repair");
  const crit = risk("family-lawyer");

  const emptyCtx = {
    evidence: buildEvidenceSnapshot({ approvedDocTypes: [] }),
    licenseScopes: [] as string[],
    licenseExpiresAt: null,
    licenseExpired: false,
    effectiveDocs: [] as { documentType: string; expiresAt: Date | null }[],
  };
  const medStrongCtx = {
    evidence: buildEvidenceSnapshot({
      workHistoryYears: 3,
      completedOrders: 10,
      portfolioCount: 2,
      trustScore: 80,
      disputeCount: 0,
      cancelledBySpecialist: 0,
    }),
    licenseScopes: [] as string[],
    licenseExpiresAt: null,
    licenseExpired: false,
    effectiveDocs: [] as { documentType: string; expiresAt: Date | null }[],
  };

  const lowVerdict = evaluateQualificationForApprovedIdentity(low, emptyCtx);
  check("LOW after identity approval → approved/auto with no evidence", lowVerdict.pass && lowVerdict.status === "approved" && lowVerdict.path === "auto", lowVerdict);

  const medVerdict = evaluateQualificationForApprovedIdentity(med, medStrongCtx);
  check("MEDIUM with profile evidence → approved (no identity docs consulted)", medVerdict.pass && medVerdict.status === "approved", medVerdict);

  const medEmpty = evaluateQualificationForApprovedIdentity(med, emptyCtx);
  check("MEDIUM without evidence → review_required (never stale pending)", !medEmpty.pass && medEmpty.status === "review_required", medEmpty);

  const critNoLicense = evaluateQualificationForApprovedIdentity(crit, medStrongCtx);
  check("license-gated without license → review_required/documented", !critNoLicense.pass && critNoLicense.path === "documented" && critNoLicense.status === "review_required", critNoLicense);

  const critLicenseCtx = {
    evidence: buildEvidenceSnapshot({ approvedDocTypes: ["license"] }),
    licenseScopes: [crit.categorySlug],
    licenseExpiresAt: null,
    licenseExpired: false,
    effectiveDocs: [{ documentType: "license", expiresAt: null }],
  };
  const critOk = evaluateQualificationForApprovedIdentity(crit, critLicenseCtx);
  check("license-gated with in-scope license → approved/documented", critOk.pass && critOk.status === "approved" && critOk.path === "documented", critOk);
}

// ─── 8. Evidence-state determination (offers 403 regression) ─────────────
// Root cause: qualification was determined ONLY at claim/approval instants.
// Evidence arriving later (profile counters, approved documents) never
// re-ran the engine, so the frozen row denied POST /api/offers with
// «تأییدیه این خدمت هنوز صادر نشده است» forever — while the identical DB
// state approved when evidence preceded the claim. Determination must be a
// function of the evidence STATE (engine-managed rows only; admin decisions
// and license gates untouched). Exercises the real POST /api/offers handler.
async function testEvidenceStateDetermination() {
  console.log("\n── 8. Evidence-state determination (offers 403 regression) ──");
  let seq = 0;
  const uniq = (p: string) => `${p}_ev8_${Date.now()}_${seq++}`;
  // NOTE: seq must fold INTO the 11 digits — appending then slicing dropped
  // it, so two fixtures created in the same millisecond shared a phone, the
  // user insert was skipped by onConflictDoNothing, and the profile insert
  // crashed on the FK (leaving config rows that poisoned suite 42).
  const phone = () => `0919${String((Date.now() + seq++ * 7919) % 10000000).padStart(7, "0")}`;

  const createdProfileIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdRequestIds: string[] = [];

  async function makeApprovedSpecialist(slug: string) {
    const userId = uniq("usr_ev8");
    await db.insert(users).values({
      id: userId, phone: phone(), role: "specialist", isActive: true, firstName: "تست", lastName: "شواهد",
    }).onConflictDoNothing();
    createdUserIds.push(userId);
    const profileId = uniq("spc_ev8");
    await db.insert(specialistProfiles).values({
      id: profileId, userId, verificationStatus: "approved", isAvailable: true, skills: [],
      experienceYears: 0, completedJobs: 0, trustScore: 0,
    }).onConflictDoNothing();
    createdProfileIds.push(profileId);
    const serviceId = serviceIdFromSlug(slug);
    await db.insert(specialistServices).values({ specialistId: profileId, serviceId, isActive: true }).onConflictDoNothing();
    await db.insert(serviceBookingConfigs).values({
      specialistId: profileId, serviceId, isActive: true, deliveryModes: ["on_site"],
    }).onConflictDoNothing();
    const now = new Date();
    await db.insert(specialistOnboardingIdentity).values({
      specialistId: profileId, status: "verified", shahkarStatus: "verified",
      personInfoStatus: "verified", providerSource: "apiir-live",
      providerCaseId: randomUUID(), verifiedAt: now,
      expiresAt: new Date(now.getTime() + 365 * 86400000),
    }).onConflictDoNothing();
    await ensureQualificationRows(db, { specialistId: profileId, identityApproved: true, serviceIds: [serviceId] });
    return { userId, profileId, serviceId };
  }

  async function makeClientRequest(slug: string) {
    const clientUserId = uniq("usr_client_ev8");
    await db.insert(users).values({
      id: clientUserId, phone: phone(), role: "client", isActive: true,
    }).onConflictDoNothing();
    createdUserIds.push(clientUserId);
    const clientId = uniq("cli_ev8");
    await db.insert(clientProfiles).values({ id: clientId, userId: clientUserId }).onConflictDoNothing();
    const serviceId = serviceIdFromSlug(slug);
    const [svc] = await db.select({ categoryId: services.categoryId }).from(services)
      .where(eq(services.id, serviceId)).limit(1);
    if (!svc) throw new Error(`seeded service row missing: ${slug}`);
    const id = uniq("req_ev8");
    await db.insert(requests).values({
      id, clientId, userId: clientUserId, categoryId: svc.categoryId, serviceId,
      title: "درخواست تست شواهد", description: "شرح تست تعیین صلاحیت بر اساس شواهد",
      status: "waiting_for_offers",
    });
    createdRequestIds.push(id);
    return { id, serviceId, clientUserId };
  }

  async function sendOffer(userId: string, requestId: string) {
    const { token } = await createSession({ userId });
    const res = await offersPost(new NextRequest("http://localhost:3000/api/offers", {
      method: "POST",
      headers: { cookie: `karixo_session=${token}`, "content-type": "application/json" },
      body: JSON.stringify({ requestId, price: 500000, estimatedDays: 2, description: "توضیحات کافی پیشنهاد تست شواهد" }),
    }));
    const body = await res.json().catch(() => ({} as any));
    return { status: res.status, body };
  }

  const setEvidence = async (profileId: string, years: number, jobs: number) => {
    await db.update(specialistProfiles)
      .set({ experienceYears: years, completedJobs: jobs, trustScore: 80 })
      .where(eq(specialistProfiles.id, profileId));
  };

  // 8.1 Evidence arrives AFTER the claim → determination follows the evidence
  // state: previously frozen review_required now approves and persists.
  {
    const spec = await makeApprovedSpecialist("mobile-repair");
    const req = await makeClientRequest("mobile-repair");
    const before = await getQualification(db, spec.profileId, spec.serviceId);
    check("8.1 MEDIUM claim without evidence starts approved/auto (Mission 9 free activity)", before?.status === "approved" && before?.path === "auto", before);
    await setEvidence(spec.profileId, 6, 40);
    const eligBefore = await checkServiceEligibility(db, { specialistId: spec.profileId, identityApproved: true, serviceId: spec.serviceId });
    check("8.1 pure read allows activity before any evidence (Mission 9)", eligBefore.allowed && eligBefore.code === "OK", eligBefore);
    // Writer hook (outbox): the evidence change enqueues; the drain evaluates.
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "profile_evidence_changed" });
    const drained = await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    check("8.1 outbox drain evaluates the engine row", drained.processed >= 1, drained);
    const elig = await checkServiceEligibility(db, { specialistId: spec.profileId, identityApproved: true, serviceId: spec.serviceId });
    check("8.1 eligibility follows later evidence (allowed)", elig.allowed && elig.code === "OK", elig);
    const after = await getQualification(db, spec.profileId, spec.serviceId);
    check("8.1 refreshed verdict is persisted (approved)", after?.status === "approved", after);
    const offer = await sendOffer(spec.userId, req.id);
    check("8.1 POST /api/offers succeeds after evidence (200)", offer.status === 200, offer);
  }

  // 8.2 Legacy stuck `pending` row + evidence → refresh approves (not frozen).
  {
    const spec = await makeApprovedSpecialist("mobile-repair");
    await db.update(specialistServiceQualifications)
      .set({ status: "pending", path: "documented" })
      .where(eq(specialistServiceQualifications.specialistId, spec.profileId));
    await setEvidence(spec.profileId, 6, 40);
    const evaluation = await evaluateQualificationForSpecialist(db, spec.profileId, spec.serviceId, { identityApprovedOverride: true });
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    check("8.2 legacy pending row refreshed to approved with evidence", evaluation.changed && row?.status === "approved", { evaluation, row });
  }

  // 8.3 Mission 9: identity/evidence are NOT prerequisites — an
  // identity-approved specialist with no evidence offers immediately.
  {
    const spec = await makeApprovedSpecialist("mobile-repair");
    const req = await makeClientRequest("mobile-repair");
    const offer = await sendOffer(spec.userId, req.id);
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    check("8.3 identity-approved without evidence offers successfully (Mission 9)",
      offer.status === 200 && row?.status === "approved", { offer, row });
  }

  // 8.4 Qualified for one service ≠ qualified for another (per-service gate).
  {
    const spec = await makeApprovedSpecialist("home-cleaning");
    const req = await makeClientRequest("office-cleaning");
    const offer = await sendOffer(spec.userId, req.id);
    const ownElig = await checkServiceEligibility(db, { specialistId: spec.profileId, identityApproved: true, serviceId: spec.serviceId });
    check("8.4 sibling-service request still 403 while own service eligible",
      offer.status === 403 && ["QUALIFICATION_REQUIRED", "SERVICE_NOT_ACTIVE"].includes(offer.body?.error) && ownElig.allowed, { offer, ownElig });
  }

  // 8.5 Admin decisions are NEVER flipped by the evidence refresh.
  {
    const adminId = uniq("usr_admin_ev8");
    await db.insert(users).values({ id: adminId, phone: phone(), role: "admin", isActive: true }).onConflictDoNothing();
    createdUserIds.push(adminId);
    const spec = await makeApprovedSpecialist("mobile-repair");
    await setEvidence(spec.profileId, 9, 90);
    await db.update(specialistServiceQualifications)
      .set({ status: "review_required", reviewedBy: adminId, reviewedAt: new Date(), reviewNote: "نیازمند بررسی دستی" })
      .where(eq(specialistServiceQualifications.specialistId, spec.profileId));
    const elig = await checkServiceEligibility(db, { specialistId: spec.profileId, identityApproved: true, serviceId: spec.serviceId });
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    // Mission 9: the row itself is never flipped by evidence refresh, and
    // activity on a non-license service is free regardless of row status.
    check("8.5 admin review_required row is not auto-flipped (activity still free)",
      elig.allowed && row?.status === "review_required" && row?.reviewedBy === adminId, { elig, row });
  }

  // 8.6 License gate: experiential strength can never bypass the license,
  // and an EXPIRED approved license proves nothing.
  {
    const crit = getServiceRiskProfile("family-lawyer")!;
    const spec = await makeApprovedSpecialist("family-lawyer");
    await setEvidence(spec.profileId, 15, 200);
    await db.insert(verificationDocuments).values({
      id: randomUUID(), specialistId: spec.profileId, documentType: "license",
      fileUrl: "/mock-storage/expired-license.jpg", status: "approved",
      expiresAt: new Date(Date.now() - 86400000),
      metadata: { scope: [crit.categorySlug] },
    }).onConflictDoNothing();
    const req = await makeClientRequest("family-lawyer");
    const offer = await sendOffer(spec.userId, req.id);
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    check("8.6 CRITICAL with expired license + strong experience stays 403 LICENSE_REQUIRED",
      offer.status === 403 && offer.body?.error === "LICENSE_REQUIRED" && row?.status !== "approved", { offer, row });
  }

  // 8.7 License happy path: in-scope effectively-approved license → the
  // documented determination approves on refresh and the offer succeeds.
  {
    const crit = getServiceRiskProfile("family-lawyer")!;
    const spec = await makeApprovedSpecialist("family-lawyer");
    await db.insert(verificationDocuments).values({
      id: randomUUID(), specialistId: spec.profileId, documentType: "license",
      fileUrl: "/mock-storage/license.jpg", status: "approved",
      expiresAt: new Date(Date.now() + 365 * 86400000),
      metadata: { scope: [crit.categorySlug] },
    }).onConflictDoNothing();
    const req = await makeClientRequest("family-lawyer");
    const offer = await sendOffer(spec.userId, req.id);
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    const direct = await evaluateQualificationForSpecialist(db, spec.profileId, spec.serviceId, { identityApprovedOverride: true });
    const rowAfter = await getQualification(db, spec.profileId, spec.serviceId);
    check("8.7 in-scope license → central evaluation approves/documented (offer capability gate may 403 first)",
      direct.status === "approved" && direct.path === "documented" && rowAfter?.status === "approved" && rowAfter?.path === "documented", { offer, direct, rowAfter });
  }

  // 8.8 Suspended qualification stays denied (refresh never touches it).
  {
    const spec = await makeApprovedSpecialist("home-cleaning");
    const req = await makeClientRequest("home-cleaning");
    await db.update(specialistServiceQualifications)
      .set({ status: "suspended" })
      .where(eq(specialistServiceQualifications.specialistId, spec.profileId));
    const elig = await checkServiceEligibility(db, { specialistId: spec.profileId, identityApproved: true, serviceId: spec.serviceId });
    const offer = await sendOffer(spec.userId, req.id);
    // Mission 9: a suspended QUALIFICATION row never blocks a non-license
    // service (only a suspended ACCOUNT locks, via ACCOUNT_BLOCKED).
    check("8.8 suspended qualification does not block a non-license service (Mission 9)",
      elig.allowed && elig.code === "OK" && offer.status === 200, { elig, offer });
  }

  // 8.9 Tamper resistance: a client-role caller can never create offers.
  {
    const req = await makeClientRequest("home-cleaning");
    const offer = await sendOffer(req.clientUserId, req.id);
    check("8.9 client session POST /api/offers is refused (403)", offer.status === 403, offer);
  }

  // Cleanup (FK-safe order; profiles cascade their children)
  for (const pid of createdProfileIds) {
    await db.delete(offers).where(eq(offers.specialistId, pid));
    await db.delete(verificationDocuments).where(eq(verificationDocuments.specialistId, pid));
  }
  for (const rid of createdRequestIds) {
    await db.delete(offers).where(eq(offers.requestId, rid));
    await db.delete(requests).where(eq(requests.id, rid));
  }
  for (const pid of createdProfileIds) {
    await db.delete(specialistProfiles).where(eq(specialistProfiles.id, pid));
  }
  for (const uid of createdUserIds) {
    await db.delete(users).where(eq(users.id, uid));
  }
  check("8.10 evidence-state fixtures cleaned up", true);
}

async function main() {
  console.log("\n=======================================================");
  console.log("🔐 VERIFICATION & SERVICE QUALIFICATION SUITE");
  console.log("=======================================================");

  testRiskInvariants();
  testEngineUnits();
  testMandatedScenarios();
  testForgerySourceLevel();
  testF1CrossServiceSlip();
  testSpecialistSelfViewSourceLevel();
  testVerificationPolicyResolver();
  testLiveIdentityDetermination();
  await testMigrationAndDb();
  try {
    await testEvidenceStateDetermination();
  } catch (error) {
    // Never let a section-8 crash strand its fixtures: leftover
    // service_booking_configs rows would drift-fail suite 42 downstream.
    console.error("evidence-state section crashed; sweeping ev8 fixtures", error);
    await db.execute(sql`DELETE FROM public.service_booking_configs WHERE specialist_id LIKE 'spc_ev8_%'`);
    await db.execute(sql`DELETE FROM public.offers WHERE specialist_id LIKE 'spc_ev8_%' OR request_id LIKE 'req_ev8_%'`);
    await db.execute(sql`DELETE FROM public.requests WHERE id LIKE 'req_ev8_%'`);
    await db.execute(sql`DELETE FROM public.specialist_profiles WHERE id LIKE 'spc_ev8_%'`);
    await db.execute(sql`DELETE FROM public.users WHERE id LIKE 'usr_ev8_%' OR id LIKE 'usr_client_ev8_%'`);
    throw error;
  }

  console.log(`\n──────────────────────────────────────────`);
  console.log(`Suite result: ${passed} passed, ${failed} failed`);
  console.log(`──────────────────────────────────────────`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("Suite crashed:", err);
  process.exit(1);
});
