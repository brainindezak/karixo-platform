// ─── QUALIFICATION DECISION MODEL SUITE (Mission 8) ─────────────────────────
// Durable real-PostgreSQL tests for the explicit-decision-source model:
//   - central evaluator (one path) + structured result + fingerprint
//   - event-driven outbox re-evaluation (enqueue/drain, idempotent)
//   - offers/bookings decision path: distinct 403 codes vs 503 on infra fail
//   - admin decisions preserved; concurrency-safe; RLS/tamper resistance
//   - the 20 Mission-8 acceptance scenarios (mapped in comments)
//
// Requires DATABASE_URL pointing at a migrated disposable PostgreSQL
// (all migrations applied). Fixtures use unique ids and are cleaned up.

import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  specialistProfiles,
  specialistServices,
  specialistServiceQualifications,
  specialistPortfolio,
  services,
  categories,
  clientProfiles,
  requests,
  offers,
  bookings,
  verificationDocuments,
  specialistOnboardingIdentity,
  serviceBookingConfigs,
  serviceRiskOverrides,
} from "@/db/schema";
import { serviceIdFromSlug } from "@/db/taxonomy";
import { getServiceRiskProfile } from "@/db/service-risk";
import {
  ensureQualificationRows,
  evaluateQualificationForSpecialist,
  evaluateEngineQualificationsForSpecialist,
  enqueueQualificationReEvaluation,
  enqueueQualificationReEvaluationsForService,
  drainQualificationReEvaluations,
  getQualification,
  checkServiceEligibility,
} from "@/core/trust/qualification-db";
import { QUALIFICATION_ENGINE_VERSION } from "@/core/trust/qualification";
import { createSession } from "@/app/api/_lib/session-manager";
import { POST as offersPost } from "@/app/api/offers/route";
import { POST as bookingsPost } from "@/app/api/bookings/route";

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

const uniq = (p: string) => `${p}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const phone = () => `09${Math.floor(1e9 + Math.random() * 9e9)}`;

const createdUserIds: string[] = [];
const createdProfileIds: string[] = [];
const createdRequestIds: string[] = [];
const touchedServiceIds: string[] = [];

async function makeApprovedSpecialist(slug: string, opts?: { years?: number; jobs?: number }) {
  const userId = uniq("usr_m8");
  await db.insert(users).values({
    id: userId, phone: phone(), role: "specialist", isActive: true, firstName: "تست", lastName: "ماموریت۸",
  }).onConflictDoNothing();
  createdUserIds.push(userId);
  const profileId = uniq("spc_m8");
  await db.insert(specialistProfiles).values({
    id: profileId, userId, verificationStatus: "approved", isAvailable: true, skills: [],
    experienceYears: opts?.years ?? 0, completedJobs: opts?.jobs ?? 0, trustScore: 0,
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
  const clientUserId = uniq("usr_client_m8");
  await db.insert(users).values({ id: clientUserId, phone: phone(), role: "client", isActive: true }).onConflictDoNothing();
  createdUserIds.push(clientUserId);
  const clientId = uniq("cli_m8");
  await db.insert(clientProfiles).values({ id: clientId, userId: clientUserId }).onConflictDoNothing();
  const serviceId = serviceIdFromSlug(slug);
  const [svc] = await db.select({ categoryId: services.categoryId }).from(services)
    .where(eq(services.id, serviceId)).limit(1);
  if (!svc) throw new Error(`seeded service row missing: ${slug}`);
  const id = uniq("req_m8");
  await db.insert(requests).values({
    id, clientId, userId: clientUserId, categoryId: svc.categoryId, serviceId,
    title: "درخواست تست ماموریت ۸", description: "شرح تست مدل تصمیم صلاحیت ماموریت ۸",
    status: "waiting_for_offers",
  });
  createdRequestIds.push(id);
  return { id, serviceId, clientUserId };
}

async function sendOffer(userId: string, requestId: string, extra?: Record<string, unknown>) {
  const { token } = await createSession({ userId });
  const res = await offersPost(new NextRequest("http://localhost:3000/api/offers", {
    method: "POST",
    headers: { cookie: `karixo_session=${token}`, "content-type": "application/json" },
    body: JSON.stringify({ requestId, price: 500000, estimatedDays: 2, description: "توضیحات کافی پیشنهاد تست ماموریت ۸", ...extra }),
  }));
  const body = await res.json().catch(() => ({} as Record<string, unknown>));
  return { status: res.status, body };
}

async function sendBooking(userId: string, profileId: string, serviceId: string) {
  const { token } = await createSession({ userId });
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const res = await bookingsPost(new NextRequest("http://localhost:3000/api/bookings", {
    method: "POST",
    headers: { cookie: `karixo_session=${token}`, "content-type": "application/json" },
    body: JSON.stringify({ specialistId: profileId, serviceId, bookingDate: tomorrow, startTime: "10:00" }),
  }));
  const body = await res.json().catch(() => ({} as Record<string, unknown>));
  return { status: res.status, body };
}

async function setEvidence(profileId: string, years: number, jobs: number) {
  await db.update(specialistProfiles)
    .set({ experienceYears: years, completedJobs: jobs, trustScore: 80 })
    .where(eq(specialistProfiles.id, profileId));
}

async function addLicense(profileId: string, slug: string, opts?: { expired?: boolean; wrongScope?: boolean }) {
  const crit = getServiceRiskProfile(slug)!;
  await db.insert(verificationDocuments).values({
    id: randomUUID(), specialistId: profileId, documentType: "license",
    fileUrl: "/mock-storage/license-m8.jpg", status: "approved",
    expiresAt: new Date(Date.now() + (opts?.expired ? -86400000 : 365 * 86400000)),
    metadata: { scope: [opts?.wrongScope ? "unrelated-category" : crit.categorySlug] },
  }).onConflictDoNothing();
}

async function adminUser() {
  const adminId = uniq("usr_admin_m8");
  await db.insert(users).values({ id: adminId, phone: phone(), role: "admin", isActive: true }).onConflictDoNothing();
  createdUserIds.push(adminId);
  return adminId;
}

async function countOffersFor(specId: string) {
  const rows = await db.select({ id: offers.id }).from(offers).where(eq(offers.specialistId, specId));
  return rows.length;
}

async function runScenarios() {
  // S1 valid KYC + sufficient evidence → offer succeeds
  {
    const spec = await makeApprovedSpecialist("mobile-repair", { years: 6, jobs: 40 });
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "profile_evidence_changed" });
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const req = await makeClientRequest("mobile-repair");
    const offer = await sendOffer(spec.userId, req.id);
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    check("S1 valid KYC+evidence → offer 200, engine/approved",
      offer.status === 200 && row?.status === "approved" && row?.decisionSource === "engine" && row?.reasonCode != null, { offer, row });
  }

  // S2 valid KYC, no evidence → distinct denial
  {
    const spec = await makeApprovedSpecialist("mobile-repair");
    const req = await makeClientRequest("mobile-repair");
    const offer = await sendOffer(spec.userId, req.id);
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    // Mission 9: KYC alone never gated activity in the new model either —
    // the offer succeeds immediately; the row is approved/auto by the engine.
    check("S2 KYC alone → offer 200 (Mission 9 free activity; engine approved/auto)",
      offer.status === 200 && row?.status === "approved" && row?.path === "auto" && row?.decisionSource === "engine", { offer, row });
  }

  // S3 incomplete KYC → blocked before qualification
  {
    const userId = uniq("usr_m8_no119");
    await db.insert(users).values({ id: userId, phone: phone(), role: "specialist", isActive: true }).onConflictDoNothing();
    createdUserIds.push(userId);
    const profileId = uniq("spc_m8_no119");
    await db.insert(specialistProfiles).values({
      id: profileId, userId, verificationStatus: "pending", isAvailable: true, skills: [],
      experienceYears: 10, completedJobs: 100, trustScore: 90,
    }).onConflictDoNothing();
    createdProfileIds.push(profileId);
    const serviceId = serviceIdFromSlug("mobile-repair");
    await db.insert(specialistServices).values({ specialistId: profileId, serviceId, isActive: true }).onConflictDoNothing();
    await db.insert(serviceBookingConfigs).values({ specialistId: profileId, serviceId, isActive: true, deliveryModes: ["on_site"] }).onConflictDoNothing();
    await ensureQualificationRows(db, { specialistId: profileId, identityApproved: false, serviceIds: [serviceId] });
    const req = await makeClientRequest("mobile-repair");
    const offer = await sendOffer(userId, req.id);
    check("S3 incomplete KYC → offer refused (403/401, never 200)",
      offer.status !== 200 && (await countOffersFor(profileId)) === 0, offer);
  }

  // S4 qualified for A only → A allowed, B denied
  {
    const spec = await makeApprovedSpecialist("home-cleaning", { years: 3, jobs: 20 });
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const reqA = await makeClientRequest("home-cleaning");
    const offerA = await sendOffer(spec.userId, reqA.id);
    const reqB = await makeClientRequest("office-cleaning");
    const offerB = await sendOffer(spec.userId, reqB.id);
    check("S4 qualified A only → A 200, B 403 (no leakage)",
      offerA.status === 200 && offerB.status === 403, { offerA, offerB });
  }

  // S5 document approved after row created → outbox re-eval approves
  {
    const spec = await makeApprovedSpecialist("family-lawyer");
    const before = await getQualification(db, spec.profileId, spec.serviceId);
    await addLicense(spec.profileId, "family-lawyer");
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "document_approved" });
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const after = await getQualification(db, spec.profileId, spec.serviceId);
    check("S5 doc approved later → re-eval approves/documented",
      before?.status !== "approved" && after?.status === "approved" && after?.path === "documented" && after?.decisionSource === "engine", { before, after });
  }

  // S6 portfolio added → evidence changes (fingerprint moves, may approve LOW)
  {
    const spec = await makeApprovedSpecialist("home-cleaning");
    const before = await getQualification(db, spec.profileId, spec.serviceId);
    await db.insert(specialistPortfolio).values({ specialistId: spec.profileId, title: "نمونه‌کار تست ۸" }).onConflictDoNothing();
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "portfolio_changed" });
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const after = await getQualification(db, spec.profileId, spec.serviceId);
    check("S6 portfolio added → evaluation runs (fingerprint/version stamped)",
      !!after?.evidenceFingerprint && !!after?.evaluatedAt && after?.engineVersion === QUALIFICATION_ENGINE_VERSION,
      { beforeFp: before?.evidenceFingerprint, after });
  }

  // S7 completed order/history → evidence change re-evaluates
  {
    const spec = await makeApprovedSpecialist("mobile-repair");
    await setEvidence(spec.profileId, 6, 40);
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "order_completed" });
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    const req = await makeClientRequest("mobile-repair");
    const offer = await sendOffer(spec.userId, req.id);
    check("S7 history evidence → approved + offer 200", row?.status === "approved" && offer.status === 200, { row, offer });
  }

  // S8 license expired → blocked with LICENSE_EXPIRED
  {
    const spec = await makeApprovedSpecialist("family-lawyer");
    await addLicense(spec.profileId, "family-lawyer", { expired: true });
    const req = await makeClientRequest("family-lawyer");
    const offer = await sendOffer(spec.userId, req.id);
    const elig = await checkServiceEligibility(db, { specialistId: spec.profileId, identityApproved: true, serviceId: spec.serviceId });
    // The capability layer (stored row) reports LICENSE_REQUIRED; once the
    // central evaluator runs, the stored row carries license_expired and the
    // pure-read path yields LICENSE_EXPIRED. Both are license-specific.
    const ev = await evaluateQualificationForSpecialist(db, spec.profileId, spec.serviceId, { identityApprovedOverride: true });
    const elig2 = await checkServiceEligibility(db, { specialistId: spec.profileId, identityApproved: true, serviceId: spec.serviceId });
    check("S8 expired license → license-specific denial (reasonCode license_expired)",
      offer.status === 403 && ev.reasonCode === "license_expired" && ev.status !== "approved", { offer, ev: { rc: ev.reasonCode }, elig2: elig2.code });
  }

  // S9 license wrong scope → blocked
  {
    const spec = await makeApprovedSpecialist("family-lawyer");
    await addLicense(spec.profileId, "family-lawyer", { wrongScope: true });
    const req = await makeClientRequest("family-lawyer");
    const offer = await sendOffer(spec.userId, req.id);
    check("S9 wrong-scope license → 403, no offer", offer.status === 403 && (await countOffersFor(spec.profileId)) === 0, offer);
  }

  // S10 admin suspension → never bypassed
  {
    const adminId = await adminUser();
    const spec = await makeApprovedSpecialist("home-cleaning", { years: 5, jobs: 50 });
    await db.update(specialistServiceQualifications)
      .set({ status: "suspended", decisionSource: "admin", reviewedBy: adminId, reviewedAt: new Date(), reasonCode: "admin_suspended" })
      .where(eq(specialistServiceQualifications.specialistId, spec.profileId));
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "profile_evidence_changed" });
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    const req = await makeClientRequest("home-cleaning");
    const offer = await sendOffer(spec.userId, req.id);
    // Mission 9: the admin decision row is preserved verbatim by the engine,
    // but a suspended QUALIFICATION (non-license) no longer blocks activity.
    check("S10 admin suspension preserved after re-eval (offer free on non-license service)",
      row?.status === "suspended" && row?.decisionSource === "admin" && offer.status === 200, { row, offer });
  }

  // S11 admin rejection → never auto-approved
  {
    const adminId = await adminUser();
    const spec = await makeApprovedSpecialist("mobile-repair", { years: 9, jobs: 90 });
    await db.update(specialistServiceQualifications)
      .set({ status: "rejected", decisionSource: "admin", reviewedBy: adminId, reviewedAt: new Date(), reasonCode: "admin_rejected" })
      .where(eq(specialistServiceQualifications.specialistId, spec.profileId));
    const evaluation = await evaluateQualificationForSpecialist(db, spec.profileId, spec.serviceId, { identityApprovedOverride: true });
    const req = await makeClientRequest("mobile-repair");
    const offer = await sendOffer(spec.userId, req.id);
    // Mission 9: admin rejection is preserved in the row/evaluation, but on
    // a non-license service it no longer blocks marketplace activity.
    check("S11 admin rejection preserved in evaluation (offer free on non-license service)",
      evaluation.status === "rejected" && evaluation.decisionSource === "admin" && offer.status === 200, { evaluation, offer });
  }

  // S12 manual admin approval preserved + scoped
  {
    const adminId = await adminUser();
    const spec = await makeApprovedSpecialist("mobile-repair");
    await db.update(specialistServiceQualifications)
      .set({ status: "approved", path: "documented", decisionSource: "admin", reviewedBy: adminId, reviewedAt: new Date(), reasonCode: "admin_approved", evidenceFingerprint: null })
      .where(eq(specialistServiceQualifications.specialistId, spec.profileId));
    await setEvidence(spec.profileId, 0, 0); // evidence removed — admin decision must stand
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "profile_evidence_changed" });
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const req = await makeClientRequest("mobile-repair");
    const offer = await sendOffer(spec.userId, req.id);
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    check("S12 admin approval preserved scoped (offer 200, source=admin)",
      offer.status === 200 && row?.status === "approved" && row?.decisionSource === "admin", { offer, row });
  }

  // S13 risk-rule change → dependents re-evaluated via outbox
  {
    const spec = await makeApprovedSpecialist("mobile-repair", { years: 6, jobs: 40 });
    const serviceId = spec.serviceId;
    touchedServiceIds.push(serviceId);
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const before = await getQualification(db, spec.profileId, serviceId);
    // Tighten to CRITICAL+license via override: the previously-approved
    // MEDIUM evidence must now fail closed until a license exists.
    const overrideAdmin = await adminUser();
    await db.insert(serviceRiskOverrides).values({
      serviceId, riskLevel: "CRITICAL", requiresLicense: true, reasonFa: "تست ماموریت ۸", createdBy: overrideAdmin,
    }).onConflictDoUpdate({
      target: serviceRiskOverrides.serviceId,
      set: { riskLevel: "CRITICAL", requiresLicense: true, reasonFa: "تست ماموریت ۸", updatedAt: new Date() },
    });
    await enqueueQualificationReEvaluationsForService(db, serviceId, "risk_rule_changed");
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const after = await getQualification(db, spec.profileId, serviceId);
    check("S13 risk-rule tightening → dependent re-evaluated (no longer approved without license)",
      before?.status === "approved" && after?.status !== "approved", { before: { s: before?.status }, after: { s: after?.status, rc: after?.reasonCode } });
    await db.delete(serviceRiskOverrides).where(eq(serviceRiskOverrides.serviceId, serviceId));
  }

  // S14 duplicate event → stable, no duplicate rows/history
  {
    const spec = await makeApprovedSpecialist("mobile-repair", { years: 6, jobs: 40 });
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "profile_evidence_changed" });
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "profile_evidence_changed" });
    const pending = await db.execute(sql`SELECT count(*)::int AS c FROM qualification_re_evaluations WHERE specialist_id = ${spec.profileId} AND status = 'pending' AND service_id IS NULL`);
    const pendingCount = (pending as unknown as { rows?: Array<{ c: number }> }).rows?.[0]?.c;
    check("S14 duplicate pending event deduped (one pending row)", pendingCount === 1, pendingCount);
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const fp1 = (await getQualification(db, spec.profileId, spec.serviceId))?.evidenceFingerprint;
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "profile_evidence_changed" });
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const rows = await db.select({ id: specialistServiceQualifications.id })
      .from(specialistServiceQualifications)
      .where(and(eq(specialistServiceQualifications.specialistId, spec.profileId), eq(specialistServiceQualifications.serviceId, spec.serviceId)));
    const fp2 = (await getQualification(db, spec.profileId, spec.serviceId))?.evidenceFingerprint;
    check("S14 re-drain idempotent: one row, stable fingerprint", rows.length === 1 && fp1 === fp2 && !!fp1, { rows: rows.length, fp1, fp2 });
  }

  // S15 concurrent evaluations → single consistent row
  {
    const spec = await makeApprovedSpecialist("mobile-repair", { years: 6, jobs: 40 });
    const results = await Promise.allSettled(Array.from({ length: 8 }, () =>
      evaluateQualificationForSpecialist(db, spec.profileId, spec.serviceId, { identityApprovedOverride: true })));
    const rows = await db.select({ id: specialistServiceQualifications.id, status: specialistServiceQualifications.status })
      .from(specialistServiceQualifications)
      .where(and(eq(specialistServiceQualifications.specialistId, spec.profileId), eq(specialistServiceQualifications.serviceId, spec.serviceId)));
    check("S15 concurrent evals → one approved row, none crashed hard",
      rows.length === 1 && rows[0].status === "approved" && results.some((r) => r.status === "fulfilled"), { rows, results: results.map((r) => r.status) });
  }

  // S16 evidence concurrent with offer → consistent decision (offer reflects latest)
  {
    const spec = await makeApprovedSpecialist("mobile-repair");
    const req = await makeClientRequest("mobile-repair");
    // evidence arrives, THEN offer — in-tx evaluation must see it
    await setEvidence(spec.profileId, 6, 40);
    const offer = await sendOffer(spec.userId, req.id);
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    check("S16 evidence-before-offer → in-tx eval approves, offer 200",
      offer.status === 200 && row?.status === "approved", { offer, row });
  }

  // S17 DB error in evaluation → flag 503 distinct (simulated by bogus id through evaluator contract)
  {
    // A nonexistent specialist must FAIL (throw), never fabricate approved.
    let threw = false;
    try {
      await evaluateQualificationForSpecialist(db, uniq("spc_missing"), serviceIdFromSlug("mobile-repair"));
    } catch {
      threw = true;
    }
    check("S17 evaluator throws on missing profile (fail-closed contract)", threw);
    // Bookings: unqualified specialist gets distinct 403 (no collapse to LICENSE_REQUIRED)
    const spec = await makeApprovedSpecialist("mobile-repair");
    const booking = await sendBooking(spec.userId, spec.profileId, spec.serviceId);
    const bookingRows = await db.select({ id: bookings.id }).from(bookings).where(eq(bookings.specialistId, spec.profileId));
    check("S17b bookings deny unqualified (refused + no booking row)",
      booking.status !== 200 && bookingRows.length === 0, { booking, rows: bookingRows.length });
  }

  // S18 RLS denial → no bypass: cross-specialist tamper attempt via offers body ids
  {
    const spec = await makeApprovedSpecialist("mobile-repair", { years: 6, jobs: 40 });
    const other = await makeApprovedSpecialist("mobile-repair", { years: 6, jobs: 40 });
    const req = await makeClientRequest("mobile-repair");
    // Attacker (other) tries to submit with victim's profile id in body
    const offer = await sendOffer(other.userId, req.id, { specialistId: spec.profileId, serviceId: spec.serviceId });
    const victimOffers = await countOffersFor(spec.profileId);
    check("S18 body specialist/service ids ignored (no cross-account offer)",
      victimOffers === 0, { offer, victimOffers });
  }

  // S19 invalid/other-account specialist id → reject
  {
    const spec = await makeApprovedSpecialist("mobile-repair", { years: 6, jobs: 40 });
    const req = await makeClientRequest("mobile-repair");
    const asClient = await sendOffer(req.clientUserId, req.id);
    const asFake = await sendOffer(uniq("usr_ghost"), req.id).catch(() => ({ status: 0, body: {} }));
    check("S19 client-role / unknown account offer refused",
      asClient.status === 403 && asFake.status !== 200, { asClient, asFake });
    void spec;
  }

  // S20 stone-facade pattern: MEDIUM, no license required, experiential allowed
  {
    const slug = "stone-facade";
    const riskProfile = getServiceRiskProfile(slug);
    const spec = await makeApprovedSpecialist(slug, { years: 5, jobs: 30 });
    await enqueueQualificationReEvaluation(db, { specialistId: spec.profileId, reason: "profile_evidence_changed" });
    await drainQualificationReEvaluations(db, { specialistId: spec.profileId, limit: 10 });
    const req = await makeClientRequest(slug);
    const offer = await sendOffer(spec.userId, req.id);
    const row = await getQualification(db, spec.profileId, spec.serviceId);
    check("S20 stone-facade (MEDIUM/exp) qualified specialist → offer path consistent",
      !!riskProfile && row?.status === "approved" && offer.status === 200, { risk: riskProfile?.risk, row, offer });
  }

  // Engine-wide: evaluateEngineQualificationsForSpecialist covers all claims
  {
    const spec = await makeApprovedSpecialist("home-cleaning", { years: 2, jobs: 10 });
    const extraService = serviceIdFromSlug("office-cleaning");
    await db.insert(specialistServices).values({ specialistId: spec.profileId, serviceId: extraService, isActive: true }).onConflictDoNothing();
    await ensureQualificationRows(db, { specialistId: spec.profileId, identityApproved: true, serviceIds: [extraService] });
    const summary = await evaluateEngineQualificationsForSpecialist(db, spec.profileId, { identityApprovedOverride: true });
    check("engine-wide eval returns per-service summary", summary.evaluated >= 2, summary);
  }

  // Fingerprint moves when evidence changes (DB-level, via evaluator)
  {
    const spec = await makeApprovedSpecialist("mobile-repair", { years: 1, jobs: 0 });
    const row1 = await getQualification(db, spec.profileId, spec.serviceId);
    await setEvidence(spec.profileId, 6, 40);
    const ev = await evaluateQualificationForSpecialist(db, spec.profileId, spec.serviceId, { identityApprovedOverride: true });
    check("fingerprint changes with evidence change",
      !!row1?.evidenceFingerprint && !!ev.evidenceFingerprint && ev.evidenceFingerprint !== row1.evidenceFingerprint && /^[0-9a-f]{64}$/.test(ev.evidenceFingerprint ?? ""),
      { before: row1?.evidenceFingerprint, after: ev.evidenceFingerprint });
  }
}

async function cleanup() {
  for (const pid of createdProfileIds) {
    await db.delete(offers).where(eq(offers.specialistId, pid)).catch(() => undefined);
    await db.delete(bookings).where(eq(bookings.specialistId, pid)).catch(() => undefined);
    await db.delete(verificationDocuments).where(eq(verificationDocuments.specialistId, pid)).catch(() => undefined);
  }
  for (const rid of createdRequestIds) {
    await db.delete(offers).where(eq(offers.requestId, rid)).catch(() => undefined);
    await db.delete(requests).where(eq(requests.id, rid)).catch(() => undefined);
  }
  for (const sid of touchedServiceIds) {
    await db.delete(serviceRiskOverrides).where(eq(serviceRiskOverrides.serviceId, sid)).catch(() => undefined);
  }
  for (const pid of createdProfileIds) {
    await db.delete(specialistProfiles).where(eq(specialistProfiles.id, pid)).catch(() => undefined);
  }
  for (const uid of createdUserIds) {
    await db.delete(users).where(eq(users.id, uid)).catch(() => undefined);
  }
  // orphan outbox rows for removed profiles are cascading-deleted via FK;
  // any leftovers with test prefixes are removed explicitly.
  await db.execute(sql`DELETE FROM qualification_re_evaluations WHERE specialist_id LIKE 'spc_m8%'`).catch(() => undefined);
}

async function main() {
  console.log("\n=======================================================");
  console.log("🎓 QUALIFICATION DECISION MODEL SUITE (Mission 8)");
  console.log("=======================================================");
  try {
    await runScenarios();
  } finally {
    await cleanup();
  }
  // verify cleanup: no leftover test fixtures
  const leftover = await db.execute(sql`SELECT count(*)::int AS c FROM specialist_profiles WHERE id LIKE 'spc_m8%'`);
  const c = (leftover as unknown as { rows?: Array<{ c: number }> }).rows?.[0]?.c;
  check("cleanup leaves no spc_m8 fixtures", c === 0, c);
  console.log(`\n──────────────────────────────────────────`);
  console.log(`Suite result: ${passed} passed, ${failed} failed`);
  console.log(`──────────────────────────────────────────`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("Suite crashed:", err);
  process.exit(1);
});
