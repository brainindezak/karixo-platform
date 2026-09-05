import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, gte, lte, sql, count, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  specialistProfiles,
  users,
  provinces,
  cities,
  specialistServices,
  services,
  serviceBookingConfigs,
  categories,
  specialistServiceQualifications,
} from "@/db/schema";
import { CATEGORIES, CATEGORY_BY_SLUG, ALL_SUBCATEGORIES, getSubcategorySpecialties } from "@/db/taxonomy";
import { identityApprovedFilter } from "@/db/identity-status";
import { isIdentityApproved } from "@/core/trust/qualification";

/**
 * Public specialist search — Customer Marketplace DB-FIRST.
 * 100% PostgreSQL + Drizzle, no mock registry, real pagination/sorting/filtering.
 * All filtering is done in SQL, never by fetching whole dataset to Node.
 */

const ALLOWED_SORT_BY = ["rating", "jobs", "reviews", "experience", "price"] as const;
type SortBy = (typeof ALLOWED_SORT_BY)[number];

function parseNumber(v: string | null | undefined): number | undefined {
  if (!v) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function getSpecialtySlugsForSubcategory(subcategorySlug: string, categorySlug?: string): string[] {
  if (categorySlug) {
    const cat = CATEGORY_BY_SLUG.get(categorySlug);
    if (!cat) return [];
    const sub = cat.subcategories.find((s) => s.slug === subcategorySlug);
    if (!sub) return [];
    return getSubcategorySpecialties(sub).map((s) => s.slug);
  }
  // Search across all categories
  const sub = ALL_SUBCATEGORIES.find((s) => s.slug === subcategorySlug);
  if (!sub) return [];
  return getSubcategorySpecialties(sub).map((s) => s.slug);
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);

  const search = url.searchParams.get("search")?.trim() || "";
  const category = url.searchParams.get("category")?.trim() || "";
  const subcategory = url.searchParams.get("subcategory")?.trim() || "";
  const specialty = url.searchParams.get("specialty")?.trim() || "";
  const province = url.searchParams.get("province")?.trim() || "";
  const city = url.searchParams.get("city")?.trim() || "";
  const minRating = parseNumber(url.searchParams.get("minRating"));
  const maxRating = parseNumber(url.searchParams.get("maxRating"));
  const minExperience = parseNumber(url.searchParams.get("minExperience"));
  const maxExperience = parseNumber(url.searchParams.get("maxExperience"));
  const minPrice = parseNumber(url.searchParams.get("minPrice"));
  const maxPrice = parseNumber(url.searchParams.get("maxPrice"));
  const verifiedParam = url.searchParams.get("verified"); // "true"/"false"/null
  const availableParam = url.searchParams.get("available");
  const deliveryMode = url.searchParams.get("delivery")?.trim() || "";
  const sortByRaw = url.searchParams.get("sortBy") as SortBy | null;
  const sortOrderRaw = url.searchParams.get("sortOrder") as "asc" | "desc" | null;
  const page = Math.max(1, parseNumber(url.searchParams.get("page")) ?? 1);
  const pageSize = Math.min(50, Math.max(1, parseNumber(url.searchParams.get("pageSize") || url.searchParams.get("limit")) ?? 12));

  // Sorting validation — safe default, never raw SQL from client
  const sortBy: SortBy = ALLOWED_SORT_BY.includes(sortByRaw as any) ? (sortByRaw as SortBy) : "rating";
  let sortOrder: "asc" | "desc" = sortOrderRaw === "asc" || sortOrderRaw === "desc" ? sortOrderRaw : "desc";
  // For price, ascending (cheapest first) is more intuitive as default
  if (!url.searchParams.get("sortOrder") && sortBy === "price") {
    sortOrder = "asc";
  }

  const conditions: any[] = [];

  // Base: only active users
  conditions.push(eq(users.isActive, true));

  // Public endpoint default: only verified + available, unless verified=false explicitly (admin view)
  const publicOnly = verifiedParam !== "false";
  if (publicOnly) {
    conditions.push(identityApprovedFilter());
    conditions.push(eq(specialistProfiles.isAvailable, true));
  } else {
    // When verified=false, admin wants all — still respect activeOnly
  }

  if (availableParam === "true") {
    conditions.push(eq(specialistProfiles.isAvailable, true));
  }

  if (province) {
    conditions.push(eq(specialistProfiles.provinceId, province));
  }
  if (city) {
    conditions.push(eq(specialistProfiles.cityId, city));
  }

  if (minRating !== undefined) {
    conditions.push(gte(specialistProfiles.rating, String(minRating)));
  }
  if (maxRating !== undefined) {
    // Use lte for max
    conditions.push(sql`${specialistProfiles.rating} <= ${String(maxRating)}`);
  }

  if (minExperience !== undefined) {
    conditions.push(gte(specialistProfiles.experienceYears, minExperience));
  }
  if (maxExperience !== undefined) {
    conditions.push(lte(specialistProfiles.experienceYears, maxExperience));
  }

  if (minPrice !== undefined) {
    // Filtering on minProjectPrice — precise semantics: price >= minPrice
    // Nulls are excluded when price filter active (can't guarantee)
    conditions.push(gte(specialistProfiles.minProjectPrice, String(minPrice)));
  }
  if (maxPrice !== undefined) {
    conditions.push(lte(specialistProfiles.minProjectPrice, String(maxPrice)));
  }

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      sql`(
        ${users.firstName} ilike ${like} or
        ${users.lastName} ilike ${like} or
        ${specialistProfiles.bio} ilike ${like} or
        ${specialistProfiles.skills}::text ilike ${like}
      )`
    );
  }

  // Category / specialty / subcategory via EXISTS subqueries — real DB
  // filtering. Every service-scoped filter also requires an APPROVED
  // qualification for the matched service: identity verification alone must
  // not surface a specialist under a service they are not qualified for.
  const qualifiedForService = sql`exists (
    select 1 from ${specialistServiceQualifications} q
    where q.specialist_id = ${specialistProfiles.id}
      and q.service_id = ${specialistServices.serviceId}
      and q.status = 'approved'
      and (q.expires_at is null or q.expires_at > now())
  )`;

  if (category && !subcategory && !specialty) {
    // Category filter: specialist has at least one service in this category
    // OR in any descendant subcategory (services point at the leaf
    // subcategory in the categories parent_id hierarchy — hierarchy-aware).
    conditions.push(
      sql`exists (
        select 1 from ${specialistServices}
        inner join ${services} on ${specialistServices.serviceId} = ${services.id}
        where ${specialistServices.specialistId} = ${specialistProfiles.id}
        and (
          ${services.categoryId} = ${category}
          or exists (
            select 1 from ${categories} c2
            where c2.id = ${services.categoryId}
            and c2.parent_id = ${category}
          )
        )
        and ${qualifiedForService}
      )`
    );
  }

  if (specialty) {
    conditions.push(
      sql`exists (
        select 1 from ${specialistServices}
        inner join ${services} on ${specialistServices.serviceId} = ${services.id}
        where ${specialistServices.specialistId} = ${specialistProfiles.id}
        and ${services.slug} = ${specialty}
        and ${qualifiedForService}
      )`
    );
  }

  // Opt-in capability filter. Unconfigured specialists are NOT excluded from
  // the default listing — only when the customer explicitly filters.
  if (deliveryMode === "online" || deliveryMode === "in_person" || deliveryMode === "on_site") {
    const needle = JSON.stringify([deliveryMode]);
    conditions.push(
      sql`exists (
        select 1 from ${serviceBookingConfigs}
        where ${serviceBookingConfigs.specialistId} = ${specialistProfiles.id}
          and ${serviceBookingConfigs.isActive} = true
          and ${serviceBookingConfigs.deliveryModes} @> ${needle}::jsonb
      )`
    );
  }

  if (subcategory) {
    const slugs = getSpecialtySlugsForSubcategory(subcategory, category || undefined);
    if (slugs.length > 0) {
      conditions.push(
        sql`exists (
          select 1 from ${specialistServices}
          inner join ${services} on ${specialistServices.serviceId} = ${services.id}
          where ${specialistServices.specialistId} = ${specialistProfiles.id}
          and ${services.slug} in (${sql.join(
            slugs.map((s) => sql`${s}`),
            sql`, `
          )})
          and ${qualifiedForService}
        )`
      );
    } else {
      // Subcategory with no mapped services → no results (precise, not silent pass)
      conditions.push(sql`false`);
    }
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // Sorting mapping — DB-level, never raw SQL from client
  const sortColumnMap: Record<SortBy, any> = {
    rating: specialistProfiles.rating,
    jobs: specialistProfiles.completedJobs,
    reviews: specialistProfiles.totalReviews,
    experience: specialistProfiles.experienceYears,
    price: specialistProfiles.minProjectPrice,
  };
  const sortColumn = sortColumnMap[sortBy] ?? specialistProfiles.rating;
  const orderBy = sortOrder === "asc" ? asc(sortColumn) : desc(sortColumn);

  try {
    // Total count — distinct to avoid duplicates from joins (though we use EXISTS, not joins)
    const totalRows = await db
      .select({ value: count(sql`distinct ${specialistProfiles.id}`) })
      .from(specialistProfiles)
      .innerJoin(users, eq(specialistProfiles.userId, users.id))
      .where(whereClause);

    const total = Number(totalRows[0]?.value ?? 0);

    // Data query — only needed columns, no SELECT *, no N+1
    const rows = await db
      .select({
        id: specialistProfiles.id,
        userId: specialistProfiles.userId,
        firstName: users.firstName,
        lastName: users.lastName,
        avatarUrl: users.avatarUrl,
        bio: specialistProfiles.bio,
        rating: specialistProfiles.rating,
        totalReviews: specialistProfiles.totalReviews,
        completedJobs: specialistProfiles.completedJobs,
        skills: specialistProfiles.skills,
        provinceId: specialistProfiles.provinceId,
        cityId: specialistProfiles.cityId,
        provinceName: provinces.name,
        cityName: cities.name,
        verificationStatus: specialistProfiles.verificationStatus,
        isAvailable: specialistProfiles.isAvailable,
        experienceYears: specialistProfiles.experienceYears,
        minProjectPrice: specialistProfiles.minProjectPrice,
        hourlyRate: specialistProfiles.hourlyRate,
        trustScore: specialistProfiles.trustScore,
        userIsActive: users.isActive,
      })
      .from(specialistProfiles)
      .innerJoin(users, eq(specialistProfiles.userId, users.id))
      .leftJoin(provinces, eq(specialistProfiles.provinceId, provinces.id))
      .leftJoin(cities, eq(specialistProfiles.cityId, cities.id))
      .where(whereClause)
      .orderBy(orderBy, desc(specialistProfiles.completedJobs)) // secondary for stability
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const items = rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      firstName: r.firstName ?? "",
      lastName: r.lastName ?? "",
      fullName: `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || "متخصص",
      avatarUrl: r.avatarUrl,
      bio: r.bio ?? "",
      rating: r.rating == null ? 0 : Number(r.rating),
      totalReviews: r.totalReviews,
      completedJobs: r.completedJobs,
      skills: (r.skills as string[]) ?? [],
      categoryNames: [] as string[], // Category names via services would require aggregation — keep empty for now, skills are primary
      primaryCategoryIcon: "🛠️",
      provinceId: r.provinceId,
      provinceName: r.provinceName ?? "",
      provinceSlug: r.provinceId ?? "",
      cityId: r.cityId,
      cityName: r.cityName ?? "",
      citySlug: r.cityId ?? "",
      isVerified: isIdentityApproved(r.verificationStatus),
      verificationStatus: r.verificationStatus,
      isAvailable: r.isAvailable,
      isActive: r.userIsActive && r.isAvailable,
      experienceYears: r.experienceYears,
      // Backward compat with mock's basePrice
      basePrice: r.minProjectPrice != null ? Number(r.minProjectPrice) : 0,
      minProjectPrice: r.minProjectPrice != null ? Number(r.minProjectPrice) : null,
      hourlyRate: r.hourlyRate != null ? Number(r.hourlyRate) : null,
      trustScore: r.trustScore ?? 0,
    }));

    return NextResponse.json({
      success: true,
      data: {
        items,
        total,
        page,
        pageSize,
        hasMore: page * pageSize < total,
      },
      // Backward compat: some older UI expects data as array; we keep items as primary
      // but also expose total at top level
      total,
      hasMore: page * pageSize < total,
    });
  } catch (err) {
    console.error("[api/specialists] DB error", err);
    return NextResponse.json(
      { error: "DB_ERROR", message: "خطا در دریافت متخصصین" },
      { status: 500 }
    );
  }
}
