import { NextRequest, NextResponse } from "next/server";
import { CATEGORIES, ALL_SPECIALTIES, getSpecialtySearchTerms } from "@/db/taxonomy";
import { PROVINCES, ALL_CITIES } from "@/db/geography";
import { querySpecialists } from "@/db/specialists";
import { matchesQuery, relevanceScore } from "@/core/utils/persianSearch";
import { parseLimit } from "../_lib/pagination";
import { enforceRateLimit } from "../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";
import { extractIp } from "@/core/utils/userAgent";

export interface SearchResult {
  id: string;
  type: "category" | "service" | "specialist" | "province" | "city";
  title: string;
  subtitle?: string;
  icon?: string;
  href: string;
}

/**
 * Global search across the unified taxonomy, geography and specialist
 * registry. All matching is Persian-robust (ZWNJ / Arabic letterforms /
 * digit variants) and every source is the single source of truth.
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

  // Categories
  for (const category of CATEGORIES) {
    const terms = [category.name, ...(category.keywords ?? [])];
    if (terms.some((term) => matchesQuery(term, query))) {
      const specialtyCount = category.subcategories.reduce(
        (sum, sub) => sum + sub.specialties.length,
        0
      );
      results.push({
        id: `cat_${category.slug}`,
        type: "category",
        title: category.name,
        subtitle: `${specialtyCount} تخصص`,
        icon: category.icon,
        href: `/services/${category.slug}`,
      });
    }
  }

  // Specialties (services)
  for (const specialty of ALL_SPECIALTIES) {
    if (getSpecialtySearchTerms(specialty).some((term) => matchesQuery(term, query))) {
      results.push({
        id: `svc_${specialty.slug}`,
        type: "service",
        title: specialty.name,
        subtitle: `${specialty.categoryName} › ${specialty.subcategoryName}`,
        icon: specialty.categoryIcon,
        href: `/specialists?specialty=${specialty.slug}`,
      });
    }
  }

  // Specialists — always live, always filtered to verified + active
  querySpecialists({ search: query }).forEach((specialist) => {
    results.push({
      id: specialist.id,
      type: "specialist",
      title: specialist.fullName,
      subtitle: `${specialist.skills[0] ?? ""} • ${specialist.cityName}`,
      icon: "👤",
      href: `/specialists/${specialist.id}`,
    });
  });

  // Provinces
  for (const province of PROVINCES) {
    const terms = [province.name, ...(province.keywords ?? [])];
    if (terms.some((term) => matchesQuery(term, query))) {
      results.push({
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
      results.push({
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
