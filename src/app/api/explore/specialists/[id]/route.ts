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
} from "@/db/schema";
import { publicCapabilitySummary } from "@/core/specialist/deliveryCapabilities";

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
      isVerified: row.verificationStatus === "approved",
      trustScore,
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
