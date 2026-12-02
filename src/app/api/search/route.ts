import { NextRequest, NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { categories, services } from "@/db/schema";
import {
  CATEGORIES,
  ALL_SPECIALTIES,
  ALL_SUBCATEGORIES,
  getSubcategorySpecialties,
  getSpecialtySearchTerms,
  serviceIdFromSlug,
} from "@/db/taxonomy";
import { PROVINCES, ALL_CITIES } from "@/db/geography";
import { searchSpecialistsDb } from "@/services/search/specialistSearch";
import { matchesQuery, matchesQuerySmart, relevanceScore } from "@/core/utils/persianSearch";
import { parseLimit } from "../_lib/pagination";
import { enforceRateLimit } from "../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";
import { extractIp } from "@/core/utils/userAgent";

export interface SearchResult {
  id: string;
  type: "category" | "subcategory" | "service" | "specialist" | "province" | "city";
  title: string;
  subtitle?: string;
  icon?: string;
  href: string;
}

/**
 * Global search across the unified taxonomy, geography and specialist
 * registry. Hierarchy-aware: a query matches the MAIN CATEGORY, the
 * SUBCATEGORY (4th-level groups included) or the SERVICE (specialty) name at
 * any depth, and returns the relevant parent (category) and child (specialty)
 * results together. Matching is Persian-robust (ZWNJ / Arabic letterforms /
 * digit variants) plus colloquial-tolerant (`matchesQuerySmart`: possessive
 * suffixes, stop-words, two-way substring, token intersection) — every source
 * stays the single source of truth.
 */
export async function GET(req: NextRequest) {
  // Rate limit: 60 searches per minute per IP
  const rateLimitResponse = await enforceRateLimit(
    req,
    "search",
    RATE_LIMITS.search,
    extractIp(req.headers)
  );
  if (rateLimitResponse) return rateLimitResponse;

  const url = new URL(req.url);
  const query = (url.searchParams.get("q") || "").trim();
  // Cap the result count (production safety): an unbounded limit param is
  // meaningless because the sources are bounded, and a cap keeps the payload
  // predictable for every client.
  const limit = parseLimit(url.searchParams.get("limit"), 20);

  if (query.length < 2) {
    return NextResponse.json({
      success: true,
      data: { results: [], total: 0 },
      message: "برای جستجو حداقل ۲ کاراکتر وارد کنید",
    });
  }

  const results: SearchResult[] = [];
  const seen = new Set<string>();
  const pushResult = (r: SearchResult) => {
    if (seen.has(r.id)) return;
    seen.add(r.id);
    results.push(r);
  };

  // Categories (main level)
  for (const category of CATEGORIES) {
    const terms = [category.name, ...(category.keywords ?? [])];
    if (terms.some((term) => matchesQuerySmart(term, query))) {
      const specialtyCount = category.subcategories.reduce(
        (sum, sub) => sum + getSubcategorySpecialties(sub).length,
        0
      );
      pushResult({
        id: `cat_${category.slug}`,
        type: "category",
        title: category.name,
        subtitle: `${specialtyCount} خدمت تخصصی`,
        icon: category.icon,
        href: `/services/${category.slug}`,
      });
    }
  }

  // Subcategories (second level — دسته اصلی → زیردسته). Also matches the
  // 4th-level group names so «زیرزیردسته» queries resolve to their subcategory.
  for (const sub of ALL_SUBCATEGORIES) {
    const groupTerms = (sub.services ?? []).flatMap((g) => [
      g.name,
      ...(g.keywords ?? []),
    ]);
    const terms = [sub.name, ...(sub.keywords ?? []), ...groupTerms];
    if (terms.some((term) => matchesQuerySmart(term, query))) {
      const count = getSubcategorySpecialties(sub).length;
      pushResult({
        id: `sub_${sub.slug}`,
        type: "subcategory",
        title: sub.name,
        subtitle: `${sub.categoryName} • ${count} خدمت`,
        icon: sub.categoryIcon,
        href: `/services/${sub.categorySlug}#${sub.slug}`,
      });
    }
  }

  // Specialties / services (leaf level — matching includes group breadcrumb)
  for (const specialty of ALL_SPECIALTIES) {
    if (getSpecialtySearchTerms(specialty).some((term) => matchesQuerySmart(term, query))) {
      const breadcrumb = specialty.serviceName
        ? `${specialty.categoryName} › ${specialty.subcategoryName} › ${specialty.serviceName}`
        : `${specialty.categoryName} › ${specialty.subcategoryName}`;
      pushResult({
        // Canonical service id (`svc_<slug-with-underscores>`) — the SAME id
        // the seeded `services` table, `service_id` FK columns and every
        // endpoint use. Never emit the non-canonical `svc_<slug-with-hyphens>`
        // form: routes resolve it through `serviceSlugFromId` and would 404
        // with «خدمت در کاتالوگ یافت نشد».
        id: serviceIdFromSlug(specialty.slug),
        type: "service",
        title: specialty.name,
        subtitle: breadcrumb,
        icon: specialty.categoryIcon,
        href: `/specialists?specialty=${specialty.slug}`,
      });
    }
  }

  // DB-native specialties — admin-created services exist nowhere in the seed,
  // so without this branch they would be undiscoverable from day one. The
  // seeded index above stays the primary (Persian-robust) matcher; this adds
  // exactly the rows the seed cannot know about, matched on name only.
  const seededIds = new Set(ALL_SPECIALTIES.map((s) => serviceIdFromSlug(s.slug)));
  const nativeRows = await db
    .select({
      id: services.id,
      slug: services.slug,
      name: services.name,
      categoryId: services.categoryId,
    })
    .from(services)
    .where(eq(services.isActive, true));
  const nativeExtra = nativeRows.filter((row) => !seededIds.has(row.id));
  if (nativeExtra.length > 0) {
    const subIds = [...new Set(nativeExtra.map((row) => row.categoryId))];
    const subs = await db
      .select({
        id: categories.id,
        slug: categories.slug,
        name: categories.name,
        parentId: categories.parentId,
        isActive: categories.isActive,
      })
      .from(categories)
      .where(inArray(categories.id, subIds));
    const topIds = [
      ...new Set(subs.map((r) => r.parentId).filter((v): v is string => Boolean(v))),
    ];
    const tops = topIds.length
      ? await db
          .select({ id: categories.id, name: categories.name, icon: categories.icon, isActive: categories.isActive })
          .from(categories)
          .where(inArray(categories.id, topIds))
      : [];
    const subById = new Map(subs.map((r) => [r.id, r]));
    const topById = new Map(tops.map((r) => [r.id, r]));
    for (const row of nativeExtra) {
      if (!matchesQuerySmart(row.name, query)) continue;
      const sub = subById.get(row.categoryId);
      if (!sub?.isActive) continue; // subtree deactivated → hidden
      const top = sub.parentId ? topById.get(sub.parentId) : undefined;
      if (top && !top.isActive) continue;
      pushResult({
        id: row.id,
        type: "service",
        title: row.name,
        subtitle: `${top?.name ?? sub.name} › ${sub.name}`,
        icon: top?.icon ?? "🛠️",
        href: `/specialists?specialty=${row.slug}`,
      });
    }
  }

  // Specialists — DB-first (P3): live PostgreSQL, always filtered to
  // verified + active, Persian-robust ILIKE (ZWNJ / letterform / digits).
  // Taxonomy/geography branches above stay static because those catalogs are
  // the intentional single source of truth; PEOPLE come from the database.
  const specialists = await searchSpecialistsDb({ search: query, limit });
  for (const specialist of specialists) {
    pushResult({
      id: specialist.id,
      type: "specialist",
      title: specialist.fullName,
      subtitle: `${specialist.skills[0] ?? ""} • ${specialist.cityName ?? ""}`,
      icon: "👤",
      href: `/specialists/${specialist.id}`,
    });
  }

  // Provinces
  for (const province of PROVINCES) {
    const terms = [province.name, ...(province.keywords ?? [])];
    if (terms.some((term) => matchesQuery(term, query))) {
      pushResult({
        id: `prv_${province.slug}`,
        type: "province",
        title: province.name,
        subtitle: "جستجوی متخصصین این استان",
        icon: "📍",
        href: `/specialists?province=${province.slug}`,
      });
    }
  }

  // Cities (capped — there are 1000+)
  let cityHits = 0;
  for (const city of ALL_CITIES) {
    if (cityHits >= 8) break;
    if (matchesQuery(city.name, query)) {
      cityHits++;
      pushResult({
        id: `city_${city.slug}`,
        type: "city",
        title: city.name,
        subtitle: `${city.provinceName} › شهرستان ${city.countyName}`,
        icon: "🏙️",
        href: `/specialists?province=${city.provinceSlug}&city=${city.slug}`,
      });
    }
  }

  results.sort((a, b) => relevanceScore(a.title, query) - relevanceScore(b.title, query));

  const limited = results.slice(0, limit);

  return NextResponse.json({
    success: true,
    data: { results: limited, total: results.length },
    message: limited.length > 0 ? "نتایج جستجو آماده است" : "نتیجه‌ای یافت نشد",
  });
}
