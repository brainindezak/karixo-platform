import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { enterRlsUserIdentity } from "@/db/rls-identity";
import {
  specialistPrivateProfiles,
  specialistBookingStats,
  verificationEvents,
  reputationEvents,
  verificationDocuments,
  specialistPortfolio,
  specialistPersonnelPhotos,
  specialistOnboardingIdentity,
} from "@/db/schema";
import { requireCallerUser, getSpecialistProfileForUser } from "../../../_lib/slice";
import { calculateTrustScore } from "@/core/trust/trustEngine";
import { generateTrustBadges } from "@/core/booking/trustBadge";
import { resolveProfileCompletion } from "@/core/specialist/profileCompletion-db";
import { deriveIdentityState } from "@/core/trust/identityStatus";
import { latestEffectiveByType } from "@/core/trust/documentValidity";
import { computeVerificationLevel } from "../../../_lib/specialist";
import { accessUrlForFile } from "../../../_lib/files";
import {
  recomputeProfessionalTrustForOwner,
  PROFILE_TAG_LABELS_FA,
} from "@/core/trust/professionalTrust";

// ─── SPECIALIST TRUST CENTER — SERVER-SIDE TRUST ──────────────────────────
// Two DIFFERENT figures live here and must never be confused:
//   • professionalTrust — the Mission-9 evidence score (0–100) from real
//     approved evidence; informational, never gates activity.
//   • trustScore/stats — the marketplace PERFORMANCE score from completed
//     orders/reviews/quality on this platform. A new specialist has no
//     history and is never penalised for its absence.
// All calculations server-side, no client-controlled score.

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json({ error: "FORBIDDEN", message: "مخصوص متخصصین" }, { status: 403 });
  }

  enterRlsUserIdentity({ kind: "user", subject: auth.callerUser.user.id });
  const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
  if (!profile) return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل یافت نشد" }, { status: 404 });

  const [[bookingStats], [privateState], documentRows, portfolioRows, photoRows, identityRows] = await Promise.all([
    db.select().from(specialistBookingStats).where(eq(specialistBookingStats.specialistId, profile.id)).limit(1),
    db.select({ lastVerificationAt: specialistPrivateProfiles.lastVerificationAt }).from(specialistPrivateProfiles)
      .where(eq(specialistPrivateProfiles.specialistId, profile.id)).limit(1),
    db.select({
      id: verificationDocuments.id,
      documentType: verificationDocuments.documentType,
      status: verificationDocuments.status,
      submittedAt: verificationDocuments.submittedAt,
      createdAt: verificationDocuments.createdAt,
      expiresAt: verificationDocuments.expiresAt,
      rejectionReason: verificationDocuments.rejectionReason,
      reviewedAt: verificationDocuments.reviewedAt,
      fileUrl: verificationDocuments.fileUrl,
    }).from(verificationDocuments)
      .where(eq(verificationDocuments.specialistId, profile.id))
      .orderBy(desc(verificationDocuments.submittedAt), desc(verificationDocuments.createdAt)),
    db.select().from(specialistPortfolio)
      .where(eq(specialistPortfolio.specialistId, profile.id))
      .orderBy(desc(specialistPortfolio.createdAt)),
    db.select({
      id: specialistPersonnelPhotos.id,
      fileId: specialistPersonnelPhotos.fileId,
      photoKind: specialistPersonnelPhotos.photoKind,
      status: specialistPersonnelPhotos.status,
      rejectionReason: specialistPersonnelPhotos.rejectionReason,
      submittedAt: specialistPersonnelPhotos.submittedAt,
      reviewedAt: specialistPersonnelPhotos.reviewedAt,
    }).from(specialistPersonnelPhotos)
      .where(eq(specialistPersonnelPhotos.specialistId, profile.id))
      .orderBy(desc(specialistPersonnelPhotos.submittedAt), desc(specialistPersonnelPhotos.id)),
    db.select().from(specialistOnboardingIdentity)
      .where(eq(specialistOnboardingIdentity.specialistId, profile.id)).limit(1),
  ]);

  // Match /me/qualifications and capability gates: newest effective evidence
  // is authoritative, and an expired approval is not presented as current.
  const effectiveDocuments = latestEffectiveByType(documentRows);
  const verificationLevel = computeVerificationLevel({
    verificationStatus: profile.verificationStatus,
    nationalCardApproved: effectiveDocuments.national_card === "approved",
    selfieApproved: effectiveDocuments.selfie === "approved",
    licenseOrCertificateApproved:
      effectiveDocuments.license === "approved" || effectiveDocuments.certificate === "approved",
  });
  const trustVerificationLevel = verificationLevel.level === "professional"
    ? "PROFESSIONALLY_VERIFIED"
    : verificationLevel.level.toUpperCase() as "BASIC" | "VERIFIED";

  // Profile completion — the SAME 8-item score the profile endpoint returns.
  const profileCompletionScore =
    (await resolveProfileCompletion(db, profile.id))?.score ?? 0;

  const accountAgeDays = Math.floor((Date.now() - new Date(profile.createdAt).getTime()) / (1000*60*60*24));

  // ── Performance (marketplace history) — separate from professional trust ──
  const totalJobs = (profile.completedJobs || 0) + (profile.cancelledJobs || 0);
  const completionRate = totalJobs > 0 ? Math.round((profile.completedJobs / totalJobs) * 100) : 100;
  const cancellationRate = totalJobs > 0 ? Math.round(((profile.cancelledJobs || 0) / totalJobs) * 100) : 0;

  const trustCalc = calculateTrustScore({
    verificationLevel: trustVerificationLevel,
    verificationStatus: profile.verificationStatus,
    profileCompletionScore,
    accountAgeDays,
    completedJobs: profile.completedJobs || 0,
    completedBookings: bookingStats?.completedBookings || 0,
    totalJobs,
    completionRate,
    cancellationRate,
    noShowRate: bookingStats ? Math.round(((bookingStats.noShowCount || 0) / Math.max(1, bookingStats.totalBookings)) * 100) : 0,
    delayedStartRate: bookingStats ? Math.round(((bookingStats as any).delayedStartCount || 0) / Math.max(1, bookingStats.totalBookings) * 100) : 0,
    avgResponseMinutes: profile.responseTimeMinutes || 60,
    avgRating: Number(profile.rating || 0),
    totalReviews: profile.totalReviews || 0,
    customerSatisfaction: Number(profile.rating || 0) * 20,
    bookingReliabilityScore: bookingStats?.bookingReliabilityScore || 70,
    disputeCount: (bookingStats as any)?.disputeCount || 0,
    disputeFaultRate: 0,
    paymentReliability: 90,
    recentCancellations: 0,
    recentNoShows: bookingStats?.noShowCount || 0,
  });

  const badges = generateTrustBadges({
    verificationStatus: profile.verificationStatus,
    completedJobs: profile.completedJobs || 0,
    totalReviews: profile.totalReviews || 0,
    rating: Number(profile.rating || 0),
    responseTimeMinutes: profile.responseTimeMinutes,
    trustScore: trustCalc.score,
    cancelledJobs: profile.cancelledJobs || 0,
    bookingReliabilityScore: bookingStats?.bookingReliabilityScore || 0,
    noShowCount: bookingStats?.noShowCount || 0,
  });

  const recentEvents = await db.select().from(reputationEvents)
    .where(eq(reputationEvents.specialistId, profile.id))
    .orderBy(desc(reputationEvents.createdAt))
    .limit(20);

  const verifEvents = await db.select().from(verificationEvents)
    .where(eq(verificationEvents.specialistId, profile.id))
    .orderBy(desc(verificationEvents.createdAt))
    .limit(10);

  // ── Professional trust (Mission 9) — lazy recompute so expiry/revocation
  //    is reflected on read; notification sync keeps suggestions current. ──
  // Scoring is enrichment over the owner's own evidence; a failure there
  // must degrade to the persisted snapshot, never 500 the identity page.
  let recomputed: Awaited<ReturnType<typeof recomputeProfessionalTrustForOwner>> = null;
  try {
    recomputed = await recomputeProfessionalTrustForOwner(profile.id);
  } catch { recomputed = null; }
  const [persisted] = recomputed ? [null] : await db.select({
    professionalTrustScore: specialistPrivateProfiles.professionalTrustScore,
    professionalTrustBreakdown: specialistPrivateProfiles.professionalTrustBreakdown,
    professionalTrustUpdatedAt: specialistPrivateProfiles.professionalTrustUpdatedAt,
  }).from(specialistPrivateProfiles).where(eq(specialistPrivateProfiles.specialistId, profile.id)).limit(1);

  const identityRow = identityRows[0];
  const serializePhoto = (r: (typeof photoRows)[number] | undefined) => r ? {
    id: r.id,
    photoKind: r.photoKind,
    status: r.status,
    rejectionReason: r.rejectionReason,
    submittedAt: r.submittedAt?.toISOString() ?? "",
    reviewedAt: r.reviewedAt?.toISOString() ?? null,
    fileUrl: accessUrlForFile(r.fileId),
  } : null;

  return NextResponse.json({
    success: true,
    data: {
      // Legacy performance fields (kept for existing consumers).
      trustScore: trustCalc.score,
      trustLevel: trustCalc.level,
      trustLabelFa: trustCalc.labelFa,
      verificationStatus: profile.verificationStatus,
      identityState: deriveIdentityState(profile.verificationStatus),
      identityDocuments: {
        nationalCard: effectiveDocuments.national_card ?? "not_submitted",
        selfie: effectiveDocuments.selfie ?? "not_submitted",
        license: effectiveDocuments.license ?? "not_submitted",
        certificate: effectiveDocuments.certificate ?? "not_submitted",
      },
      verificationLevel: trustVerificationLevel,
      verificationLevelLabel: verificationLevel.label,
      verificationLevelProgress: verificationLevel.progress,
      verificationRequirements: verificationLevel.requirements,
      profileCompletionScore,
      accountAgeDays,
      lastVerificationAt: privateState?.lastVerificationAt ?? null,
      badges: badges.map(b => ({
        type: b.type,
        labelFa: b.labelFa,
        isEarned: b.isEarned,
        earnedAt: null,
      })),
      stats: {
        completedJobs: profile.completedJobs || 0,
        completedBookings: bookingStats?.completedBookings || 0,
        totalReviews: profile.totalReviews || 0,
        rating: Number(profile.rating || 0),
        cancelledJobs: profile.cancelledJobs || 0,
        noShowCount: bookingStats?.noShowCount || 0,
        avgResponseMinutes: profile.responseTimeMinutes || 0,
        trustScore: trustCalc.score,
        bookingReliabilityScore: bookingStats?.bookingReliabilityScore || 0,
      },
      recentEvents: recentEvents.map(e => ({
        id: e.id,
        eventType: e.eventType,
        titleFa: e.titleFa,
        createdAt: e.createdAt?.toISOString() ?? "",
        isPublic: e.isPublic,
      })),
      verificationEvents: verifEvents.map(e => ({
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        reason: e.reason,
        createdAt: e.createdAt?.toISOString() ?? "",
      })),
      restrictions: {
        isLimited: (bookingStats as any)?.isBookingLimited || false,
        isDisabled: (bookingStats as any)?.isBookingDisabled || false,
        reason: (bookingStats as any)?.limitedReason || null,
      },
      factors: trustCalc.factors,
      explanations: trustCalc.explanationFa,

      // ── Mission 9 professional trust center payload ──
      professionalTrust: recomputed ? {
        score: recomputed.score,
        breakdown: recomputed.breakdown,
        tags: recomputed.tags.map((key) => ({ key, labelFa: PROFILE_TAG_LABELS_FA[key] })),
        updatedAt: recomputed.breakdown.computedAt,
      } : {
        score: persisted?.professionalTrustScore ?? 0,
        breakdown: persisted?.professionalTrustBreakdown ?? null,
        tags: [],
        updatedAt: persisted?.professionalTrustUpdatedAt?.toISOString() ?? null,
      },
      suggestions: recomputed?.suggestions ?? [],
      identityInquiries: {
        status: identityRow?.status ?? "not_started",
        providerSource: identityRow?.providerSource ?? "unavailable",
        shahkar: {
          status: identityRow?.shahkarStatus ?? "not_started",
          lastCheckedAt: identityRow?.lastAttemptAt?.toISOString() ?? null,
        },
        personInfo: {
          status: identityRow?.personInfoStatus ?? "not_started",
          lastCheckedAt: identityRow?.lastAttemptAt?.toISOString() ?? null,
        },
        verified: identityRow?.status === "verified",
        lastSuccessfulCheckAt: identityRow?.verifiedAt?.toISOString() ?? null,
        expiresAt: identityRow?.expiresAt?.toISOString() ?? null,
      },
      photos: {
        personal: serializePhoto(photoRows.find((r) => r.photoKind === "personal")),
        profile: serializePhoto(photoRows.find((r) => r.photoKind === "profile")),
      },
      portfolio: portfolioRows.map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        imageUrl: p.imageUrl,
        reviewStatus: p.reviewStatus,
        rejectionReason: p.rejectionReason,
        reviewedAt: p.reviewedAt?.toISOString() ?? null,
        submittedAt: p.createdAt?.toISOString() ?? "",
      })),
      documents: documentRows.map((d) => ({
        id: d.id,
        documentType: d.documentType,
        status: d.status,
        fileUrl: d.fileUrl,
        expiresAt: d.expiresAt?.toISOString() ?? null,
        rejectionReason: d.rejectionReason,
        reviewedAt: d.reviewedAt?.toISOString() ?? null,
        submittedAt: d.submittedAt?.toISOString() ?? "",
      })),
    }
  });
}
