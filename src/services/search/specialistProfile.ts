import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  specialistProfiles,
  users,
  reviews,
  specialistPortfolio,
  serviceBookingConfigs,
  specialistServices,
  services,
  specialistServiceQualifications,
  marketplaceSpecialistAccounts,
  provinces,
  cities,
} from "@/db/schema";
import { publicCapabilitySummary } from "@/core/specialist/deliveryCapabilities";
import { isIdentityApproved, buildPublicQualificationSummary } from "@/core/trust/qualification";
import { resolveRiskProfiles, activeServiceCategoryChain } from "@/db/catalog";
import { computeTrustScore } from "@/core/trust/marketplaceTrust";
import { loadProfessionalTrustEvidence, computeProfessionalTrust, PROFILE_TAG_LABELS_FA } from "@/core/trust/professionalTrust";
import { getRealReviewStats, LICENSE_FREE_OR_QUALIFIED_CONDITION, PUBLIC_SPECIALIST_CONDITIONS, meetsSpecialistIndexQuality } from "@/services/search/specialistSearch";

/**
 * Public-safe payload of one specialist profile — exactly the fields the
 * profile API has always serialized. Contact details, document numbers and
 * private files are never selected here.
 */
export interface PublicSpecialistProfileData {
  id: string;
  name: string;
  avatarUrl: string | null;
  profileTags: { key: string; labelFa: string }[];
  professionalTrustScore: number;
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
  trustScore: number;
  qualifications: ReturnType<typeof buildPublicQualificationSummary>[];
  bookableServices: { id: string; slug: string; name: string }[];
  startingPrice: number | null;
  hourlyRate: number | null;
  workHours: { days: string[]; start: string; end: string } | null;
  certificationsCount: number;
  portfolio: {
    id: string;
    title: string;
    description: string | null;
    imageUrl: string | null;
    projectDate: string | null;
  }[];
  reviews: {
    id: string;
    rating: number;
    comment: string | null;
    reviewerName: string | null;
    createdAt: string;
  }[];
}

/**
 * Loads one publicly-eligible specialist profile behind the shared SQL gate
 * (identity-approved + active account + available + qualified + not a dev
 * fixture). Returns null when the profile is not public. `indexable` applies
 * the same quality gate the sitemap uses, so page metadata and sitemap
 * membership are decided by one rule.
 *
 * This is the single loader behind BOTH the authenticated profile API
 * (`/api/explore/specialists/[id]`) and the server-rendered public profile
 * page — SSR HTML and API JSON can never diverge.
 */
export async function loadPublicSpecialistProfile(
  id: string
): Promise<{
  profile: PublicSpecialistProfileData;
  indexable: boolean;
  place: { provinceName: string | null; cityName: string | null };
} | null> {
  const [row] = await db
    .select({
      id: specialistProfiles.id,
      firstName: marketplaceSpecialistAccounts.firstName,
      lastName: marketplaceSpecialistAccounts.lastName,
      avatarUrl: marketplaceSpecialistAccounts.avatarUrl,
      bio: specialistProfiles.bio,
      completedJobs: specialistProfiles.completedJobs,
      experienceYears: specialistProfiles.experienceYears,
      responseTimeMinutes: specialistProfiles.responseTimeMinutes,
      skills: sql<string[]>`coalesce(array(
        select distinct svc.name from ${specialistServices} ss
        inner join ${services} svc on svc.id = ss.service_id
        left join ${specialistServiceQualifications} q
          on q.specialist_id = ss.specialist_id and q.service_id = ss.service_id
        where ss.specialist_id = ${specialistProfiles.id}
          and ss.is_active = true and svc.is_active = true
          and ${LICENSE_FREE_OR_QUALIFIED_CONDITION}
          and ${activeServiceCategoryChain(sql`svc.category_id`)}
        order by svc.name
      ), ARRAY[]::text[])`,
      isAvailable: specialistProfiles.isAvailable,
      verificationStatus: specialistProfiles.verificationStatus,
      minProjectPrice: specialistProfiles.minProjectPrice,
      hourlyRate: specialistProfiles.hourlyRate,
      workHours: specialistProfiles.workHours,
      trustScore: specialistProfiles.trustScore,
      // Place names feed ONLY the page's structured data (address/areaServed);
      // they are not serialized into the profile API payload.
      provinceName: provinces.name,
      cityName: cities.name,
    })
    .from(specialistProfiles)
    .innerJoin(marketplaceSpecialistAccounts, eq(specialistProfiles.userId, marketplaceSpecialistAccounts.userId))
    .leftJoin(provinces, eq(specialistProfiles.provinceId, provinces.id))
    .leftJoin(cities, eq(specialistProfiles.cityId, cities.id))
    .where(and(eq(specialistProfiles.id, id), ...PUBLIC_SPECIALIST_CONDITIONS))
    .limit(1);

  if (!row) {
    return null;
  }

  // Recent reviews (public).
  const reviewRows = await db
    .select({
      id: reviews.id,
      rating: reviews.rating,
      comment: reviews.comment,
      // Reviewer identity comes from the joined `users` row above — NOT from
      // the listing view, which describes the profile owner, not the reviewer.
      reviewerFirstName: users.firstName,
      reviewerLastName: users.lastName,
      createdAt: reviews.createdAt,
    })
    .from(reviews)
    .leftJoin(users, eq(reviews.reviewerId, users.id))
    .where(and(eq(reviews.specialistId, id), eq(reviews.isReported, false)))
    .orderBy(desc(reviews.createdAt))
    .limit(10);

  // Public portfolio items — only human-approved items are published;
  // select only fields intentionally serialized.
  const portfolioRows = await db
    .select({
      id: specialistPortfolio.id,
      title: specialistPortfolio.title,
      description: specialistPortfolio.description,
      imageUrl: specialistPortfolio.imageUrl,
      projectDate: specialistPortfolio.projectDate,
    })
    .from(specialistPortfolio)
    .where(and(eq(specialistPortfolio.specialistId, id), eq(specialistPortfolio.reviewStatus, "approved")))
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

  // Public surfaces receive only an aggregate trust signal. The database
  // function intentionally does not return document IDs, private URLs or
  // metadata, so the public query does not need row access to this table.
  const certCountResult = await db.execute(sql`SELECT public.karixo_profile_public_certificate_count(${id}) AS value`);
  const certCount = Number((certCountResult as unknown as { rows: Array<{ value: number | string }> }).rows[0]?.value ?? 0);

  const stats = await getRealReviewStats(id);
  const rating = stats.count > 0 ? stats.average : null;
  // Persisted score wins; the fallback is the ONE shared formula (never an
  // inline copy — it must agree with what the reviews writer persists).
  const trustScore =
    row.trustScore ?? computeTrustScore(rating, row.completedJobs, stats.count);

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
    .where(and(
      eq(specialistServices.specialistId, id),
      eq(specialistServices.isActive, true),
      eq(services.isActive, true),
      eq(specialistServiceQualifications.status, "approved"),
      sql`(${specialistServiceQualifications.expiresAt} is null or ${specialistServiceQualifications.expiresAt} > now())`,
      activeServiceCategoryChain(services.categoryId),
    ))
    .orderBy(services.name);

  // DB-authoritative risk per claimed service (override → seeded rule →
  // fail closed), so an admin-created specialty shows its real tier here.
  const riskMap = await resolveRiskProfiles(
    db,
    claimRows.map((c) => ({ id: c.serviceId, slug: c.serviceSlug, name: c.serviceName }))
  );
  const qualificationEntries = claimRows.flatMap((c) => {
    const risk = riskMap.get(c.serviceId)?.profile ?? null;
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

  // Professional trust (Mission 9): computed live from real evidence so
  // approval/revocation/expiry is reflected immediately. Read-only here.
  const trustEv = await loadProfessionalTrustEvidence(db, id).catch(() => null);
  const trustComputed = trustEv ? computeProfessionalTrust(trustEv) : null;
  const trustTags = (trustComputed?.tags ?? []).map((key) => ({
    key,
    labelFa: PROFILE_TAG_LABELS_FA[key],
  }));
  const professionalTrustScore = trustComputed?.breakdown.score ?? 0;

  const profile: PublicSpecialistProfileData = {
    id: row.id,
    name: `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || "متخصص",
    // Mission 9: users.avatarUrl is set ONLY by the admin-approved
    // profile-photo promotion (direct specialist sets are rejected).
    avatarUrl: row.avatarUrl ?? null,
    // Evidence-derived professional trust tags/score (public-safe labels
    // only — never private files or identity data).
    profileTags: trustTags,
    professionalTrustScore: professionalTrustScore,
    bio: row.bio,
    rating,
    totalReviews: stats.count,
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
    certificationsCount: certCount,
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
  };

  const indexable = meetsSpecialistIndexQuality({
    id: row.id,
    verificationStatus: row.verificationStatus,
    isAvailable: row.isAvailable,
    bio: row.bio,
    skills: row.skills,
  });

  return {
    profile,
    indexable,
    place: {
      provinceName: row.provinceName ?? null,
      cityName: row.cityName ?? null,
    },
  };
}
