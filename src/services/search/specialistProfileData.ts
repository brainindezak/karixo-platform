// ─── KARIXO PUBLIC SPECIALIST PROFILE — SERVER DATA FETCHER ────────────────
// Single source of truth for everything the /specialists/[id] page renders.
// Used by:
//   • the server-component page (so crawlers see the actual HTML);
//   • the opengraph-image route;
//   • the layout's JSON-LD and metadata generation.
//
// Returns NULL when the specialist does not exist or the DB is unavailable —
// callers map null → 404 / noindex. Returns the full PUBLIC view (identity,
// skills, performance, derived trust, public portfolio, public reviews,
// public qualification badges, and the canonical bookable services) — never
// contact details, private documents or financial state.

import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  cities as citiesTable,
  provinces as provincesTable,
  reviews,
  serviceBookingConfigs,
  services,
  specialistPortfolio,
  specialistProfiles,
  specialistServiceQualifications,
  specialistServices,
  users,
  verificationDocuments,
} from "@/db/schema";
import { publicCapabilitySummary } from "@/core/specialist/deliveryCapabilities";
import { isIdentityApproved, buildPublicQualificationSummary } from "@/core/trust/qualification";
import { getServiceRiskProfile } from "@/db/service-risk";
import { computeTrustScore } from "@/core/trust/marketplaceTrust";
import { getRealReviewStats, PUBLIC_SPECIALIST_CONDITIONS } from "@/services/search/specialistSearch";
import { isDevelopmentOnlySpecialistId } from "@/core/dev/testData";

export type PublicSpecialistProfile = {
  id: string;
  fullName: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  rating: number | null;
  totalReviews: number;
  completedJobs: number;
  experienceYears: number | null;
  responseTimeMinutes: number | null;
  skills: string[];
  isAvailable: boolean;
  isVerified: boolean;
  identityVerified: boolean;
  verificationStatus: string | null;
  trustScore: number;
  cityName: string | null;
  provinceName: string | null;
  startingPrice: number | null;
  hourlyRate: number | null;
  workHours: { days: string[]; start: string; end: string } | null;
  certificationsCount: number;
  portfolio: { id: string; title: string; description: string | null; imageUrl: string | null; projectDate: string | null }[];
  reviews: { id: string; rating: number; comment: string | null; reviewerName: string | null; createdAt: string }[];
  qualifications: { serviceSlug: string; serviceName: string; riskLabelFa: string; qualified: boolean; badges: string[]; needsReview: boolean }[];
  bookableServices: { id: string; slug: string; name: string }[];
};

export async function getPublicSpecialistProfile(
  id: string
): Promise<PublicSpecialistProfile | null> {
  if (isDevelopmentOnlySpecialistId(id)) return null;

  try {
    const [row] = await db
      .select({
        id: specialistProfiles.id,
        firstName: users.firstName,
        lastName: users.lastName,
        avatarUrl: users.avatarUrl,
        bio: specialistProfiles.bio,
        completedJobs: specialistProfiles.completedJobs,
        experienceYears: specialistProfiles.experienceYears,
        responseTimeMinutes: specialistProfiles.responseTimeMinutes,
        skills: specialistProfiles.skills,
        isAvailable: specialistProfiles.isAvailable,
        verificationStatus: specialistProfiles.verificationStatus,
        minProjectPrice: specialistProfiles.minProjectPrice,
        hourlyRate: specialistProfiles.hourlyRate,
        workHours: specialistProfiles.workHours,
        trustScore: specialistProfiles.trustScore,
        cityName: citiesTable.name,
        provinceName: provincesTable.name,
      })
      .from(specialistProfiles)
      .innerJoin(users, eq(specialistProfiles.userId, users.id))
      .leftJoin(provincesTable, eq(specialistProfiles.provinceId, provincesTable.id))
      .leftJoin(citiesTable, eq(specialistProfiles.cityId, citiesTable.id))
      .where(and(eq(specialistProfiles.id, id), ...PUBLIC_SPECIALIST_CONDITIONS))
      .limit(1);

    if (!row) return null;

    // Recent reviews (public, 10 newest).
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
    const realReviewStats = await getRealReviewStats(id);

    // Public portfolio (20 most recent).
    const portfolioRows = await db
      .select()
      .from(specialistPortfolio)
      .where(eq(specialistPortfolio.specialistId, id))
      .orderBy(desc(specialistPortfolio.createdAt))
      .limit(20);

    // Approved certification count (public trust signal only).
    const [certCount] = await db
      .select({ value: sql<number>`count(*)` })
      .from(verificationDocuments)
      .where(
        sql`${verificationDocuments.specialistId} = ${id} and ${verificationDocuments.status} = 'approved' and ${verificationDocuments.documentType} in ('certificate', 'license')`
      );

    // Public delivery summary (only publicly-relevant flags).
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

    // Per-service qualification badges (public-safe, server-derived).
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
    const bookableServices = qualificationEntries
      .filter((e) => e.summary.qualified)
      .map((e) => ({
        id: e.serviceId,
        slug: e.summary.serviceSlug,
        name: e.summary.serviceName,
      }));

    const rating = realReviewStats.count > 0 ? realReviewStats.average : null;
    const totalReviews = realReviewStats.count;
    const trustScore =
      row.trustScore ?? computeTrustScore(rating, row.completedJobs, totalReviews);

    const fullName = `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || "متخصص";

    return {
      id: row.id,
      fullName,
      firstName: row.firstName,
      lastName: row.lastName,
      avatarUrl: row.avatarUrl,
      bio: row.bio,
      rating,
      totalReviews,
      completedJobs: row.completedJobs,
      experienceYears: row.experienceYears,
      responseTimeMinutes: row.responseTimeMinutes,
      skills: row.skills,
      isAvailable: row.isAvailable,
      isVerified: identityVerified,
      identityVerified,
      verificationStatus: row.verificationStatus,
      trustScore,
      cityName: row.cityName,
      provinceName: row.provinceName,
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
      qualifications,
      bookableServices,
    };
  } catch (err) {
    console.error(`[specialistProfileData] getPublicSpecialistProfile(${id}) failed:`, err);
    return null;
  }
}
