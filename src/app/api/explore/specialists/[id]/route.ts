import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  specialistProfiles,
  users,
  reviews,
  specialistPortfolio,
  verificationDocuments,
  serviceBookingConfigs,
  specialistServices,
  services,
  specialistServiceQualifications,
} from "@/db/schema";
import { publicCapabilitySummary } from "@/core/specialist/deliveryCapabilities";
import { isIdentityApproved, buildPublicQualificationSummary } from "@/core/trust/qualification";
import { getServiceRiskProfile } from "@/db/service-risk";
import { computeTrustScore } from "@/core/trust/marketplaceTrust";
import { isDevelopmentOnlySpecialistId } from "@/core/dev/testData";

// ─── KARIXO PUBLIC SPECIALIST PROFILE ──────────────────────────────────────
// Professional marketplace profile for a specialist. Public data only:
// identity, headline, bio, skills, performance, derived trust score, pricing
// (min project price + hourly rate), portfolio and recent reviews.
// Never exposes contact details.

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const [row] = await db
    .select({
      id: specialistProfiles.id,
      firstName: users.firstName,
      lastName: users.lastName,
      avatarUrl: users.avatarUrl,
      bio: specialistProfiles.bio,
      rating: specialistProfiles.rating,
      totalReviews: specialistProfiles.totalReviews,
      completedJobs: specialistProfiles.completedJobs,
      experienceYears: specialistProfiles.experienceYears,
      responseTimeMinutes: specialistProfiles.responseTimeMinutes,
      skills: specialistProfiles.skills,
      isAvailable: specialistProfiles.isAvailable,
      verificationStatus: specialistProfiles.verificationStatus,
      isActive: users.isActive,
      minProjectPrice: specialistProfiles.minProjectPrice,
      hourlyRate: specialistProfiles.hourlyRate,
      workHours: specialistProfiles.workHours,
      trustScore: specialistProfiles.trustScore,
    })
    .from(specialistProfiles)
    .innerJoin(users, eq(specialistProfiles.userId, users.id))
    .where(eq(specialistProfiles.id, id))
    .limit(1);

  if (
    !row ||
    isDevelopmentOnlySpecialistId(id) ||
    !row.isActive ||
    !isIdentityApproved(row.verificationStatus) ||
    !row.isAvailable
  ) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "متخصص یافت نشد" },
      { status: 404 }
    );
  }

  // Recent reviews (public).
  const reviewRows = await db
    .select({
      id: reviews.id,
      rating: reviews.rating,
      comment: reviews.comment,
      reviewerFirstName: users.firstName,
      reviewerLastName: users.lastName,
      createdAt: reviews.createdAt,
    })
    .from(reviews)
    .leftJoin(users, eq(reviews.reviewerId, users.id))
    .where(and(eq(reviews.specialistId, id), eq(reviews.isReported, false)))
    .orderBy(desc(reviews.createdAt))
    .limit(10);

  // Public portfolio items — select only fields intentionally serialized.
  const portfolioRows = await db
    .select({
      id: specialistPortfolio.id,
      title: specialistPortfolio.title,
      description: specialistPortfolio.description,
      imageUrl: specialistPortfolio.imageUrl,
      projectDate: specialistPortfolio.projectDate,
    })
    .from(specialistPortfolio)
    .where(eq(specialistPortfolio.specialistId, id))
    .orderBy(desc(specialistPortfolio.createdAt))
    .limit(20);

  // Approved certification count (public trust signal).
  const capabilityRows = await db
    .select({
      deliveryModes: serviceBookingConfigs.deliveryModes,
      requiresVisit: serviceBookingConfigs.requiresVisit,
      acceptsUrgent: serviceBookingConfigs.acceptsUrgent,
      isActive: serviceBookingConfigs.isActive,
    })
    .from(serviceBookingConfigs)
    .where(eq(serviceBookingConfigs.specialistId, id));
  const delivery = publicCapabilitySummary(capabilityRows);

  const [certCount] = await db
    .select({ value: sql<number>`count(*)` })
    .from(verificationDocuments)
    .where(
      sql`${verificationDocuments.specialistId} = ${id} and ${verificationDocuments.status} = 'approved' and ${verificationDocuments.documentType} in ('certificate', 'license')`
    );

  const rating = row.rating == null ? null : Number(row.rating);
  // Persisted score wins; the fallback is the ONE shared formula (never an
  // inline copy — it must agree with what the reviews writer persists).
  const trustScore =
    row.trustScore ?? computeTrustScore(rating, row.completedJobs, row.totalReviews);

  // ── Public-safe per-service qualification summaries ─────────────────────
  // Server-derived badges only: never document URLs, document numbers or
  // private files. Shows identity (who you are) separately from qualification
  // (what you may do) for every claimed service.
  const identityVerified = isIdentityApproved(row.verificationStatus);
  const claimRows = await db
    .select({
      serviceId: services.id,
      serviceSlug: services.slug,
      serviceName: services.name,
      status: specialistServiceQualifications.status,
      path: specialistServiceQualifications.path,
      expiresAt: specialistServiceQualifications.expiresAt,
    })
    .from(specialistServices)
    .innerJoin(services, eq(specialistServices.serviceId, services.id))
    .leftJoin(
      specialistServiceQualifications,
      sql`${specialistServiceQualifications.specialistId} = ${specialistServices.specialistId}
        and ${specialistServiceQualifications.serviceId} = ${specialistServices.serviceId}`
    )
    .where(eq(specialistServices.specialistId, id))
    .orderBy(services.name);

  const qualificationEntries = claimRows.flatMap((c) => {
    const risk = getServiceRiskProfile(c.serviceSlug);
    if (!risk) return [];
    const summary = buildPublicQualificationSummary({
      serviceSlug: c.serviceSlug,
      serviceName: c.serviceName,
      risk,
      identityApproved: identityVerified,
      qualification: c.status
        ? {
            status: c.status,
            path: c.path ?? undefined,
            expiresAt: c.expiresAt,
          }
        : null,
    });
    return [{ serviceId: c.serviceId, summary }];
  });

  const qualifications = qualificationEntries.map((e) => e.summary);

  // ── Real bookable services (canonical `svc_*` ids) ──────────────────────
  // The public booking widget used to be fed `skill_0`, `skill_1`, … synthesized
  // from the free-text `skills` array, so `POST /api/bookings` resolved an
  // unknown service and every direct booking from a public profile failed 403
  // with «خدمت موردنظر در سامانه تعریف نشده است». These entries are the
  // specialist's actual claimed services that the shared eligibility engine has
  // already proved they may be booked for — server-derived, never client input.
  const bookableServices = qualificationEntries
    .filter((e) => e.summary.qualified)
    .map((e) => ({
      id: e.serviceId,
      slug: e.summary.serviceSlug,
      name: e.summary.serviceName,
    }));

  return NextResponse.json({
    success: true,
    data: {
      id: row.id,
      name: `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || "متخصص",
      avatarUrl: row.avatarUrl,
      bio: row.bio,
      rating,
      totalReviews: row.totalReviews,
      completedJobs: row.completedJobs,
      experienceYears: row.experienceYears,
      responseTimeMinutes: row.responseTimeMinutes,
      skills: row.skills,
      isAvailable: row.isAvailable,
      isVerified: identityVerified,
      identityVerified,
      trustScore,
      // Per-service qualification badges (public-safe, server-derived).
      qualifications,
      // Canonical services this specialist may actually be booked for.
      bookableServices,
      // Pricing preview (public).
      startingPrice: row.minProjectPrice == null ? null : Number(row.minProjectPrice),
      hourlyRate: row.hourlyRate == null ? null : Number(row.hourlyRate),
      workHours: row.workHours,
      certificationsCount: Number(certCount?.value ?? 0),
      portfolio: portfolioRows.map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        imageUrl: p.imageUrl,
        projectDate: p.projectDate?.toISOString() ?? null,
      })),
      reviews: reviewRows.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        reviewerName:
          `${r.reviewerFirstName ?? ""} ${r.reviewerLastName ?? ""}`.trim() || null,
        createdAt: r.createdAt.toISOString(),
      })),
    },
  });
}
