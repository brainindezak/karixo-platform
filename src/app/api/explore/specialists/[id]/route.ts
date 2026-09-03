import { NextRequest, NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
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
      minProjectPrice: specialistProfiles.minProjectPrice,
      hourlyRate: specialistProfiles.hourlyRate,
      workHours: specialistProfiles.workHours,
      workHistory: specialistProfiles.workHistory,
      trustScore: specialistProfiles.trustScore,
    })
    .from(specialistProfiles)
    .innerJoin(users, eq(specialistProfiles.userId, users.id))
    .where(eq(specialistProfiles.id, id))
    .limit(1);

  if (!row) {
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
    .where(eq(reviews.specialistId, id))
    .orderBy(sql`created_at desc`)
    .limit(10);

  // Public portfolio items.
  const portfolioRows = await db
    .select()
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
  const trustScore =
    row.trustScore ??
    Math.min(
      100,
      Math.round(
        (rating ?? 0) * 15 +
          Math.min(row.completedJobs, 200) / 2 +
          Math.min(row.totalReviews, 100) / 2
      )
    );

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

  const qualifications = claimRows.map((c) => {
    const risk = getServiceRiskProfile(c.serviceSlug);
    if (!risk) return null;
    return buildPublicQualificationSummary({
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
  }).filter((q): q is NonNullable<typeof q> => q !== null);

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
