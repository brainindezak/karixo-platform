import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { specialistProfiles, users, reviews } from "@/db/schema";

// ─── KARIXO PUBLIC SPECIALIST PROFILE ──────────────────────────────────────
// Professional marketplace profile for a specialist. Public data only:
// identity, headline, bio, skills, performance, derived trust score and a
// pricing preview (base price). Never exposes contact details.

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
      basePrice: sql<number | null>`null`, // reserved for pricing preview
      commissionRate: specialistProfiles.commissionRate,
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
      createdAt: reviews.createdAt,
    })
    .from(reviews)
    .where(eq(reviews.specialistId, id))
    .orderBy(sql`created_at desc`)
    .limit(10);

  const rating = row.rating == null ? null : Number(row.rating);
  const trustScore = Math.min(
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
      // Pricing preview (public). basePrice is reserved — the specialist
      // registry has it, the DB column can be wired later.
      startingPrice: null,
      hourlyRate: null,
      reviews: reviewRows.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt.toISOString(),
      })),
    },
  });
}
