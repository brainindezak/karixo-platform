// ─── KARIXO SERVICE-SEO DATA SERVICE ────────────────────────────────────────
// The SINGLE source of truth for service + service×location SEO landing pages.
// Every indexability decision, every canonical URL, and every sitemap entry for
// service pages flows through here so robots / canonical / sitemap can never
// drift from one another.
//
// Data model (already in the codebase — nothing invented):
//   taxonomy specialty.slug            ⇄  DB service.id = svc_<slug_with_underscores>
//     (serviceIdFromSlug / serviceSlugFromId in db/taxonomy.ts)
//   specialist_services (is_active)    → which specialists offer a service
//   specialist_profiles + users        → PUBLIC gate (approved + available + active)
//   specialist_profiles.province_id    → provable location supply (province level)
//   provinces                          → geography.PROVINCES (31, clean slugs)
//
// LOCATION GRANULARITY = PROVINCE and CITY (two indexable tiers):
//   • PROVINCE — clean unique slugs ("tehran","fars"); matched on
//     specialist_profiles.province_id.
//   • CITY — clean slugs derived from the county seat (see seo/cities.ts);
//     matched on specialist_profiles.city_id via the county's DB city ids.
// Both tiers are indexable ONLY when ≥1 PUBLIC specialist who offers that
// service is genuinely based in that province / city — proven by the DB, never
// the blind service×geography matrix. City pages capture «… شیراز/مشهد/اصفهان»
// searches; province pages capture the broader region.

// NOTE: server-only module — it imports `@/db` (pg pool) so it can never be
// bundled into a Client Component; keep all imports of it inside server code.
import { and, eq, sql, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  specialistProfiles,
  specialistServices,
  users,
  provinces as provincesTable,
  cities as citiesTable,
} from "@/db/schema";
import { inArray } from "drizzle-orm";
import {
  ALL_SPECIALTIES,
  SPECIALTY_BY_SLUG,
  serviceIdFromSlug,
  type FlatSpecialty,
} from "@/db/taxonomy";
import { PROVINCE_BY_SLUG, type Province } from "@/db/geography";
import { identityApprovedFilter } from "@/db/identity-status";
import { isIdentityApproved } from "@/core/trust/qualification";
import {
  resolveSeoCity,
  seoCityForDbCityId,
  type SeoCity,
} from "./cities";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

/** Minimum PUBLIC specialists offering a service for its page to be indexable. */
export const MIN_SERVICE_SUPPLY = 1;
/** Minimum PUBLIC specialists in a province for a service×province page. */
export const MIN_LOCATION_SUPPLY = 1;
/** Minimum PUBLIC specialists in a city for a service×city page. */
export const MIN_CITY_SUPPLY = 1;

// ── Public-eligibility predicate (mirrors PUBLIC_SPECIALIST_CONDITIONS) ──────
// One public-visibility predicate for every SEO surface (robots, canonical,
// sitemap, supply counts). Identity is tested through the shared filter so the
// SEO supply set can never disagree with the marketplace/search supply set.
const PUBLIC_AND = and(
  eq(users.isActive, true),
  identityApprovedFilter(),
  eq(specialistProfiles.isAvailable, true)
);

// Dev / test account exclusion — same predicate as the public-eligibility
// gate in services/search/specialistSearch.ts. A SQL-level filter so the
// `LIMIT` cannot be eaten by dev rows before filtering. Public-facing service
// pages must NEVER list placeholder-named accounts (`متخصص تاییدشده - تست`).
const NO_DEV_TEST_ACCOUNTS = sql`${specialistProfiles.id} not like 'spc_%_dev'`;

// ── Public specialist card shape for SEO pages (no private data) ─────────────
export interface SeoSpecialistCard {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  bio: string;
  skills: string[];
  provinceName: string | null;
  provinceSlug: string | null;
  cityName: string | null;
  rating: number;
  totalReviews: number;
  completedJobs: number;
  experienceYears: number;
  isVerified: boolean;
}

export interface ServiceLocationSupply {
  provinceSlug: string;
  provinceName: string;
  count: number;
}

export interface ServiceCitySupply {
  citySlug: string;
  cityName: string;
  provinceSlug: string;
  provinceName: string;
  count: number;
}

export interface ServiceSeoData {
  specialty: FlatSpecialty;
  serviceId: string;
  serviceSlug: string;
  supplyCount: number;
  indexable: boolean;
  specialists: SeoSpecialistCard[];
  locations: ServiceLocationSupply[]; // provinces WITH real supply
  cities: ServiceCitySupply[]; // cities WITH real supply (Local SEO tier)
  relatedServices: FlatSpecialty[];
  siblingServices: FlatSpecialty[]; // other services in the same subcategory
}

export interface ServiceLocationSeoData extends ServiceSeoData {
  province: Province;
  provinceSlug: string;
  locationSupplyCount: number;
  locationIndexable: boolean;
  locationSpecialists: SeoSpecialistCard[];
  otherLocations: ServiceLocationSupply[]; // sibling provinces for this service
  citiesInProvince: ServiceCitySupply[]; // supplied cities within this province
}

export interface ServiceCitySeoData extends ServiceSeoData {
  city: SeoCity;
  citySlug: string;
  province: Province;
  provinceSlug: string;
  citySupplyCount: number;
  cityIndexable: boolean;
  citySpecialists: SeoSpecialistCard[];
  otherCities: ServiceCitySupply[]; // sibling cities for this service
  provinceSupplyCount: number; // supply in the parent province (for the up-link)
}

// ── Small helpers ───────────────────────────────────────────────────────────
function toCard(r: {
  id: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  skills: unknown;
  provinceName: string | null;
  provinceSlug: string | null;
  cityName: string | null;
  rating: string | null;
  totalReviews: number;
  completedJobs: number;
  experienceYears: number;
  verificationStatus: string;
}): SeoSpecialistCard {
  return {
    id: r.id,
    fullName: `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || "متخصص کاریکسو",
    avatarUrl: r.avatarUrl,
    bio: r.bio ?? "",
    skills: (r.skills as string[]) ?? [],
    provinceName: r.provinceName,
    provinceSlug: r.provinceSlug,
    cityName: r.cityName,
    rating: r.rating == null ? 0 : Number(r.rating),
    totalReviews: r.totalReviews,
    completedJobs: r.completedJobs,
    experienceYears: r.experienceYears,
    isVerified: isIdentityApproved(r.verificationStatus),
  };
}

const CARD_SELECT = {
  id: specialistProfiles.id,
  firstName: users.firstName,
  lastName: users.lastName,
  avatarUrl: users.avatarUrl,
  bio: specialistProfiles.bio,
  skills: specialistProfiles.skills,
  provinceName: provincesTable.name,
  provinceSlug: provincesTable.slug,
  cityName: citiesTable.name,
  rating: specialistProfiles.rating,
  totalReviews: specialistProfiles.totalReviews,
  completedJobs: specialistProfiles.completedJobs,
  experienceYears: specialistProfiles.experienceYears,
  verificationStatus: specialistProfiles.verificationStatus,
};

// ── URL builders (canonical, one entity → one URL) ──────────────────────────
export function serviceUrl(slug: string): string {
  return `${baseUrl}/service/${slug}`;
}
export function serviceLocationUrl(slug: string, provinceSlug: string): string {
  return `${baseUrl}/service/${slug}/${provinceSlug}`;
}
export function serviceCityUrl(slug: string, provinceSlug: string, citySlug: string): string {
  return `${baseUrl}/service/${slug}/${provinceSlug}/${citySlug}`;
}

/** Resolve a service slug (variant-tolerant) to its taxonomy specialty. */
export function resolveServiceSlug(slug: string): FlatSpecialty | null {
  const direct = SPECIALTY_BY_SLUG.get(slug);
  if (direct) return direct;
  // tolerate an accidental underscore form (svc-id style)
  const dashed = slug.replace(/_/g, "-");
  return SPECIALTY_BY_SLUG.get(dashed) ?? null;
}

// ── Related / sibling services (crawlable internal-link graph) ───────────────
function relatedFor(specialty: FlatSpecialty): {
  related: FlatSpecialty[];
  siblings: FlatSpecialty[];
} {
  const explicit = (specialty.relatedSlugs ?? [])
    .map((s) => SPECIALTY_BY_SLUG.get(s))
    .filter((s): s is FlatSpecialty => Boolean(s));
  const siblings = ALL_SPECIALTIES.filter(
    (s) =>
      s.subcategorySlug === specialty.subcategorySlug && s.slug !== specialty.slug
  );
  // Fill related from siblings when no explicit relatedSlugs are authored yet.
  const related = explicit.length > 0 ? explicit : siblings.slice(0, 6);
  return { related: related.slice(0, 8), siblings: siblings.slice(0, 12) };
}

// ── Supply query: PUBLIC specialists offering one service, newest-first ──────
async function fetchServiceSpecialists(
  serviceId: string,
  opts?: { provinceSlug?: string; cityIds?: string[]; limit?: number }
): Promise<SeoSpecialistCard[]> {
  const conds = [
    PUBLIC_AND,
    eq(specialistServices.serviceId, serviceId),
    eq(specialistServices.isActive, true),
    NO_DEV_TEST_ACCOUNTS,
  ];
  if (opts?.provinceSlug) {
    conds.push(eq(specialistProfiles.provinceId, opts.provinceSlug));
  }
  if (opts?.cityIds && opts.cityIds.length > 0) {
    conds.push(inArray(specialistProfiles.cityId, opts.cityIds));
  }
  const rows = await db
    .selectDistinctOn([specialistProfiles.id], CARD_SELECT)
    .from(specialistServices)
    .innerJoin(specialistProfiles, eq(specialistProfiles.id, specialistServices.specialistId))
    .innerJoin(users, eq(users.id, specialistProfiles.userId))
    .leftJoin(provincesTable, eq(provincesTable.id, specialistProfiles.provinceId))
    .leftJoin(citiesTable, eq(citiesTable.id, specialistProfiles.cityId))
    .where(and(...conds))
    // distinctOn requires the leading ORDER BY column to match; secondary keys
    // give a stable "best specialists first" order (rating, then jobs).
    .orderBy(
      specialistProfiles.id,
      desc(specialistProfiles.rating),
      desc(specialistProfiles.completedJobs)
    )
    .limit(opts?.limit ?? 24);
  return rows.map(toCard);
}

// ── Location supply breakdown for one service (provinces with real supply) ──
async function fetchServiceLocationSupply(
  serviceId: string
): Promise<ServiceLocationSupply[]> {
  const rows = await db
    .select({
      provinceSlug: provincesTable.slug,
      provinceName: provincesTable.name,
      count: sql<number>`count(distinct ${specialistProfiles.id})`.mapWith(Number),
    })
    .from(specialistServices)
    .innerJoin(specialistProfiles, eq(specialistProfiles.id, specialistServices.specialistId))
    .innerJoin(users, eq(users.id, specialistProfiles.userId))
    .innerJoin(provincesTable, eq(provincesTable.id, specialistProfiles.provinceId))
    .where(
      and(
        PUBLIC_AND,
        eq(specialistServices.serviceId, serviceId),
        eq(specialistServices.isActive, true),
        NO_DEV_TEST_ACCOUNTS
      )
    )
    .groupBy(provincesTable.slug, provincesTable.name)
    .orderBy(desc(sql`count(distinct ${specialistProfiles.id})`));
  return rows.filter((r) => r.count >= MIN_LOCATION_SUPPLY);
}

// ── City supply breakdown for one service (cities with real supply) ─────────
// Groups DB supply by specialist_profiles.city_id, then folds every DB city id
// into its clean SEO city (county) so the counts are per searchable city.
async function fetchServiceCitySupply(
  serviceId: string,
  opts?: { provinceSlug?: string }
): Promise<ServiceCitySupply[]> {
  const conds = [
    PUBLIC_AND,
    eq(specialistServices.serviceId, serviceId),
    eq(specialistServices.isActive, true),
    NO_DEV_TEST_ACCOUNTS,
  ];
  if (opts?.provinceSlug) {
    conds.push(eq(specialistProfiles.provinceId, opts.provinceSlug));
  }
  const rows = await db
    .select({
      cityId: specialistProfiles.cityId,
      count: sql<number>`count(distinct ${specialistProfiles.id})`.mapWith(Number),
    })
    .from(specialistServices)
    .innerJoin(specialistProfiles, eq(specialistProfiles.id, specialistServices.specialistId))
    .innerJoin(users, eq(users.id, specialistProfiles.userId))
    .where(and(...conds))
    .groupBy(specialistProfiles.cityId);

  // Fold DB city ids → SEO city (county), summing distinct specialists.
  const byCity = new Map<string, ServiceCitySupply>();
  for (const r of rows) {
    if (!r.cityId) continue;
    const seoCity = seoCityForDbCityId(r.cityId);
    if (!seoCity) continue;
    const key = `${seoCity.provinceSlug}/${seoCity.slug}`;
    const existing = byCity.get(key);
    if (existing) {
      existing.count += r.count;
    } else {
      byCity.set(key, {
        citySlug: seoCity.slug,
        cityName: seoCity.name,
        provinceSlug: seoCity.provinceSlug,
        provinceName: seoCity.provinceName,
        count: r.count,
      });
    }
  }
  return [...byCity.values()]
    .filter((c) => c.count >= MIN_CITY_SUPPLY)
    .sort((a, b) => b.count - a.count);
}

/**
 * Full data for a /service/[slug] page. Returns null if the slug is not a real
 * taxonomy entity. `indexable` is TRUE only with genuine public supply.
 */
export async function getServiceSeoData(slug: string): Promise<ServiceSeoData | null> {
  const specialty = resolveServiceSlug(slug);
  if (!specialty) return null;
  const serviceId = serviceIdFromSlug(specialty.slug);

  const [specialists, locations, cities] = await Promise.all([
    fetchServiceSpecialists(serviceId, { limit: 24 }),
    fetchServiceLocationSupply(serviceId),
    fetchServiceCitySupply(serviceId),
  ]);

  const supplyCount = specialists.length;
  const { related, siblings } = relatedFor(specialty);

  return {
    specialty,
    serviceId,
    serviceSlug: specialty.slug,
    supplyCount,
    indexable: supplyCount >= MIN_SERVICE_SUPPLY,
    specialists,
    locations,
    cities,
    relatedServices: related,
    siblingServices: siblings,
  };
}

/**
 * Full data for a /service/[slug]/[province] page. Returns null if either the
 * service slug or the province slug is not a real entity. `locationIndexable`
 * is TRUE only when there is genuine public supply for that EXACT province.
 */
export async function getServiceLocationSeoData(
  slug: string,
  provinceSlug: string
): Promise<ServiceLocationSeoData | null> {
  const specialty = resolveServiceSlug(slug);
  const province = PROVINCE_BY_SLUG.get(provinceSlug);
  if (!specialty || !province) return null;
  const serviceId = serviceIdFromSlug(specialty.slug);

  const [locationSpecialists, locations, cities, citiesInProvince] = await Promise.all([
    fetchServiceSpecialists(serviceId, { provinceSlug, limit: 24 }),
    fetchServiceLocationSupply(serviceId),
    fetchServiceCitySupply(serviceId),
    fetchServiceCitySupply(serviceId, { provinceSlug }),
  ]);

  const locationSupplyCount = locationSpecialists.length;
  const { related, siblings } = relatedFor(specialty);
  const supplyCount = locations.reduce((a, l) => a + l.count, 0);

  return {
    specialty,
    serviceId,
    serviceSlug: specialty.slug,
    supplyCount,
    indexable: supplyCount >= MIN_SERVICE_SUPPLY,
    specialists: locationSpecialists,
    locations,
    cities,
    relatedServices: related,
    siblingServices: siblings,
    province,
    provinceSlug,
    locationSupplyCount,
    locationIndexable: locationSupplyCount >= MIN_LOCATION_SUPPLY,
    locationSpecialists,
    otherLocations: locations.filter((l) => l.provinceSlug !== provinceSlug),
    citiesInProvince,
  };
}

/**
 * Full data for a /service/[slug]/[province]/[city] Local-SEO page. Returns null
 * if the service slug, province slug, or city slug is not a real entity, or if
 * the city does not belong to the province. `cityIndexable` is TRUE only when
 * there is genuine public supply for that EXACT city (any DB city in the county).
 */
export async function getServiceCitySeoData(
  slug: string,
  provinceSlug: string,
  citySlug: string
): Promise<ServiceCitySeoData | null> {
  const specialty = resolveServiceSlug(slug);
  const province = PROVINCE_BY_SLUG.get(provinceSlug);
  const city = resolveSeoCity(provinceSlug, citySlug);
  if (!specialty || !province || !city) return null;
  const serviceId = serviceIdFromSlug(specialty.slug);

  const [citySpecialists, cities, locations] = await Promise.all([
    fetchServiceSpecialists(serviceId, { cityIds: city.dbCityIds, limit: 24 }),
    fetchServiceCitySupply(serviceId),
    fetchServiceLocationSupply(serviceId),
  ]);

  const citySupplyCount = citySpecialists.length;
  const { related, siblings } = relatedFor(specialty);
  const supplyCount = locations.reduce((a, l) => a + l.count, 0);
  const provinceSupplyCount =
    locations.find((l) => l.provinceSlug === provinceSlug)?.count ?? 0;

  return {
    specialty,
    serviceId,
    serviceSlug: specialty.slug,
    supplyCount,
    indexable: supplyCount >= MIN_SERVICE_SUPPLY,
    specialists: citySpecialists,
    locations,
    cities,
    relatedServices: related,
    siblingServices: siblings,
    city,
    citySlug: city.slug,
    province,
    provinceSlug,
    citySupplyCount,
    cityIndexable: citySupplyCount >= MIN_CITY_SUPPLY,
    citySpecialists,
    otherCities: cities.filter(
      (c) => !(c.provinceSlug === provinceSlug && c.citySlug === city.slug)
    ),
    provinceSupplyCount,
  };
}

// ── Sitemap sources (SAME gate as robots/canonical — never diverges) ─────────

export interface SitemapServiceEntry {
  slug: string;
  provinceSlugs: string[]; // provinces WITH supply → indexable location pages
  cities: { provinceSlug: string; citySlug: string }[]; // cities WITH supply
}

/**
 * Every indexable service + its indexable provinces, in ONE bounded query.
 * A service appears only if it has ≥MIN_SERVICE_SUPPLY public specialists; a
 * province appears under it only if it has ≥MIN_LOCATION_SUPPLY public
 * specialists for that service. This is the authoritative sitemap membership.
 */
export async function getIndexableServiceMatrix(): Promise<SitemapServiceEntry[]> {
  const rows = await db
    .select({
      serviceId: specialistServices.serviceId,
      provinceSlug: provincesTable.slug,
      cityId: specialistProfiles.cityId,
      count: sql<number>`count(distinct ${specialistProfiles.id})`.mapWith(Number),
    })
    .from(specialistServices)
    .innerJoin(specialistProfiles, eq(specialistProfiles.id, specialistServices.specialistId))
    .innerJoin(users, eq(users.id, specialistProfiles.userId))
    .leftJoin(provincesTable, eq(provincesTable.id, specialistProfiles.provinceId))
    .where(
      and(
        PUBLIC_AND,
        eq(specialistServices.isActive, true),
        NO_DEV_TEST_ACCOUNTS
      )
    )
    .groupBy(specialistServices.serviceId, provincesTable.slug, specialistProfiles.cityId);

  interface Agg {
    total: number;
    provinces: Map<string, number>;
    cities: Map<string, { provinceSlug: string; citySlug: string; count: number }>;
  }
  const byService = new Map<string, Agg>();
  for (const r of rows) {
    const slug = /^svc_([a-z0-9_]+)$/.exec(r.serviceId)?.[1]?.replace(/_/g, "-");
    if (!slug || !SPECIALTY_BY_SLUG.has(slug)) continue; // real taxonomy entity only
    let e = byService.get(slug);
    if (!e) {
      e = { total: 0, provinces: new Map(), cities: new Map() };
      byService.set(slug, e);
    }
    e.total += r.count;
    if (r.provinceSlug && PROVINCE_BY_SLUG.has(r.provinceSlug)) {
      e.provinces.set(r.provinceSlug, (e.provinces.get(r.provinceSlug) ?? 0) + r.count);
    }
    // Fold DB city id → clean SEO city so counts are per searchable city.
    if (r.cityId) {
      const seoCity = seoCityForDbCityId(r.cityId);
      if (seoCity) {
        const key = `${seoCity.provinceSlug}/${seoCity.slug}`;
        const c = e.cities.get(key);
        if (c) c.count += r.count;
        else
          e.cities.set(key, {
            provinceSlug: seoCity.provinceSlug,
            citySlug: seoCity.slug,
            count: r.count,
          });
      }
    }
  }

  const out: SitemapServiceEntry[] = [];
  for (const [slug, e] of byService) {
    if (e.total < MIN_SERVICE_SUPPLY) continue;
    const provinceSlugs = [...e.provinces.entries()]
      .filter(([, c]) => c >= MIN_LOCATION_SUPPLY)
      .map(([p]) => p);
    const cities = [...e.cities.values()]
      .filter((c) => c.count >= MIN_CITY_SUPPLY)
      .map((c) => ({ provinceSlug: c.provinceSlug, citySlug: c.citySlug }));
    out.push({ slug, provinceSlugs, cities });
  }
  return out;
}

/** Slugs to statically prerender (bounded) — the indexable services. */
export async function getIndexableServiceSlugs(limit = 400): Promise<string[]> {
  try {
    const matrix = await getIndexableServiceMatrix();
    return matrix.slice(0, limit).map((m) => m.slug);
  } catch {
    return [];
  }
}
