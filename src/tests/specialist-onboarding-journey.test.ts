// ─── SPECIALIST ONBOARDING JOURNEY — Mission 5 acceptance suite ─────────────
// Covers the corrected identity/onboarding experience end to end at the
// pure-logic + source-contract level (no DB, no network, no live api.ir):
//
//   1. Shamsi calendar: leap years, month lengths, exact Jalali↔Gregorian
//      conversion, picker grids, and byte-equality with the server's
//      canonicalBirthDate (what the picker selects is what api.ir receives).
//   2. National-code parity: Persian/Arabic digits normalize to the exact
//      10-digit Latin value the server validates.
//   3. Legacy identity path retirement: once identity is approved, the
//      national_card/selfie requirements are satisfied by the approval
//      itself, uploads are blocked server-side, and a document review can
//      never recompute a live approval away.
//   4. Journey state machine: first-incomplete-step derivation for every
//      abandonment point, photo never gating, crafted `next` unable to
//      bypass onboarding.
//   5. Fail-closed locks: unknown capability state renders locked.
//
// Run: node --import tsx --test src/tests/specialist-onboarding-journey.test.ts

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, test } from "node:test";

import {
  addJalaliMonths,
  buildJalaliMonthGrid,
  compareJalaliDate,
  formatJalaliForApiIr,
  gregorianToJalali,
  isJalaliLeapYear,
  isValidJalaliDate,
  jalaliMonthLength,
  jalaliToGregorian,
  jalaliWeekday,
} from "@/core/utils/jalali-calendar";
import { canonicalBirthDate, canonicalNationalCode } from "@/core/identity/domain";
import { toEnglishNumber } from "@/core/utils/validation";
import {
  evaluateRequirements,
  getIdentityRequirements,
  isRequirementSatisfied,
} from "@/db/service-requirements";
import { resolveVerificationPolicy } from "@/core/trust/verificationPolicy";
import {
  isIdentityApproved,
  legacyIdentityUploadBlocked,
} from "@/core/trust/identityStatus";
import { resolveIdentityReviewStatus } from "@/core/trust/identityReview";
import {
  firstIncompleteSpecialistOnboardingPath,
  inferOnboardingState,
  type OnboardingFacts,
} from "@/core/specialist/onboardingState";
import { resolvePostAuthDestination } from "@/core/auth/destination";
import { navLinkPresentation } from "@/components/specialist/capability/CapabilityNavLinks";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const facts = (over: Partial<OnboardingFacts>): OnboardingFacts => ({
  hasClaimedService: false,
  hasServiceConfiguration: false,
  identityVerified: false,
  hasSubmittedPersonnelPhoto: false,
  personnelPhotoApproved: false,
  identityEverVerified: false,
  ...over,
});

// ─── 1. Shamsi calendar math ────────────────────────────────────────────────

describe("Jalali calendar core", () => {
  test("leap years follow the 33-year cycle boundaries used in production dates", () => {
    assert.equal(isJalaliLeapYear(1399), true);
    assert.equal(isJalaliLeapYear(1400), false);
    assert.equal(isJalaliLeapYear(1403), true);
    assert.equal(isJalaliLeapYear(1404), false);
    assert.equal(isJalaliLeapYear(1408), true);
  });

  test("month lengths: 31×6, 30×5, Esfand 29/30 by leap year", () => {
    assert.equal(jalaliMonthLength(1404, 1), 31);
    assert.equal(jalaliMonthLength(1404, 6), 31);
    assert.equal(jalaliMonthLength(1404, 7), 30);
    assert.equal(jalaliMonthLength(1404, 11), 30);
    assert.equal(jalaliMonthLength(1403, 12), 30, "leap Esfand");
    assert.equal(jalaliMonthLength(1404, 12), 29, "common Esfand");
    assert.equal(jalaliMonthLength(1404, 13), 0);
  });

  test("validity rejects impossible dates the old free-text input accepted for submission", () => {
    assert.equal(isValidJalaliDate(1403, 12, 30), true);
    assert.equal(isValidJalaliDate(1404, 12, 30), false, "Esfand 30 in a common year");
    assert.equal(isValidJalaliDate(1404, 6, 31), true);
    assert.equal(isValidJalaliDate(1404, 7, 31), false);
    assert.equal(isValidJalaliDate(1404, 13, 1), false);
    assert.equal(isValidJalaliDate(1404, 0, 10), false);
    assert.equal(isValidJalaliDate(1404, 2, 0), false);
  });

  test("known Jalali↔Gregorian anchors are exact (no timezone/day shift)", () => {
    assert.deepEqual(jalaliToGregorian(1404, 1, 1), { year: 2025, month: 3, day: 21 }, "Nowruz 1404");
    assert.deepEqual(jalaliToGregorian(1403, 1, 1), { year: 2024, month: 3, day: 20 }, "Nowruz 1403 (leap year start)");
    assert.deepEqual(jalaliToGregorian(1403, 12, 30), { year: 2025, month: 3, day: 20 }, "leap Esfand 30");
    assert.deepEqual(jalaliToGregorian(1404, 12, 29), { year: 2026, month: 3, day: 20 }, "common Esfand 29");
    assert.deepEqual(jalaliToGregorian(1348, 10, 11), { year: 1970, month: 1, day: 1 }, "Unix epoch");
    assert.deepEqual(gregorianToJalali(1970, 1, 1), { year: 1348, month: 10, day: 11 });
    assert.deepEqual(gregorianToJalali(2025, 3, 21), { year: 1404, month: 1, day: 1 });
  });

  test("round-trip sweep 1300–1410: every offered picker date converts back identically", () => {
    for (let jy = 1300; jy <= 1410; jy += 7) {
      for (let jm = 1; jm <= 12; jm += 1) {
        const last = jalaliMonthLength(jy, jm);
        for (const jd of [1, 15, 28, last]) {
          assert.equal(isValidJalaliDate(jy, jm, jd), true, `${jy}/${jm}/${jd} must be valid`);
          const g = jalaliToGregorian(jy, jm, jd);
          assert.deepEqual(
            gregorianToJalali(g.year, g.month, g.day),
            { year: jy, month: jm, day: jd },
            `round-trip ${jy}/${jm}/${jd}`
          );
        }
      }
    }
  });

  test("weekday agrees with the JS Gregorian calendar (Saturday-first index)", () => {
    for (const [jy, jm, jd] of [[1404, 1, 1], [1403, 12, 30], [1365, 4, 12], [1348, 10, 11]] as const) {
      const g = jalaliToGregorian(jy, jm, jd);
      const jsDay = new Date(g.year, g.month - 1, g.day).getDay(); // Sunday-first
      assert.equal(jalaliWeekday(jy, jm, jd), (jsDay + 1) % 7, `${jy}/${jm}/${jd}`);
    }
    // 2025-03-21 (1404/1/1) was a Friday → Saturday-first index 6.
    assert.equal(jalaliWeekday(1404, 1, 1), 6);
  });

  test("month navigation crosses year boundaries", () => {
    assert.deepEqual(addJalaliMonths(1404, 1, -1), { year: 1403, month: 12 });
    assert.deepEqual(addJalaliMonths(1403, 12, 1), { year: 1404, month: 1 });
    assert.deepEqual(addJalaliMonths(1404, 6, 7), { year: 1405, month: 1 });
    assert.deepEqual(addJalaliMonths(1404, 6, -7), { year: 1403, month: 11 });
  });

  test("picker grid: leap Esfand offers day 30 selected; future days disabled", () => {
    const grid = buildJalaliMonthGrid(1403, 12, {
      today: { year: 1404, month: 1, day: 1 },
      selected: { year: 1403, month: 12, day: 30 },
    });
    assert.equal(grid.daysInMonth, 30);
    assert.equal(grid.firstWeekday, jalaliWeekday(1403, 12, 1));
    assert.equal(grid.cells.length, 30);
    assert.equal(grid.cells[29]?.isSelected, true);
    assert.equal(grid.cells.some((c) => c.isFuture), false, "all of Esfand 1403 is past");

    const current = buildJalaliMonthGrid(1404, 6, {
      today: { year: 1404, month: 6, day: 15 },
      selected: null,
    });
    assert.equal(current.cells[14]?.isToday, true);
    assert.equal(current.cells[15]?.isFuture, true);
    assert.equal(current.cells[0]?.isFuture, false);
  });

  test("compareJalaliDate orders year→month→day", () => {
    assert.equal(compareJalaliDate({ year: 1404, month: 1, day: 1 }, { year: 1404, month: 1, day: 1 }), 0);
    assert.equal(compareJalaliDate({ year: 1403, month: 12, day: 30 }, { year: 1404, month: 1, day: 1 }), -1);
    assert.equal(compareJalaliDate({ year: 1404, month: 2, day: 1 }, { year: 1404, month: 1, day: 31 }), 1);
  });
});

// ─── 2. Wire-value equality: picker → api.ir → server ───────────────────────

describe("birth-date wire parity (picker value == sent value == server canonical)", () => {
  test("formatJalaliForApiIr output is accepted unchanged by canonicalBirthDate", () => {
    for (const date of [
      { year: 1365, month: 4, day: 12 },
      { year: 1403, month: 12, day: 30 },
      { year: 1378, month: 10, day: 11 },
    ]) {
      const wire = formatJalaliForApiIr(date);
      assert.equal(wire, `${date.year}/${date.month}/${date.day}`);
      assert.equal(canonicalBirthDate(wire), wire, `${wire} must canonicalize to itself`);
    }
  });

  test("impossible picker dates are rejected by the server too (single rule)", () => {
    assert.equal(canonicalBirthDate("1404/12/30"), null, "common-year Esfand 30");
    assert.equal(canonicalBirthDate("1404/7/31"), null, "31st of a 30-day month");
    assert.equal(canonicalBirthDate("1404/13/1"), null);
  });

  test("a Gregorian year typed into the old free-text field can never be a Jalali date", () => {
    // 1986 as a Jalali year is year 2166 CE — a newborn specialist; the
    // server rejects >1600 outright. The picker makes this unrepresentable.
    assert.equal(canonicalBirthDate("1986/7/3"), null);
  });

  test("future birth dates are rejected server-side; picker disables them too", () => {
    const farFuture = formatJalaliForApiIr({ year: 1500, month: 1, day: 1 });
    assert.equal(canonicalBirthDate(farFuture), null);
  });

  test("Persian-digit server input normalizes to the same canonical Jalali string", () => {
    assert.equal(canonicalBirthDate("۱۳۶۵/۴/۱۲"), "1365/4/12");
  });
});

describe("national-code parity", () => {
  const VALID = "0499370899";

  test("exact 10-digit checksum-valid code passes; 9/11 digits and bad checksum fail", () => {
    assert.equal(canonicalNationalCode(VALID), VALID);
    assert.equal(canonicalNationalCode(VALID.slice(0, 9)), null);
    assert.equal(canonicalNationalCode("04993708990"), null);
    assert.equal(canonicalNationalCode("0499370898"), null, "checksum digit changed");
    assert.equal(canonicalNationalCode("049937089a"), null);
  });

  test("Persian/Arabic digits typed by the specialist normalize to the Latin wire value", () => {
    const persian = toEnglishNumber("۰۴۹۹۳۷۰۸۹۹");
    assert.equal(persian, VALID);
    assert.equal(canonicalNationalCode("۰۴۹۹۳۷۰۸۹۹"), VALID);
    assert.equal(canonicalNationalCode("٠٤٩٩٣٧٠٨٩٩"), VALID);
  });
});

// ─── 3. Legacy identity retirement ──────────────────────────────────────────

describe("legacy identity documents retire once identity is approved", () => {
  const [nationalCard, selfie, license] = (() => {
    const reqs = getIdentityRequirements();
    const byType = new Map(reqs.map((r) => [r.documentType, r]));
    return [
      byType.get("national_card")!,
      byType.get("selfie")!,
      byType.get("license")!,
    ] as const;
  })();

  test("live-approved identity (no legacy docs at all) satisfies national_card + selfie", () => {
    const snap = { identityApproved: true, documentsByType: {} };
    assert.equal(isRequirementSatisfied(nationalCard, snap), true);
    assert.equal(isRequirementSatisfied(selfie, snap), true);
  });

  test("professional documents are NEVER satisfied by identity approval alone", () => {
    const snap = { identityApproved: true, documentsByType: {} };
    assert.equal(isRequirementSatisfied(license, snap), false);
  });

  test("pre-approval legacy states stay distinct: approved ≠ pending ≠ missing", () => {
    const snap = { identityApproved: false, documentsByType: { national_card: "approved" } };
    assert.equal(isRequirementSatisfied(nationalCard, snap), true);
    assert.equal(isRequirementSatisfied(selfie, snap), false, "selfie still pending/missing");
    const rejectedSnap = { identityApproved: false, documentsByType: { national_card: "rejected", selfie: "approved" } };
    assert.equal(isRequirementSatisfied(nationalCard, rejectedSnap), false, "rejected ≠ satisfied");
  });

  test("verification policy reports identity documents done for a live-verified specialist", () => {
    const policy = resolveVerificationPolicy([], {
      identityApproved: true,
      documentsByType: {},
    });
    assert.equal(policy.identityApproved, true);
    assert.equal(policy.documentSummary.required, 0, "profile document cards are supplementary trust evidence: none is required");
    assert.equal(policy.documentSummary.requiredSatisfied, 0);
    assert.equal(policy.documentSummary.percent, 100);
    assert.ok(policy.documentRequirements.every((r) => r.required === false), "every supplementary document card is optional");
    const licenseReq = policy.documentRequirements.find((r) => r.documentType === "license");
    assert.equal(licenseReq?.done, false, "license remains outstanding professional evidence");
  });

  test("evaluateRequirements (capability prerequisites) agrees: identity complete at 100% required", () => {
    const progress = evaluateRequirements(getIdentityRequirements(), {
      identityApproved: true,
      documentsByType: {},
    });
    assert.equal(progress.percent, 100);
    const pending = evaluateRequirements(getIdentityRequirements(), {
      identityApproved: false,
      documentsByType: { national_card: "approved" },
    });
    assert.equal(pending.percent, 50, "half-completed legacy identity stays visibly half");
  });

  test("upload block predicate: approved blocks identity types only, any approval spelling", () => {
    assert.equal(legacyIdentityUploadBlocked("approved", "national_card"), true);
    assert.equal(legacyIdentityUploadBlocked("verified", "selfie"), true, "legacy 'verified' spelling is also approved");
    assert.equal(legacyIdentityUploadBlocked("approved", "license"), false);
    assert.equal(legacyIdentityUploadBlocked("approved", "certificate"), false);
    assert.equal(legacyIdentityUploadBlocked("pending", "national_card"), false);
    assert.equal(legacyIdentityUploadBlocked("rejected", "selfie"), false, "needs-correction flow stays open");
    assert.equal(legacyIdentityUploadBlocked("under_review", "national_card"), false);
    assert.equal(legacyIdentityUploadBlocked(null, "national_card"), false);
    assert.equal(isIdentityApproved("approved") && isIdentityApproved("verified"), true);
  });

  test("document review can never recompute a live approval away (downgrade bug)", () => {
    // The exact production contradiction: live-verified specialist, then an
    // admin reviews any legacy document (e.g. rejects a stale selfie).
    assert.equal(
      resolveIdentityReviewStatus({
        requiredDocumentsApproved: false,
        anyRequiredDocumentRejected: true,
        liveIdentityEverVerified: true,
        currentStatus: "approved",
      }),
      "approved"
    );
    assert.equal(
      resolveIdentityReviewStatus({
        requiredDocumentsApproved: false,
        anyRequiredDocumentRejected: false,
        liveIdentityEverVerified: true,
        currentStatus: "verified",
      }),
      "approved",
      "legacy 'verified' spelling is preserved as approved"
    );
  });

  test("legacy-only specialists keep the original document-driven rule", () => {
    const base = { liveIdentityEverVerified: false, currentStatus: "pending" as const };
    assert.equal(resolveIdentityReviewStatus({ ...base, requiredDocumentsApproved: true, anyRequiredDocumentRejected: false }), "approved");
    assert.equal(resolveIdentityReviewStatus({ ...base, requiredDocumentsApproved: false, anyRequiredDocumentRejected: true }), "rejected");
    assert.equal(resolveIdentityReviewStatus({ ...base, requiredDocumentsApproved: false, anyRequiredDocumentRejected: false }), "pending");
  });

  test("an explicit non-approved status (e.g. suspension) is never overwritten by preservation", () => {
    assert.equal(
      resolveIdentityReviewStatus({
        requiredDocumentsApproved: false,
        anyRequiredDocumentRejected: true,
        liveIdentityEverVerified: true,
        currentStatus: "suspended",
      }),
      "rejected",
      "preservation only refuses to downgrade an APPROVAL; admin state wins otherwise"
    );
  });

  test("source contracts: uploads blocked server-side, forms hidden client-side", () => {
    const single = read("src/app/api/specialists/me/documents/route.ts");
    const batch = read("src/app/api/specialists/me/documents/batch/route.ts");
    const review = read("src/core/trust/identityReview.ts");
    for (const src of [single, batch]) {
      assert.match(src, /legacyIdentityUploadBlocked/, "both upload routes enforce the block");
      assert.match(src, /IDENTITY_ALREADY_VERIFIED/);
    }
    assert.match(review, /resolveIdentityReviewStatus/);
    assert.match(review, /specialistOnboardingIdentity/, "review reads live evidence before recomputing");
    const page = read("src/app/specialist/trust/page.tsx");
    assert.match(page, /visibleDocumentRequirements/, "identity page filters retired identity cards");
    assert.match(page, /IDENTITY_REQUIRED_DOCUMENT_TYPES/);
    const profile = read("src/app/specialist/profile/page.tsx");
    assert.doesNotMatch(profile, /visibleDocumentRequirements/, "documents moved off the profile page");
  });
});

// ─── 4. Journey: first incomplete step + destinations ───────────────────────

describe("onboarding journey derivation (DB facts only)", () => {
  test("brand-new specialist starts at services", () => {
    assert.equal(firstIncompleteSpecialistOnboardingPath(facts({})), "/specialist/services");
  });

  test("service claimed but not configured still points at services", () => {
    assert.equal(
      firstIncompleteSpecialistOnboardingPath(facts({ hasClaimedService: true })),
      "/specialist/services"
    );
  });

  // Mission 9: service setup is the ENTIRE mandatory onboarding — identity
  // is optional trust evidence and never resumes/redirects into onboarding.
  test("only services configured (identity not done) is COMPLETE — dashboard, never verification", () => {
    assert.equal(
      firstIncompleteSpecialistOnboardingPath(
        facts({ hasClaimedService: true, hasServiceConfiguration: true })
      ),
      null
    );
  });

  test("identity complete but photo pending is COMPLETE (photo never gates)", () => {
    const done = facts({
      hasClaimedService: true,
      hasServiceConfiguration: true,
      identityVerified: true,
      hasSubmittedPersonnelPhoto: true,
      personnelPhotoApproved: false,
    });
    assert.equal(firstIncompleteSpecialistOnboardingPath(done), null);
    const state = inferOnboardingState(done);
    assert.equal(state.step, "photo", "photo is tracked for UX progress only");
    assert.deepEqual(state.completedSteps, ["services", "identity", "complete"]);
  });

  test("fully verified specialist is never routed back to onboarding", () => {
    const done = facts({
      hasClaimedService: true,
      hasServiceConfiguration: true,
      identityVerified: true,
      personnelPhotoApproved: true,
    });
    assert.equal(firstIncompleteSpecialistOnboardingPath(done), null);
    assert.equal(inferOnboardingState(done).step, "complete");
  });

  test("login destination: incomplete specialist cannot bypass via crafted next", () => {
    assert.equal(
      resolvePostAuthDestination({
        role: "specialist",
        requestedPath: "/specialist/earnings",
        specialistOnboardingComplete: false,
        specialistOnboardingPath: "/specialist/verification",
      }),
      "/specialist/verification"
    );
    assert.equal(
      resolvePostAuthDestination({
        role: "specialist",
        requestedPath: "/specialist/dashboard",
        specialistOnboardingComplete: false,
        specialistOnboardingPath: "/specialist/services",
      }),
      "/specialist/services?onboarding=1",
      "services step carries the onboarding journey marker"
    );
  });

  test("login destination: complete specialist keeps role home / allowed next", () => {
    const dest = resolvePostAuthDestination({
      role: "specialist",
      requestedPath: "/specialist/dashboard",
      specialistOnboardingComplete: true,
      specialistOnboardingPath: undefined,
    });
    assert.equal(dest, "/specialist/dashboard");
  });

  test("source contracts: step-advance navigation uses fresh facts, fail-closed", () => {
    const services = read("src/app/specialist/services/page.tsx");
    assert.match(services, /firstIncompleteSpecialistOnboardingPath/);
    assert.match(services, /router\.replace\("\/specialist\/trust"\)/, "saved setup continues to the identity & competency page (funnel step)");
    assert.doesNotMatch(services, /router\.replace\("\/specialist\/verification/);
    assert.match(services, /\/api\/specialists\/me\/onboarding/, "next step comes from a fresh facts read");
    const verification = read("src/app/specialist/verification/SpecialistOnboardingVerification.tsx");
    assert.match(verification, /<ShamsiDatePicker/, "birth date is a calendar picker, not free text");
    assert.match(verification, /canonicalNationalCode/);
    assert.match(verification, /canonicalBirthDate/);
    assert.match(verification, /formatJalaliForApiIr/);
    assert.match(verification, /invalidateQueries/, "completion invalidates lock surfaces immediately");
    assert.doesNotMatch(verification, /router\.replace\("\/specialist\/dashboard"\)/, "Mission 9: optional identity step never force-redirects");
  });
});

// ─── 5. Fail-closed presentation ────────────────────────────────────────────

describe("capability lock presentation fails closed", () => {
  test("unknown/loading/error state renders locked, never open", () => {
    assert.equal(navLinkPresentation(undefined, false), "locked");
    assert.equal(navLinkPresentation("enabled", false), "locked", "stale enabled + unknown must not show open");
    assert.equal(navLinkPresentation("locked", false), "locked");
    assert.equal(navLinkPresentation(undefined, true), "locked");
  });

  test("known states render faithfully", () => {
    assert.equal(navLinkPresentation("enabled", true), "enabled");
    assert.equal(navLinkPresentation("locked", true), "locked");
    assert.equal(navLinkPresentation("hidden", true), "hidden");
  });

  test("source contract: onboarding API failures are 503 fail-closed, never pass-through", () => {
    const access = read("src/app/api/_lib/onboarding-access.ts");
    assert.match(access, /ONBOARDING_STATUS_UNAVAILABLE/);
    assert.match(access, /status: 503/);
    assert.match(access, /ONBOARDING_REQUIRED/);
  });

  test("source contract: picker disables future days and is the only birth-date entry", () => {
    const verification = read("src/app/specialist/verification/SpecialistOnboardingVerification.tsx");
    assert.doesNotMatch(
      verification,
      /label="تاریخ تولد \(شمسی\)"\s*\n\s*value=\{birthDate\}\s*\n\s*onChange=\{\(event\)/,
      "no free-text birth-date input remains"
    );
    const picker = read("src/components/ui/ShamsiDatePicker.tsx");
    assert.match(picker, /buildJalaliMonthGrid/);
    assert.match(picker, /cell\.isFuture/);
  });
});
