process.env.DATABASE_RLS_CONTEXT_ENABLED = "true";
// Mission 9 acceptance (extended): professional trust center end-to-end.
// Real-PostgreSQL coverage of the refined model:
//   1. admin-approved portfolio earns the correct points (route-level)
//   2. self-declared experience is NEVER presented as documented
//   3. a valid experience document earns documented points + tag
//   4. approved personnel photo: +5, tag, but the file NEVER becomes public
//   5. score stays within 0..100 and equals the component sum in all cases
//   6. reading a notification never recreates it
//   7. real completion resolves the suggestion; regression opens a new cycle
//   8. reject + resubmit produces correct, deduped notifications
//   9. activation (service config save path) creates trust notifications
//  10. repeated dashboard/trust recomputes create no duplicate notifications
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { db } from "@/db";
import {
  users, specialistProfiles, specialistPrivateProfiles, specialistServices,
  serviceBookingConfigs, specialistOnboardingIdentity, specialistPortfolio,
  specialistPersonnelPhotos, verificationDocuments, notifications, storedFiles,
} from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";
import {
  computeProfessionalTrust, loadProfessionalTrustEvidence,
  recomputeProfessionalTrust, recomputeProfessionalTrustForOwner,
  notifyTrustRejection, notifyTrustIdentityMismatch, notifyTrustTechnicalFailure,
  syncTrustNotifications, PROFESSIONAL_TRUST_MAX,
  EXPERIENCE_DECLARED_MAX, EXPERIENCE_DOCUMENTED_POINTS,
  type ProfessionalTrustEvidence,
} from "@/core/trust/professionalTrust";
import { createSession } from "@/app/api/_lib/session-manager";
import { markNotificationRead } from "@/app/api/_lib/notify";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import { POST as portfolioReviewPost } from "@/app/api/admin/specialists/[id]/portfolio/[itemId]/review/route";
import { POST as personnelPhotoReviewPost } from "@/app/api/admin/specialists/[id]/personnel-photo/[photoId]/review/route";

let pass = 0, fail = 0;
const check = (name: string, cond: boolean, extra?: unknown) => {
  if (cond) { pass++; console.log(`✅ ${name}`); }
  else { fail++; console.log(`❌ ${name}`, extra ?? ""); }
};
const tag = `m9acc_${randomUUID().slice(0, 8)}`;
const phone = () => `0919${String(Math.floor(1000000 + Math.random() * 9000000))}`.slice(0, 11);
const cleanup: Array<() => Promise<void>> = [];

function registerCleanup(userId: string, profileId: string) {
  cleanup.push(async () => {
    await db.delete(specialistPersonnelPhotos).where(eq(specialistPersonnelPhotos.specialistId, profileId)).catch(() => {});
    await db.delete(specialistPortfolio).where(eq(specialistPortfolio.specialistId, profileId)).catch(() => {});
    await db.delete(verificationDocuments).where(eq(verificationDocuments.specialistId, profileId)).catch(() => {});
    await db.delete(specialistOnboardingIdentity).where(eq(specialistOnboardingIdentity.specialistId, profileId)).catch(() => {});
    await db.delete(serviceBookingConfigs).where(eq(serviceBookingConfigs.specialistId, profileId)).catch(() => {});
    await db.delete(specialistServices).where(eq(specialistServices.specialistId, profileId)).catch(() => {});
    await db.delete(specialistPrivateProfiles).where(eq(specialistPrivateProfiles.specialistId, profileId)).catch(() => {});
    await db.delete(storedFiles).where(eq(storedFiles.ownerUserId, userId)).catch(() => {});
    await db.delete(specialistProfiles).where(eq(specialistProfiles.id, profileId)).catch(() => {});
    await db.delete(notifications).where(eq(notifications.userId, userId)).catch(() => {});
    await db.delete(users).where(eq(users.id, userId)).catch(() => {});
  });
}

async function makeSpecialist(slug: string, patch: Record<string, unknown> = {}) {
  const userId = `${tag}_${slug}_usr`;
  const profileId = `${tag}_${slug}_spc`;
  registerCleanup(userId, profileId);
  await db.insert(users).values({ id: userId, phone: phone(), role: "specialist", isActive: true, firstName: "تست", lastName: "اعتماد" });
  await db.insert(specialistProfiles).values({
    id: profileId, userId, verificationStatus: "approved", isAvailable: true,
    skills: [], experienceYears: 0, completedJobs: 0, trustScore: 0, ...patch,
  } as any);
  await db.insert(specialistPrivateProfiles).values({ specialistId: profileId }).onConflictDoNothing();
  return { userId, profileId };
}

async function anyActiveServiceId(): Promise<string> {
  const { services } = await import("@/db/schema");
  const [svc] = await db.select({ id: services.id }).from(services).where(eq(services.isActive, true)).limit(1);
  if (!svc) throw new Error("seeded active service missing");
  return svc.id;
}

async function configureActivity(profileId: string, serviceId: string) {
  await db.insert(specialistServices).values({ specialistId: profileId, serviceId, isActive: true }).onConflictDoNothing();
  await db.insert(serviceBookingConfigs).values({ specialistId: profileId, serviceId, isActive: true, deliveryModes: ["on_site"] }).onConflictDoNothing();
}

async function trustNotes(userId: string) {
  return db.select().from(notifications).where(eq(notifications.userId, userId))
    .then((rows) => rows.filter((n) => {
      const m = (n.metadata ?? {}) as Record<string, unknown>;
      return m.source === "professional_trust";
    }));
}
const keyOf = (n: { metadata: unknown }) => String((n.metadata as Record<string, unknown>)?.trustKey ?? "");
const metaOf = (n: { metadata: unknown }) => (n.metadata ?? {}) as Record<string, unknown>;

async function setIdentityVerified(profileId: string) {
  const now = new Date();
  await db.insert(specialistOnboardingIdentity).values({
    specialistId: profileId, status: "verified", shahkarStatus: "verified",
    personInfoStatus: "verified", providerSource: "apiir-live",
    providerCaseId: randomUUID(), verifiedAt: now,
    expiresAt: new Date(now.getTime() + 365 * 86400000),
  }).onConflictDoNothing();
}

async function main() {
  // ── Staff actor for route-level admin reviews ──────────────────────────
  const staffId = `${tag}_staff`;
  // NB: staff cleanup is registered LAST (below) — documents reviewed by this
  // staff user hold a NO ACTION FK to users.id, so the specialist cleanups
  // (which delete those documents) must run first.
  await db.insert(users).values({ id: staffId, phone: phone(), role: "super_admin", isActive: true, firstName: "ادمین", lastName: "تست" });
  const { token: staffToken } = await createSession({ userId: staffId });
  const staffCookie = { cookie: `karixo_session=${staffToken}`, "content-type": "application/json" };

  const serviceId = await anyActiveServiceId();
  check("seeded active service exists", !!serviceId);

  // ── S1: scoring flow (identity now worth 15) ────────────────────────────
  const a = await makeSpecialist("a");
  const bare = await recomputeProfessionalTrust(a.profileId);
  check("bare specialist recomputes without identity", typeof bare?.score === "number");
  const baseScore = bare?.score ?? -1;
  check("bare score is low (no activity config, no evidence)", baseScore <= 5, baseScore);

  await configureActivity(a.profileId, serviceId);
  const afterConfig = await recomputeProfessionalTrust(a.profileId);
  check("activity settings points after claim+config", (afterConfig?.score ?? 0) >= baseScore + 10, { baseScore, after: afterConfig?.score });

  await setIdentityVerified(a.profileId);
  const withIdentity = await recomputeProfessionalTrust(a.profileId);
  check("identity points after live verification = 15 (refined model)",
    (withIdentity?.score ?? 0) === (afterConfig?.score ?? 0) + PROFESSIONAL_TRUST_MAX.identity
      && PROFESSIONAL_TRUST_MAX.identity === 15,
    { before: afterConfig?.score, after: withIdentity?.score });

  const pf1 = randomUUID();
  await db.insert(specialistPortfolio).values({ id: pf1, specialistId: a.profileId, title: "نمونه‌کار تست ۱", reviewStatus: "pending" });
  const afterPending = await recomputeProfessionalTrust(a.profileId);
  check("pending portfolio earns no points", (afterPending?.score ?? 0) === (withIdentity?.score ?? 0), { before: withIdentity?.score, after: afterPending?.score });

  // Test 1 (route-level): admin approves the portfolio item via the real API.
  const approveRes = await portfolioReviewPost(
    new NextRequest("http://localhost:3000/api/admin/x/portfolio/y/review", {
      method: "POST", headers: staffCookie, body: JSON.stringify({ action: "approve" }),
    }),
    { params: Promise.resolve({ id: a.profileId, itemId: pf1 }) },
  );
  check("admin portfolio approve route succeeds", approveRes?.status === 200, approveRes?.status);
  const [pfRow] = await db.select().from(specialistPortfolio).where(eq(specialistPortfolio.id, pf1));
  check("portfolio row stamped approved with reviewer", pfRow?.reviewStatus === "approved" && pfRow?.reviewedBy === staffId, pfRow);
  const afterApproval = await recomputeProfessionalTrust(a.profileId);
  check("admin-approved portfolio earns 5 points", (afterApproval?.score ?? 0) === (afterPending?.score ?? 0) + 5, { before: afterPending?.score, after: afterApproval?.score });

  await db.update(specialistProfiles).set({ bio: "معرفی حرفه‌ای تست مأموریت نه" }).where(eq(specialistProfiles.id, a.profileId));
  const afterBio = await recomputeProfessionalTrust(a.profileId);
  check("introduction points after bio set", (afterBio?.score ?? 0) >= (afterApproval?.score ?? 0) + 5, { before: afterApproval?.score, after: afterBio?.score });

  const [priv] = await db.select().from(specialistPrivateProfiles).where(eq(specialistPrivateProfiles.specialistId, a.profileId));
  check("persisted professional trust score matches recompute", priv?.professionalTrustScore === afterBio?.score, { persisted: priv?.professionalTrustScore, computed: afterBio?.score });

  const evA = await loadProfessionalTrustEvidence(db as any, a.profileId) as any;
  check("evidence loader reports identity verified", evA.identityVerified === true, evA);
  check("evidence loader counts approved portfolio", evA.approvedPortfolioCount >= 1, evA.approvedPortfolioCount);

  // ── S2/S3: declared vs documented experience ────────────────────────────
  const b = await makeSpecialist("b", {
    experienceYears: 8,
    workHistory: [{ role: "تعمیرکار", company: "تست", years: 8 }],
  });
  const bDeclared = await recomputeProfessionalTrust(b.profileId);
  const bExp = bDeclared?.breakdown.components.experience;
  check("test2: self-declared-only experience earns declared share only (≤5)",
    bExp?.points === EXPERIENCE_DECLARED_MAX && bExp?.declaredPoints === EXPERIENCE_DECLARED_MAX && bExp?.documentedPoints === 0, bExp);
  check("test2: self-declared experience is labelled declared, NOT documented",
    !!bDeclared?.tags.includes("declared_experience") && !bDeclared?.tags.includes("documented_experience"), bDeclared?.tags);
  check("test2: declared detail text does not claim documented experience",
    !!bExp?.detailFa.includes("اعلام‌شده") && !bExp?.detailFa.includes("مدرک تجربه تاییدشده ثبت"), bExp?.detailFa);

  const future = new Date(Date.now() + 365 * 86400000);
  await db.insert(verificationDocuments).values({
    specialistId: b.profileId, documentType: "experience", fileUrl: "/api/files/exp-doc-b",
    status: "approved", reviewedBy: staffId, reviewedAt: new Date(), expiresAt: future,
  } as any);
  const bDocumented = await recomputeProfessionalTrust(b.profileId);
  const bExp2 = bDocumented?.breakdown.components.experience;
  check("test3: valid experience document adds documented share (10)",
    bExp2?.documentedPoints === EXPERIENCE_DOCUMENTED_POINTS && bExp2?.points === Math.min(15, EXPERIENCE_DECLARED_MAX + EXPERIENCE_DOCUMENTED_POINTS), bExp2);
  check("test3: documented tag issued only with the valid document",
    !!bDocumented?.tags.includes("documented_experience") && !bDocumented?.tags.includes("declared_experience"), bDocumented?.tags);

  // Expired approved document must NOT count as documented evidence.
  const c = await makeSpecialist("c", {
    experienceYears: 8,
    workHistory: [{ role: "تعمیرکار", company: "تست", years: 8 }],
  });
  await db.insert(verificationDocuments).values({
    specialistId: c.profileId, documentType: "experience", fileUrl: "/api/files/exp-doc-c",
    status: "approved", reviewedBy: staffId, reviewedAt: new Date(),
    expiresAt: new Date(Date.now() - 86400000),
  } as any);
  const cRes = await recomputeProfessionalTrust(c.profileId);
  const cExp = cRes?.breakdown.components.experience;
  check("test3: EXPIRED experience document earns no documented points/tag",
    cExp?.documentedPoints === 0 && !!cRes?.tags.includes("declared_experience") && !cRes?.tags.includes("documented_experience"),
    { exp: cExp, tags: cRes?.tags });

  // ── S4: personnel photo approval (route-level) — points yes, public no ──
  const d = await makeSpecialist("d");
  await configureActivity(d.profileId, serviceId); // service-ready prerequisite (0126/0128), still NO identity
  const personalFileId = randomUUID();
  await db.insert(storedFiles).values({
    id: personalFileId, ownerUserId: d.userId, bucket: "documents", folder: "personnel-photo",
    objectKey: `${tag}/personnel-photo/${personalFileId}.png`, contentType: "image/png",
    byteSize: 2048, visibility: "private",
  });
  const personalPhotoId = randomUUID();
  await runWithRlsUserIdentity({ kind: "user", subject: d.userId }, async () => {
    await db.insert(specialistPersonnelPhotos).values({
      id: personalPhotoId, specialistId: d.profileId, fileId: personalFileId,
      photoKind: "personal", status: "pending",
    });
  });
  const dBefore = await recomputeProfessionalTrust(d.profileId);
  check("test4: pending personnel photo earns 0 before review",
    dBefore?.breakdown.components.personalPhoto.points === 0, dBefore?.breakdown.components.personalPhoto);
  const photoApproveRes = await personnelPhotoReviewPost(
    new NextRequest("http://localhost:3000/api/admin/x/personnel-photo/y/review", {
      method: "POST", headers: staffCookie, body: JSON.stringify({ action: "approve" }),
    }),
    { params: Promise.resolve({ id: d.profileId, photoId: personalPhotoId }) },
  );
  check("test4: admin personnel-photo approve route succeeds", photoApproveRes?.status === 200, photoApproveRes?.status);
  const [pfFile] = await db.select().from(storedFiles).where(eq(storedFiles.id, personalFileId));
  const [dUser] = await db.select().from(users).where(eq(users.id, d.userId));
  check("test4: approved personnel photo file stays PRIVATE (never public)", pfFile?.visibility === "private", pfFile);
  check("test4: personnel approval does not set users.avatarUrl", !dUser?.avatarUrl, dUser?.avatarUrl);
  const dAfter = await recomputeProfessionalTrust(d.profileId);
  check("test4: approved personnel photo earns 5 points + tag",
    dAfter?.breakdown.components.personalPhoto.points === 5
      && (dAfter?.score ?? 0) === (dBefore?.score ?? 0) + 5
      && !!dAfter?.tags.includes("personal_photo_reviewed"),
    { comp: dAfter?.breakdown.components.personalPhoto, before: dBefore?.score, after: dAfter?.score, tags: dAfter?.tags });

  // Profile photos publish immediately (migration 0147): the owner inserts
  // an APPROVED row against a PUBLIC avatars file — no admin review, no
  // pending state — and the trust engine credits it right away. (The
  // submission route's users.avatarUrl promotion is covered end-to-end by
  // avatar-upload-disposable; here we pin the DB-side contract + trust.)
  const profileFileId = randomUUID();
  await db.insert(storedFiles).values({
    id: profileFileId, ownerUserId: d.userId, bucket: "avatars", folder: "avatar",
    objectKey: `${tag}/avatar/${profileFileId}.png`, contentType: "image/png",
    byteSize: 2048, visibility: "public",
  });
  const profilePhotoId = randomUUID();
  await runWithRlsUserIdentity({ kind: "user", subject: d.userId }, async () => {
    await db.insert(specialistPersonnelPhotos).values({
      id: profilePhotoId, specialistId: d.profileId, fileId: profileFileId,
      photoKind: "profile", status: "approved", reviewedAt: new Date(),
    });
  });
  const [prFile] = await db.select().from(storedFiles).where(eq(storedFiles.id, profileFileId));
  const dProfile = await recomputeProfessionalTrust(d.profileId);
  check("profile photo publishes immediately (public file, approved row) and earns trust points",
    prFile?.visibility === "public"
      && dProfile?.breakdown.components.profilePhoto.points === PROFESSIONAL_TRUST_MAX.profilePhoto
      && !!dProfile?.tags.includes("profile_photo_approved"),
    { vis: prFile?.visibility, comp: dProfile?.breakdown.components.profilePhoto, tags: dProfile?.tags });

  // ── S5: bounds sweep over the pure engine ───────────────────────────────
  const maxSum = Object.values(PROFESSIONAL_TRUST_MAX).reduce((x, y) => x + y, 0);
  check("test5: component maxima sum to exactly 100 with identity=15, personalPhoto=5",
    maxSum === 100 && PROFESSIONAL_TRUST_MAX.personalPhoto === 5, PROFESSIONAL_TRUST_MAX);
  const baseEv: ProfessionalTrustEvidence = {
    specialistId: "x", userId: "y", identityVerified: false, identityLastCheckedAt: null,
    identityStatus: "none", shahkarStatus: "none", personInfoStatus: "none",
    profilePhotoApproved: false, personalPhotoApproved: false, introductionCompleted: false,
    approvedPortfolioCount: 0, valuableApprovedDocTypes: [], hasValidCertificate: false,
    hasValidLicense: false, experienceYears: 0, workHistoryCount: 0,
    hasExperienceDocument: false, activitySettingsCompleted: false,
    deliveryModes: [], hasCoveredArea: false,
  };
  const fullEv: ProfessionalTrustEvidence = {
    ...baseEv, identityVerified: true, profilePhotoApproved: true, personalPhotoApproved: true,
    introductionCompleted: true, approvedPortfolioCount: 9,
    valuableApprovedDocTypes: ["license", "certificate", "education", "experience", "professional_experience", "business"],
    hasValidCertificate: true, hasValidLicense: true, experienceYears: 12, workHistoryCount: 3,
    hasExperienceDocument: true, activitySettingsCompleted: true,
    deliveryModes: ["online", "in_person"], hasCoveredArea: true,
  };
  check("test5: full evidence scores exactly 100", computeProfessionalTrust(fullEv).breakdown.score === 100,
    computeProfessionalTrust(fullEv).breakdown);
  check("test5: empty evidence scores 0", computeProfessionalTrust(baseEv).breakdown.score === 0);

  let sweepOk = true;
  let sweepInfo: unknown = null;
  outer:
  for (const identityVerified of [false, true])
  for (const profilePhotoApproved of [false, true])
  for (const personalPhotoApproved of [false, true])
  for (const hasExperienceDocument of [false, true])
  for (const activitySettingsCompleted of [false, true])
  for (const approvedPortfolioCount of [0, 1, 5, 9])
  for (const experienceYears of [0, 1, 4, 9])
  for (const workHistoryCount of [0, 2])
  for (const valuableApprovedDocTypes of [[], ["license"], ["license", "certificate", "education", "experience", "business"]] as string[][]) {
    const ev: ProfessionalTrustEvidence = {
      ...baseEv, identityVerified, profilePhotoApproved, personalPhotoApproved,
      hasExperienceDocument, activitySettingsCompleted, approvedPortfolioCount,
      experienceYears, workHistoryCount, valuableApprovedDocTypes,
      introductionCompleted: experienceYears > 0,
      hasValidCertificate: valuableApprovedDocTypes.includes("certificate"),
      hasValidLicense: valuableApprovedDocTypes.includes("license"),
      deliveryModes: activitySettingsCompleted ? ["online"] : [],
      hasCoveredArea: workHistoryCount > 0,
    };
    const { breakdown, tags } = computeProfessionalTrust(ev);
    const comps = Object.values(breakdown.components);
    const sum = comps.reduce((x, c) => x + c.points, 0);
    const bad =
      breakdown.score < 0 || breakdown.score > 100 || breakdown.score !== sum ||
      comps.some((c) => c.points > c.max || c.points < 0) ||
      (tags.includes("documented_experience") && !hasExperienceDocument) ||
      (hasExperienceDocument && !tags.includes("documented_experience")) ||
      (!hasExperienceDocument && experienceYears === 0 && workHistoryCount === 0 && tags.includes("declared_experience"));
    if (bad) { sweepOk = false; sweepInfo = { ev, breakdown, tags }; break outer; }
  }
  check("test5: every evidence combination stays within 0..100, sums correctly, tags stay honest", sweepOk, sweepInfo);

  // ── S6/S7/S10: notification cycles on specialist E ──────────────────────
  const e = await makeSpecialist("e");
  await configureActivity(e.profileId, serviceId);
  await recomputeProfessionalTrustForOwner(e.profileId);
  let eNotes = await trustNotes(e.userId);
  const eSuggestionKey = "trust:suggestion:portfolio";
  const eNotif = eNotes.find((n) => keyOf(n) === eSuggestionKey);
  check("test9/6: activation-path recompute creates suggestion notifications (no trust-page visit)",
    !!eNotif && eNotes.filter((n) => metaOf(n).kind === "trust_suggestion").length >= 4,
    eNotes.map((n) => keyOf(n)));

  // Test 6: user reads it → repeated recomputes must NOT recreate it.
  await markNotificationRead(e.userId, eNotif!.id);
  for (let i = 0; i < 3; i++) await recomputeProfessionalTrustForOwner(e.profileId);
  eNotes = await trustNotes(e.userId);
  const eAfterRead = eNotes.filter((n) => keyOf(n) === eSuggestionKey);
  check("test6: reading a suggestion notification never recreates it",
    eAfterRead.length === 1 && eAfterRead[0].isRead === true,
    eAfterRead.map((n) => ({ id: n.id, read: n.isRead })));

  // Test 10: repeated recomputes/syncs add nothing at all.
  const countBefore = (await trustNotes(e.userId)).length;
  for (let i = 0; i < 5; i++) await recomputeProfessionalTrustForOwner(e.profileId);
  const evE = await loadProfessionalTrustEvidence(db as any, e.profileId) as any;
  const { suggestions } = computeProfessionalTrust(evE);
  for (let i = 0; i < 3; i++) await syncTrustNotifications(e.userId, suggestions as any);
  const countAfter = (await trustNotes(e.userId)).length;
  check("test10: repeated dashboard/trust recomputes create zero duplicate notifications",
    countAfter === countBefore, { countBefore, countAfter });

  // Test 7: real completion closes the cycle; regression opens a NEW cycle.
  await setIdentityVerified(e.profileId);
  await recomputeProfessionalTrustForOwner(e.profileId);
  eNotes = await trustNotes(e.userId);
  const idNotes = eNotes.filter((n) => keyOf(n) === "trust:suggestion:identity");
  check("test7: completing identity resolves (closes) its suggestion cycle",
    idNotes.length === 1 && idNotes[0].isRead === true && metaOf(idNotes[0]).cycleClosed === true,
    idNotes.map((n) => ({ read: n.isRead, meta: metaOf(n) })));
  await db.delete(specialistOnboardingIdentity).where(eq(specialistOnboardingIdentity.specialistId, e.profileId));
  await recomputeProfessionalTrustForOwner(e.profileId);
  eNotes = await trustNotes(e.userId);
  const idNotes2 = eNotes.filter((n) => keyOf(n) === "trust:suggestion:identity");
  const newest = [...idNotes2].sort((x, y) => Number(metaOf(y).cycle ?? 0) - Number(metaOf(x).cycle ?? 0))[0];
  check("test7: regression after completion starts a fresh cycle notification",
    idNotes2.length === 2 && metaOf(newest).cycle === 2 && metaOf(newest).cycleClosed !== true && newest.isRead === false,
    idNotes2.map((n) => ({ read: n.isRead, meta: metaOf(n) })));

  // ── S8: reject + resubmit notification correctness (route-level) ────────
  const f = await makeSpecialist("f");
  const fp1 = randomUUID();
  const fp2 = randomUUID();
  await db.insert(specialistPortfolio).values({ id: fp1, specialistId: f.profileId, title: "نمونه‌کار ردشونده", reviewStatus: "pending" });
  const reject1 = await portfolioReviewPost(
    new NextRequest("http://localhost:3000/api/admin/x/portfolio/y/review", {
      method: "POST", headers: staffCookie,
      body: JSON.stringify({ action: "reject", note: "تصویر نامرتبط با تخصص اعلام‌شده است" }),
    }),
    { params: Promise.resolve({ id: f.profileId, itemId: fp1 }) },
  );
  check("test8: admin rejects pending portfolio via route", reject1?.status === 200, reject1?.status);
  let fNotes = await trustNotes(f.userId);
  const rej1 = fNotes.filter((n) => keyOf(n) === `trust:rejected:portfolio:${fp1}`);
  check("test8: rejection notification written exactly once", rej1.length === 1, rej1.map((n) => keyOf(n)));

  const rejectAgain = await portfolioReviewPost(
    new NextRequest("http://localhost:3000/api/admin/x/portfolio/y/review", {
      method: "POST", headers: staffCookie,
      body: JSON.stringify({ action: "reject", note: "تصویر نامرتبط با تخصص اعلام‌شده است" }),
    }),
    { params: Promise.resolve({ id: f.profileId, itemId: fp1 }) },
  );
  check("test8: re-review of decided item is refused (no second cycle)", rejectAgain?.status === 404, rejectAgain?.status);

  // User reads the rejection, then resubmits (new entity) and it is rejected too.
  if (rej1[0]) await markNotificationRead(f.userId, rej1[0].id);
  await db.insert(specialistPortfolio).values({ id: fp2, specialistId: f.profileId, title: "نمونه‌کار ارسالی مجدد", reviewStatus: "pending" });
  const reject2 = await portfolioReviewPost(
    new NextRequest("http://localhost:3000/api/admin/x/portfolio/y/review", {
      method: "POST", headers: staffCookie,
      body: JSON.stringify({ action: "reject", note: "کیفیت تصویر برای انتشار کافی نیست" }),
    }),
    { params: Promise.resolve({ id: f.profileId, itemId: fp2 }) },
  );
  fNotes = await trustNotes(f.userId);
  const rej1After = fNotes.filter((n) => keyOf(n) === `trust:rejected:portfolio:${fp1}`);
  const rej2 = fNotes.filter((n) => keyOf(n) === `trust:rejected:portfolio:${fp2}`);
  check("test8: resubmission rejection notifies independently; first stays single + read",
    reject2?.status === 200 && rej2.length === 1 && rej1After.length === 1 && rej1After[0].isRead === true,
    { rej1: rej1After.length, rej2: rej2.length });

  // Helper-level idempotency: same reject event again → still one each.
  await notifyTrustRejection({
    userId: f.userId, kind: "portfolio", entityId: fp2,
    titleFa: "نمونه‌کار بررسی شد", bodyFa: "دلیل تکراری", link: "/specialist/trust#portfolio",
  });
  fNotes = await trustNotes(f.userId);
  check("test8: duplicate rejection event stays deduped",
    fNotes.filter((n) => keyOf(n) === `trust:rejected:portfolio:${fp2}`).length === 1);

  // Technical failure and data mismatch are SEPARATE notices (distinct keys/kinds).
  const g = await makeSpecialist("g");
  await notifyTrustTechnicalFailure({ userId: g.userId, inquiry: "shahkar" });
  await notifyTrustIdentityMismatch({ userId: g.userId, inquiry: "shahkar" });
  await notifyTrustTechnicalFailure({ userId: g.userId, inquiry: "shahkar" });
  await notifyTrustIdentityMismatch({ userId: g.userId, inquiry: "shahkar" });
  const gNotes = await trustNotes(g.userId);
  const techNotes = gNotes.filter((n) => metaOf(n).kind === "trust_retry");
  const mismatchNotes = gNotes.filter((n) => metaOf(n).kind === "trust_mismatch");
  check("technical retry and identity mismatch notices are distinct and each deduped once/day",
    techNotes.length === 1 && mismatchNotes.length === 1 && keyOf(techNotes[0]) !== keyOf(mismatchNotes[0]),
    gNotes.map((n) => ({ key: keyOf(n), kind: metaOf(n).kind })));

  cleanup.push(async () => { await db.delete(users).where(eq(users.id, staffId)).catch(() => {}); });
  console.log(`\nMission 9 trust acceptance: ${pass} passed, ${fail} failed`);
  for (const fn of cleanup) await fn().catch(() => {});
  process.exit(fail ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  for (const fn of cleanup) await fn().catch(() => {});
  process.exit(1);
});
