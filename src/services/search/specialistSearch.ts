// ─── KARIXO DB-FIRST SPECIALIST SEARCH SERVICE (P3) ───────────────────────
// The single DB-backed source for every user-facing specialist lookup that
// previously read the in-memory registry (global search, sitemap, profile
// metadata). Development/demo seed records are explicitly excluded from
// public queries, even if legacy rows remain in PostgreSQL.
//
// Public eligibility requires an active account, approved identity, current
// availability, and a non-demo profile ID. Identity approval is the shared
// `identityApprovedFilter()` predicate, never a raw string comparison.
// Service search uses buildPersianLikePattern against active, qualified,
// published catalog service names/keywords. Names are returned only to
// authenticated customers by the API/UI boundary; the DB helper remains a
// shared projection for sitemap/agent callers. `users` itself is identity-bound
// (0102); public display fields come only from the narrow 0107 listing view.
//
// All queries are parameterized (Drizzle); read-only; no auth surface.

import { and, desc, eq, isNull, notInArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  specialistProfiles,
  marketplaceSpecialistAccounts,
  provinces,
  cities,
  reviews,
  specialistServices,
  specialistServiceQualifications,
  serviceRiskOverrides,
  services,
} from "@/db/schema";
import { SERVICE_RISK_PROFILES } from "@/db/service-risk";
import { serviceIdFromSlug } from "@/db/service-ids";
import { activeServiceCategoryChain } from "@/db/catalog";
import { identityApprovedFilter } from "@/db/identity-status";
import { isIdentityApproved } from "@/core/trust/qualification";
import { buildPersianLikePattern, normalizePersian } from "@/core/utils/persianSearch";
import {
  DEVELOPMENT_ONLY_SPECIALIST_PROFILE_IDS,
  isDevelopmentOnlySpecialistId,
} from "@/core/dev/testData";

/** Cap for sitemap size (plan §13: bounded sitemap query). */
export const SITEMAP_SPECIALIST_LIMIT = 50_000;
/** Cap for global-search specialist rows (route limit is the real cap). */
export const SEARCH_SPECIALIST_LIMIT = 50;

/**
 * Reserved development/demo specialist IDs. Their public eligibility fields
 * can look production-ready, so IDs are excluded independently of verification,
 * availability, ratings or activity.
 */
export const DEV_TEST_SPECIALIST_ID_PREFIX = "spc_";
export const DEV_TEST_SPECIALIST_ID_SUFFIXES = ["_dev"] as const;

export function isDevTestSpecialist(id: string | null | undefined): boolean {
  return isDevelopmentOnlySpecialistId(id);
}

export interface SpecialistSearchRow {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatarUrl: string | null;
  bio: string;
  skills: string[];
  provinceId: string | null;
  provinceName: string | null;
  cityId: string | null;
  cityName: string | null;
  rating: number;
  totalReviews: number;
  completedJobs: number;
  experienceYears: number;
  basePrice: number;
  verificationStatus: string;
  isAvailable: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * SQL-level exclusion shared by every public specialist surface. Exact seeded
 * demo IDs cover legacy curated rows; the suffix pattern also blocks future
 * test-account profiles before pagination/ordering can expose them.
 */
export const DEVELOPMENT_ONLY_SPECIALIST_CONDITIONS: SQL[] = [
  notInArray(specialistProfiles.id, [...DEVELOPMENT_ONLY_SPECIALIST_PROFILE_IDS]),
  sql`${specialistProfiles.id} !~ '^spc_.*_dev$'`,
];

/**
 * Statically license-required service ids from the canonical taxonomy
 * (slug → deterministic service id). Admin overrides are applied in SQL via
 * service_risk_overrides, which always win over this static set — the same
 * precedence the qualification evaluator uses.
 */
export const STATIC_LICENSE_REQUIRED_SERVICE_IDS: string[] = SERVICE_RISK_PROFILES
  .filter((p) => p.requiresLicense)
  .map((p) => serviceIdFromSlug(p.slug));

/**
 * License-aware publishability for a claimed-service subquery row (aliases
 * ss/svc and LEFT JOINed q). Mirrors getServiceEligibility: only a LEGAL
 * license requirement gates public visibility. A service that needs no
 * license is publishable on identity approval alone — optional trust
 * evidence (documents, badges, Trust Center items) never hides a
 * specialist. One exception is a REAL authorization limit, not missing
 * evidence: an explicit admin suspension/rejection of that service's
 * qualification row (admin-owned terminal states the engine never
 * overwrites) removes the service from public display until reviewed.
 * Expects the subquery to LEFT JOIN specialist_service_qualifications as q.
 */
export const LICENSE_FREE_OR_QUALIFIED_CONDITION = sql`(
  (
    (
      svc.id not in (${STATIC_LICENSE_REQUIRED_SERVICE_IDS.length > 0
        ? sql.join(STATIC_LICENSE_REQUIRED_SERVICE_IDS.map((id) => sql`${id}`), sql`, `)
        : sql`''`})
      and not exists (select 1 from ${serviceRiskOverrides} oro where oro.service_id = svc.id and oro.requires_license = true)
    )
    or exists (select 1 from ${serviceRiskOverrides} oro where oro.service_id = svc.id and oro.requires_license = false)
  )
  and (q.id is null or q.status not in ('suspended', 'rejected'))
  or (q.status = 'approved' and (q.expires_at is null or q.expires_at > now()))
)`;

/** At least one active claim for a legally publishable service (license-free, or approved+current qualification) with an active full category chain. */
export const PUBLIC_QUALIFIED_SERVICE_CONDITION = sql`exists (
  select 1 from ${specialistServices} ss
  inner join ${services} svc on svc.id = ss.service_id
  left join ${specialistServiceQualifications} q
    on q.specialist_id = ss.specialist_id and q.service_id = ss.service_id
  where ss.specialist_id = ${specialistProfiles.id}
    and ss.is_active = true and svc.is_active = true
    and ${LICENSE_FREE_OR_QUALIFIED_CONDITION}
    and ${activeServiceCategoryChain(sql`svc.category_id`)}
)`;

/**
 * Verified + available + currently publishable service + non-demo predicate.
 * Account activity/role is structurally enforced by the narrow public view.
 */
export const PUBLIC_SPECIALIST_CONDITIONS: SQL[] = [
  identityApprovedFilter(),
  eq(specialistProfiles.isAvailable, true),
  PUBLIC_QUALIFIED_SERVICE_CONDITION,
  ...DEVELOPMENT_ONLY_SPECIALIST_CONDITIONS,
];

const SEARCH_SELECT = {
  id: specialistProfiles.id,
  userId: specialistProfiles.userId,
  firstName: marketplaceSpecialistAccounts.firstName,
  lastName: marketplaceSpecialistAccounts.lastName,
  bio: specialistProfiles.bio,
  skills: sql<string[]>`coalesce(array(
    select distinct svc.name
      from ${specialistServices} ss
      inner join ${services} svc on svc.id = ss.service_id
      left join ${specialistServiceQualifications} q
        on q.specialist_id = ss.specialist_id and q.service_id = ss.service_id
     where ss.specialist_id = ${specialistProfiles.id}
       and ss.is_active = true and svc.is_active = true
       and ${LICENSE_FREE_OR_QUALIFIED_CONDITION}
       and ${activeServiceCategoryChain(sql`svc.category_id`)}
     order by svc.name
  ), ARRAY[]::text[])`,
  provinceId: specialistProfiles.provinceId,
  provinceName: provinces.name,
  cityId: specialistProfiles.cityId,
  cityName: cities.name,
  rating: specialistProfiles.rating,
  totalReviews: specialistProfiles.totalReviews,
  completedJobs: specialistProfiles.completedJobs,
  experienceYears: specialistProfiles.experienceYears,
  minProjectPrice: specialistProfiles.minProjectPrice,
  verificationStatus: specialistProfiles.verificationStatus,
  isAvailable: specialistProfiles.isAvailable,
  createdAt: specialistProfiles.createdAt,
  updatedAt: specialistProfiles.updatedAt,
};

interface SpecialistRawRow {
  id: string;
  userId: string;
  firstName: string | null;
  lastName: string | null;
  bio: string | null;
  skills: unknown;
  provinceId: string | null;
  provinceName: string | null;
  cityId: string | null;
  cityName: string | null;
  rating: string | null;
  totalReviews: number;
  completedJobs: number;
  experienceYears: number;
  minProjectPrice: string | null;
  verificationStatus: string;
  isAvailable: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function toRow(r: SpecialistRawRow): SpecialistSearchRow {
  return {
    id: r.id,
    userId: r.userId,
    firstName: r.firstName ?? "",
    lastName: r.lastName ?? "",
    fullName: `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || "متخصص",
    // Specialist profile photos have no reviewer-approved public promotion path.
    avatarUrl: null,
    bio: r.bio ?? "",
    skills: (r.skills as string[]) ?? [],
    provinceId: r.provinceId,
    provinceName: r.provinceName ?? null,
    cityId: r.cityId,
    cityName: r.cityName ?? null,
    rating: r.rating == null ? 0 : Number(r.rating),
    totalReviews: r.totalReviews,
    completedJobs: r.completedJobs,
    experienceYears: r.experienceYears,
    basePrice: r.minProjectPrice != null ? Number(r.minProjectPrice) : 0,
    verificationStatus: r.verificationStatus,
    isAvailable: r.isAvailable,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/**
 * Global-search specialist lookup: identity-approved + available + at least
 * one publishable qualified service, with optional Persian-robust service
 * matching. Bounded and ordered by rating then completed jobs.
 */
export async function searchSpecialistsDb(opts: {
  search?: string;
  limit?: number;
}): Promise<SpecialistSearchRow[]> {
  const conditions: SQL[] = [...PUBLIC_SPECIALIST_CONDITIONS];
  const q = opts.search?.trim() ?? "";
  // Skip the free-text filter when the query normalizes to nothing (e.g. a
  // bare space or stray joiner) — otherwise the joiner regex would match every
  // row and the "empty query" contract would leak all specialists.
  if (q && normalizePersian(q).trim()) {
    const pattern = buildPersianLikePattern(q);
    conditions.push(sql`exists (
      select 1 from ${specialistServices} ss
      inner join ${services} svc on svc.id = ss.service_id
      left join ${specialistServiceQualifications} q
        on q.specialist_id = ss.specialist_id and q.service_id = ss.service_id
     where ss.specialist_id = ${specialistProfiles.id}
       and ss.is_active = true and svc.is_active = true
       and ${LICENSE_FREE_OR_QUALIFIED_CONDITION}
       and ${activeServiceCategoryChain(sql`svc.category_id`)}
       and (svc.name ilike ${pattern} or svc.slug ilike ${pattern} or svc.attributes::text ilike ${pattern})
    )`);
  }
  const limit = Math.min(Math.max(1, opts.limit ?? 20), SEARCH_SPECIALIST_LIMIT);

  const rows = await db
    .select(SEARCH_SELECT)
    .from(specialistProfiles)
    .innerJoin(marketplaceSpecialistAccounts, eq(specialistProfiles.userId, marketplaceSpecialistAccounts.userId))
    .leftJoin(provinces, eq(specialistProfiles.provinceId, provinces.id))
    .leftJoin(cities, eq(specialistProfiles.cityId, cities.id))
    .where(and(...conditions))
    .orderBy(desc(specialistProfiles.rating), desc(specialistProfiles.completedJobs))
    .limit(limit);

  return rows.map(toRow);
}

/**
 * Bounded newest-first candidate set for discovery metadata. The shared SQL
 * predicate excludes non-public and demo rows; the profile-quality gate then
 * removes thin profiles before emitting public sitemap URLs.
 */
export async function getSitemapSpecialists(opts?: {
  limit?: number;
}): Promise<SpecialistSearchRow[]> {
  const limit = Math.min(Math.max(1, opts?.limit ?? SITEMAP_SPECIALIST_LIMIT), SITEMAP_SPECIALIST_LIMIT);
  const rows = await db
    .select(SEARCH_SELECT)
    .from(specialistProfiles)
    .innerJoin(marketplaceSpecialistAccounts, eq(specialistProfiles.userId, marketplaceSpecialistAccounts.userId))
    .leftJoin(provinces, eq(specialistProfiles.provinceId, provinces.id))
    .leftJoin(cities, eq(specialistProfiles.cityId, cities.id))
    .where(
      and(
        ...PUBLIC_SPECIALIST_CONDITIONS
      )
    )
    .orderBy(desc(specialistProfiles.updatedAt), desc(specialistProfiles.createdAt), specialistProfiles.id)
    .limit(limit);
  return rows.map(toRow).filter(isSpecialistIndexable);
}

/** Lightweight gate for the non-indexable profile shell. No personal fields. */
export async function hasPublicSpecialistProfile(id: string): Promise<boolean> {
  const rows = await db.select({ id: specialistProfiles.id }).from(specialistProfiles)
    .innerJoin(marketplaceSpecialistAccounts, eq(marketplaceSpecialistAccounts.userId, specialistProfiles.userId))
    .where(and(eq(specialistProfiles.id, id), ...PUBLIC_SPECIALIST_CONDITIONS)).limit(1);
  return rows.length > 0;
}

/**
 * Single publicly-eligible specialist by id for profile metadata/JSON-LD.
 * Non-public, inactive, unavailable and development-only records resolve to
 * null, matching the public profile page and API. DB failures degrade to null.
 */
export async function getSpecialistByIdDb(id: string): Promise<SpecialistSearchRow | null> {
  try {
    const rows = await db
      .select(SEARCH_SELECT)
      .from(specialistProfiles)
      .innerJoin(marketplaceSpecialistAccounts, eq(specialistProfiles.userId, marketplaceSpecialistAccounts.userId))
      .leftJoin(provinces, eq(specialistProfiles.provinceId, provinces.id))
      .leftJoin(cities, eq(specialistProfiles.cityId, cities.id))
      .where(and(eq(specialistProfiles.id, id), ...PUBLIC_SPECIALIST_CONDITIONS))
      .limit(1);
    return rows.length > 0 ? toRow(rows[0]) : null;
  } catch (err) {
    console.error(`[specialistSearch] getSpecialistByIdDb(${id}) failed:`, err);
    return null;
  }
}

/**
 * SEO indexability gate for a specialist profile. A profile may be indexed ONLY
 * when it is publicly eligible (approved identity + active account + available)
 * AND meets a minimum profile-quality bar (real bio + at least one skill) so
 * thin/empty profiles never enter the index. Uses the SAME public predicate as
 * every other public surface — one source of truth.
 *
 * Dev / test accounts (IDs matching `isDevTestSpecialist()`) are NEVER
 * indexable regardless of their other fields, so a misconfigured seed can
 * never leak "متخصص تاییدشده - تست" into the public search index.
 *
 * Public but incomplete profiles can still be opened; only profiles meeting
 * this separate quality threshold enter search and the sitemap.
 */
/**
 * The indexability quality gate over plain profile fields. Both the row-based
 * {@link isSpecialistIndexable} (sitemap) and the public profile loader
 * (page metadata) delegate here, so a profile can never be in the sitemap
 * yet noindex — or indexed yet absent from the sitemap.
 */
export function meetsSpecialistIndexQuality(input: {
  id: string;
  verificationStatus: string | null;
  isAvailable: boolean | null;
  bio: string | null;
  skills: readonly string[] | null;
}): boolean {
  if (isDevTestSpecialist(input.id)) return false;
  const publiclyEligible =
    isIdentityApproved(input.verificationStatus) && input.isAvailable === true;
  const hasBio = (input.bio ?? "").trim().length >= 30;
  const hasSkills = Array.isArray(input.skills) && input.skills.length >= 1;
  return publiclyEligible && hasBio && hasSkills;
}

export function isSpecialistIndexable(s: SpecialistSearchRow | null): boolean {
  if (!s) return false;
  return meetsSpecialistIndexQuality(s);
}

/**
 * Real, visible-review stats for a specialist, read from the `reviews` TABLE —
 * NOT the denormalized `specialist_profiles.total_reviews` counter (which may be
 * seeded/stale). Structured-data policy: rating markup may be emitted only when
 * genuine review rows exist. Returns { count, average } computed from actual
 * rows so on-page rating and JSON-LD always agree with reality.
 */
export async function getRealReviewStats(
  specialistId: string
): Promise<{ count: number; average: number }> {
  try {
    const [row] = await db
      .select({
        count: sql<number>`count(*)`.mapWith(Number),
        average: sql<number>`coalesce(avg(${reviews.rating}), 0)`.mapWith(Number),
      })
      .from(reviews)
      .where(and(eq(reviews.specialistId, specialistId), eq(reviews.isReported, false)));
    if (!row) return { count: 0, average: 0 };
    return { count: row.count, average: Math.round(row.average * 10) / 10 };
  } catch (err) {
    console.error(`[specialistSearch] getRealReviewStats(${specialistId}) failed:`, err);
    return { count: 0, average: 0 };
  }
}
