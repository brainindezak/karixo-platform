// ─── KARIXO DB-FIRST SPECIALIST SEARCH SERVICE (P3) ───────────────────────
// The single DB-backed source for every user-facing specialist lookup that
// previously read the in-memory registry (global search, sitemap, profile
// metadata). Replaces src/db/specialists.ts runtime queries — the curated
// seed data moved to src/db/specialist-seed-data.ts (seed-only) and is loaded
// into PostgreSQL by seed-db.ts (seed parity).
//
// Filters mirror /api/specialists (public contract):
//   users.is_active = true AND identity-approved AND is_available = true
//   — unverified / inactive / unavailable specialists never leak into public
//   surfaces. "Identity-approved" is `identityApprovedFilter()` (one
//   vocabulary for both historical spellings), never a raw string compare.
//
// Search text uses buildPersianLikePattern (normalize query + ILIKE — ZWNJ /
// Arabic letterform / digit tolerant, byte-safe on SQL_ASCII and UTF-8) over
// users.first_name, users.last_name, specialist_profiles.bio and skills.
//
// All queries are parameterized (Drizzle); read-only; no auth surface.

import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { specialistProfiles, users, provinces, cities, reviews } from "@/db/schema";
import { identityApprovedFilter } from "@/db/identity-status";
import { isIdentityApproved } from "@/core/trust/qualification";
import { buildPersianLikePattern, normalizePersian } from "@/core/utils/persianSearch";

/** Cap for sitemap size (plan §13: bounded sitemap query). */
export const SITEMAP_SPECIALIST_LIMIT = 50_000;
/** Cap for global-search specialist rows (route limit is the real cap). */
export const SEARCH_SPECIALIST_LIMIT = 50;

/**
 * Specialist IDs that must NEVER reach the public index or the prerender set.
 *
 * These are the well-known development test accounts (see `core/dev/testAccounts.ts`
 * + `db/seed-db.ts`): their `firstName/lastName` are placeholders like
 * "متخصص تاییدشده - تست" and the profile is intended for local login testing,
 * not for organic search. Hard-excluding them by ID prefix is the only
 * reliable gate — the public-eligibility predicate alone passes them because
 * they intentionally have a 4.8 rating, 240 jobs, etc.
 *
 * Production safety: even if a future migration or a misconfigured seed
 * accidentally promotes a test account, this prefix check keeps it out of
 * every public surface.
 */
export const DEV_TEST_SPECIALIST_ID_PREFIX = "spc_";
export const DEV_TEST_SPECIALIST_ID_SUFFIXES = ["_dev"] as const;

export function isDevTestSpecialist(id: string | null | undefined): boolean {
  if (!id) return false;
  if (!id.startsWith(DEV_TEST_SPECIALIST_ID_PREFIX)) return false;
  return DEV_TEST_SPECIALIST_ID_SUFFIXES.some((s) => id.endsWith(s));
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

/** Verified + active predicate shared by every public specialist query. */
export const PUBLIC_SPECIALIST_CONDITIONS: SQL[] = [
  eq(users.isActive, true),
  identityApprovedFilter(),
  eq(specialistProfiles.isAvailable, true),
];

const SEARCH_SELECT = {
  id: specialistProfiles.id,
  userId: specialistProfiles.userId,
  firstName: users.firstName,
  lastName: users.lastName,
  avatarUrl: users.avatarUrl,
  bio: specialistProfiles.bio,
  skills: specialistProfiles.skills,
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
  avatarUrl: string | null;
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
    avatarUrl: r.avatarUrl,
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
 * Global-search specialist lookup: verified + active, optional Persian-robust
 * free-text, bounded. Ordered by rating then completed jobs (same default as
 * /api/specialists). Never throws on missing filters — only on DB failure.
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
    conditions.push(
      sql`(
        ${users.firstName} ilike ${pattern} or
        ${users.lastName} ilike ${pattern} or
        ${specialistProfiles.bio} ilike ${pattern} or
        ${specialistProfiles.skills}::text ilike ${pattern}
      )`
    );
  }
  const limit = Math.min(Math.max(1, opts.limit ?? 20), SEARCH_SPECIALIST_LIMIT);

  const rows = await db
    .select(SEARCH_SELECT)
    .from(specialistProfiles)
    .innerJoin(users, eq(specialistProfiles.userId, users.id))
    .leftJoin(provinces, eq(specialistProfiles.provinceId, provinces.id))
    .leftJoin(cities, eq(specialistProfiles.cityId, cities.id))
    .where(and(...conditions))
    .orderBy(desc(specialistProfiles.rating), desc(specialistProfiles.completedJobs))
    .limit(limit);

  return rows.map(toRow);
}

/**
 * Sitemap specialist list: verified + active only, bounded (sitemap size cap).
 * Dev / test accounts (matching `isDevTestSpecialist()`) are excluded so a
 * misconfigured seed can never leak placeholder-named accounts to the
 * public sitemap.
 *
 * Ordered newest-first for stable builds; `updatedAt`/`createdAt` are exposed
 * for `lastModified`.
 */
export async function getSitemapSpecialists(opts?: {
  limit?: number;
}): Promise<SpecialistSearchRow[]> {
  const limit = Math.min(Math.max(1, opts?.limit ?? SITEMAP_SPECIALIST_LIMIT), SITEMAP_SPECIALIST_LIMIT);
  const rows = await db
    .select(SEARCH_SELECT)
    .from(specialistProfiles)
    .innerJoin(users, eq(specialistProfiles.userId, users.id))
    .leftJoin(provinces, eq(specialistProfiles.provinceId, provinces.id))
    .leftJoin(cities, eq(specialistProfiles.cityId, cities.id))
    .where(
      and(
        ...PUBLIC_SPECIALIST_CONDITIONS,
        // Exclude development test accounts by ID suffix. SQL-level filter
        // so the limit can't be eaten by dev rows before filtering.
        sql`${specialistProfiles.id} not like ${`${DEV_TEST_SPECIALIST_ID_PREFIX}%${DEV_TEST_SPECIALIST_ID_SUFFIXES[0]}`}`
      )
    )
    .orderBy(desc(specialistProfiles.updatedAt), desc(specialistProfiles.createdAt))
    .limit(limit);
  return rows.map(toRow);
}

/**
 * Single specialist by id for profile metadata/JSON-LD. No verified/active
 * filter (parity with the old registry's getSpecialistById — any row the URL
 * refers to), but DB failures degrade to `null` so metadata pages never 500.
 */
export async function getSpecialistByIdDb(id: string): Promise<SpecialistSearchRow | null> {
  try {
    const rows = await db
      .select(SEARCH_SELECT)
      .from(specialistProfiles)
      .innerJoin(users, eq(specialistProfiles.userId, users.id))
      .leftJoin(provinces, eq(specialistProfiles.provinceId, provinces.id))
      .leftJoin(cities, eq(specialistProfiles.cityId, cities.id))
      .where(eq(specialistProfiles.id, id))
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
 * NOTE: `getSpecialistByIdDb` deliberately still returns ANY row (so a 404 vs a
 * real-but-noindex page can be distinguished); indexability is decided here.
 */
export function isSpecialistIndexable(s: SpecialistSearchRow | null): boolean {
  if (!s) return false;
  if (isDevTestSpecialist(s.id)) return false;
  const publiclyEligible =
    isIdentityApproved(s.verificationStatus) && s.isAvailable === true;
  const hasBio = (s.bio ?? "").trim().length >= 30;
  const hasSkills = Array.isArray(s.skills) && s.skills.length >= 1;
  return publiclyEligible && hasBio && hasSkills;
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
