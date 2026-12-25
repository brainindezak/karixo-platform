process.env.DATABASE_RLS_CONTEXT_ENABLED = "true";
// Mission 9 acceptance: professional trust center end-to-end behaviour.
// Covers score computation against real rows, portfolio review gating of
// points, notification dedupe keys, and identity-free photo staging.
import { randomUUID } from "node:crypto";
import { db } from "@/db";
import {
  users, specialistProfiles, specialistPrivateProfiles, specialistServices,
  serviceBookingConfigs, specialistOnboardingIdentity, specialistPortfolio,
  specialistPersonnelPhotos, verificationDocuments, notifications,
} from "@/db/schema";
import { eq, isNull } from "drizzle-orm";
import {
  computeProfessionalTrust, loadProfessionalTrustEvidence,
  recomputeProfessionalTrust, notifyTrustRejection,
} from "@/core/trust/professionalTrust";

let pass = 0, fail = 0;
const check = (name: string, cond: boolean, extra?: unknown) => {
  if (cond) { pass++; console.log(`✅ ${name}`); }
  else { fail++; console.log(`❌ ${name}`, extra ?? ""); }
};
const tag = `m9acc_${randomUUID().slice(0, 8)}`;
const phone = () => `0919${String(Math.floor(1000000 + Math.random() * 9000000))}`.slice(0, 11);
const cleanup: Array<() => Promise<void>> = [];

async function main() {
  const userId = `${tag}_usr`;
  const profileId = `${tag}_spc`;
  cleanup.push(async () => {
    await db.delete(specialistPersonnelPhotos).where(eq(specialistPersonnelPhotos.specialistId, profileId)).catch(() => {});
    await db.delete(specialistPortfolio).where(eq(specialistPortfolio.specialistId, profileId)).catch(() => {});
    await db.delete(verificationDocuments).where(eq(verificationDocuments.specialistId, profileId)).catch(() => {});
    await db.delete(specialistOnboardingIdentity).where(eq(specialistOnboardingIdentity.specialistId, profileId)).catch(() => {});
    await db.delete(serviceBookingConfigs).where(eq(serviceBookingConfigs.specialistId, profileId)).catch(() => {});
    await db.delete(specialistServices).where(eq(specialistServices.specialistId, profileId)).catch(() => {});
    await db.delete(specialistPrivateProfiles).where(eq(specialistPrivateProfiles.specialistId, profileId)).catch(() => {});
    await db.delete(specialistProfiles).where(eq(specialistProfiles.id, profileId)).catch(() => {});
    await db.delete(notifications).where(eq(notifications.userId, userId)).catch(() => {});
    await db.delete(users).where(eq(users.id, userId)).catch(() => {});
  });

  await db.insert(users).values({ id: userId, phone: phone(), role: "specialist", isActive: true, firstName: "تست", lastName: "اعتماد" });
  await db.insert(specialistProfiles).values({
    id: profileId, userId, verificationStatus: "approved", isAvailable: true,
    skills: [], experienceYears: 0, completedJobs: 0, trustScore: 0,
  });
  await db.insert(specialistPrivateProfiles).values({ specialistId: profileId }).onConflictDoNothing();

  // 1) Bare specialist: near-zero score, no identity requirement.
  const bare = await recomputeProfessionalTrust(profileId);
  check("bare specialist recomputes without identity", typeof bare?.score === "number");
  const baseScore = bare?.score ?? -1;
  check("bare score is low (no activity config, no evidence)", baseScore <= 5, baseScore);

  // pick any seeded active service
  const [svc] = await db.select({ id: (await import("@/db/schema")).services.id }).from((await import("@/db/schema")).services)
    .where(eq((await import("@/db/schema")).services.isActive, true)).limit(1);
  check("seeded active service exists", !!svc);

  // 2) Activity settings (+10) after claim + config, still no identity.
  await db.insert(specialistServices).values({ specialistId: profileId, serviceId: svc.id, isActive: true }).onConflictDoNothing();
  await db.insert(serviceBookingConfigs).values({ specialistId: profileId, serviceId: svc.id, isActive: true, deliveryModes: ["on_site"] }).onConflictDoNothing();
  const afterConfig = await recomputeProfessionalTrust(profileId);
  check("activity settings points after claim+config", (afterConfig?.score ?? 0) >= baseScore + 10, { baseScore, after: afterConfig?.score });

  // 3) Identity evidence (+20) via live api.ir verified row.
  const now = new Date();
  await db.insert(specialistOnboardingIdentity).values({
    specialistId: profileId, status: "verified", shahkarStatus: "verified",
    personInfoStatus: "verified", providerSource: "apiir-live",
    providerCaseId: randomUUID(), verifiedAt: now,
    expiresAt: new Date(now.getTime() + 365 * 86400000),
  }).onConflictDoNothing();
  const withIdentity = await recomputeProfessionalTrust(profileId);
  check("identity points after live verification", (withIdentity?.score ?? 0) >= (afterConfig?.score ?? 0) + 20, { before: afterConfig?.score, after: withIdentity?.score });

  // 4) Portfolio pending earns nothing; approved earns 5/item.
  const pf1 = randomUUID();
  await db.insert(specialistPortfolio).values({ id: pf1, specialistId: profileId, title: "نمونه‌کار تست ۱", reviewStatus: "pending" });
  const afterPending = await recomputeProfessionalTrust(profileId);
  check("pending portfolio earns no points", (afterPending?.score ?? 0) === (withIdentity?.score ?? 0), { before: withIdentity?.score, after: afterPending?.score });
  await db.update(specialistPortfolio).set({ reviewStatus: "approved" }).where(eq(specialistPortfolio.id, pf1));
  const afterApproval = await recomputeProfessionalTrust(profileId);
  check("approved portfolio earns 5 points", (afterApproval?.score ?? 0) === (afterPending?.score ?? 0) + 5, { before: afterPending?.score, after: afterApproval?.score });

  // 5) Introduction (+5 by non-empty bio) — direct row write then recompute.
  await db.update(specialistProfiles).set({ bio: "معرفی حرفه‌ای تست مأموریت نه" }).where(eq(specialistProfiles.id, profileId));
  const afterBio = await recomputeProfessionalTrust(profileId);
  check("introduction points after bio set", (afterBio?.score ?? 0) >= (afterApproval?.score ?? 0) + 5, { before: afterApproval?.score, after: afterBio?.score });

  // 6) Persisted row matches computed score.
  const [priv] = await db.select().from(specialistPrivateProfiles).where(eq(specialistPrivateProfiles.specialistId, profileId));
  check("persisted professional trust score matches recompute", priv?.professionalTrustScore === afterBio?.score, { persisted: priv?.professionalTrustScore, computed: afterBio?.score });

  // 7) Pure compute on synthetic evidence.
  const pure = computeProfessionalTrust({
    specialistId: profileId, userId, identityVerified: false,
    identityLastCheckedAt: null, identityStatus: "none", shahkarStatus: "none", personInfoStatus: "none",
    profilePhotoApproved: false, personalPhotoApproved: false, introductionCompleted: false,
    approvedPortfolioCount: 99, valuableApprovedDocTypes: [], hasValidCertificate: false,
    hasValidLicense: false, experienceYears: 0, workHistoryCount: 0, hasExperienceDocument: false,
    activitySettingsCompleted: false, deliveryModes: [], hasCoveredArea: false,
  });
  check("pure compute caps portfolio at 25 without identity",
    pure.breakdown.components.portfolio.points === 25 && pure.breakdown.components.identity.points === 0, pure.breakdown.components);
  check("pure compute total is breakdown sum",
    pure.breakdown.score === Object.values(pure.breakdown.components).reduce((a, c) => a + c.points, 0), pure.breakdown);

  // 8) Evidence loader sees the real rows.
  const ev = await loadProfessionalTrustEvidence(db as any, profileId) as any;
  check("evidence loader reports identity verified", ev.identityVerified === true, ev);
  check("evidence loader counts approved portfolio", ev.approvedPortfolioCount >= 1, { got: ev.approvedPortfolioCount });

  // 9) Rejection notification dedupe (trustKey) — second send is a no-op in metadata terms:
  // we assert the helper issues without throwing and writes at most one row per key scope.
  await notifyTrustRejection({
    userId, kind: "portfolio", entityId: pf1,
    titleFa: "نمونه‌کار بررسی شد", bodyFa: "تصویر نامرتبط است. فعالیت شما همچنان آزاد است.",
    link: "/specialist/trust#portfolio",
  });
  const notes = await db.select().from(notifications).where(eq(notifications.userId, userId));
  const trustNotes = notes.filter((n) => JSON.stringify((n as any).metadata ?? {}).includes(`trust:rejected:portfolio:${pf1}`));
  check("rejection notification written once", trustNotes.length === 1, { got: trustNotes.length, all: notes.length });
  await notifyTrustRejection({
    userId, kind: "portfolio", entityId: pf1,
    titleFa: "نمونه‌کار بررسی شد", bodyFa: "تصویر نامرتبط است. فعالیت شما همچنان آزاد است.",
    link: "/specialist/trust#portfolio",
  });
  const notes2 = await db.select().from(notifications).where(eq(notifications.userId, userId));
  const trustNotes2 = notes2.filter((n) => JSON.stringify((n as any).metadata ?? {}).includes(`trust:rejected:portfolio:${pf1}`));
  check("rejection notification deduped on resend", trustNotes2.length === 1, trustNotes2.length);

  console.log(`\nMission 9 trust acceptance: ${pass} passed, ${fail} failed`);
  for (const fn of cleanup) await fn().catch(() => {});
  process.exit(fail ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  for (const fn of cleanup) await fn().catch(() => {});
  process.exit(1);
});
