import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, gte, lte, sql, count, inArray, type SQL } from "drizzle-orm";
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
  serviceRiskOverrides,
  marketplaceSpecialistAccounts,
} from "@/db/schema";

import { identityApprovedFilter } from "@/db/identity-status";
import {
  DEVELOPMENT_ONLY_SPECIALIST_CONDITIONS,
  LICENSE_FREE_OR_QUALIFIED_CONDITION,
  PUBLIC_QUALIFIED_SERVICE_CONDITION,
  STATIC_LICENSE_REQUIRED_SERVICE_IDS,
} from "@/services/search/specialistSearch";
import { activeServiceCategoryChain } from "@/db/catalog";
import { isIdentityApproved } from "@/core/trust/qualification";
import { computeTrustScore } from "@/core/trust/marketplaceTrust";
import { parseLimit, parsePage } from "../_lib/pagination";
import { requireMarketplaceClient } from "../_lib/slice";

/**
 * Customer-only specialist search — DB-FIRST.
 * 100% PostgreSQL + Drizzle, with role enforcement before query execution.
 * All filtering is done in SQL, never by fetching the whole dataset to Node.
 */

const ALLOWED_SORT_BY = ["rating", "jobs", "reviews", "experience", "price"] as const;
type SortBy = (typeof ALLOWED_SORT_BY)[number];

function parseNumber(v: string | null | undefined): number | undefined {
  if (!v) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Depth-agnostic ACTIVE-chain predicate over the categories tree.
 *
 * `true` iff (a) the walk from `serviceCategoryId` reaches a root
 * (parent_id IS NULL), (b) EVERY row on that path is is_active, and — when
 * `rootSlug` is given — (c) some row on the path is `rootSlug` (i.e. the
 * service lives in `rootSlug`'s subtree). A service attached to a 4th-level
 * group of a subcategory therefore still matches its subcategory and its
 * top-level category. A missing link, a deactivated node anywhere on the
 * path, or a cyclic path fails closed.
 */
function activeServiceChain(serviceCategoryId: unknown, rootSlug?: string) {
  const subtree =
    rootSlug === undefined
      ? sql`true`
      : sql`coalesce(bool_or(ancestors.id = ${rootSlug}), false)`;
  return sql`(
    with recursive ancestors(id, parent_id, is_active, depth) as (
      select id, parent_id, is_active, 0
      from ${categories} where id = ${serviceCategoryId}
      union all
      select c.id, c.parent_id, (ancestors.is_active and c.is_active), ancestors.depth + 1
      from ${categories} c
      inner join ancestors on c.id = ancestors.parent_id
      where ancestors.depth < 10
    )
    select coalesce(bool_and(ancestors.is_active), false)
       and coalesce(bool_or(ancestors.parent_id is null), false)
       and (${subtree})
    from ancestors
  )`;
}

/** A service offered inside `rootSlug`'s subtree, on a fully-active chain. */
function inCategorySubtree(serviceCategoryId: unknown, rootSlug: string) {
  return activeServiceChain(serviceCategoryId, rootSlug);
}

export async function GET(req: NextRequest) {
  const auth = await requireMarketplaceClient(req);
  if (!auth.ok) return auth.res;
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
  const availableParam = url.searchParams.get("available");
  const deliveryMode = url.searchParams.get("delivery")?.trim() || "";
  const sortByRaw = url.searchParams.get("sortBy") as SortBy | null;
  const sortOrderRaw = url.searchParams.get("sortOrder") as "asc" | "desc" | null;
  const page = parsePage(url.searchParams.get("page"));
  const pageSize = parseLimit(url.searchParams.get("pageSize") || url.searchParams.get("limit"), 12);

  // Sorting validation — safe default, never raw SQL from client
  const sortBy: SortBy = ALLOWED_SORT_BY.includes(sortByRaw as any) ? (sortByRaw as SortBy) : "rating";
  let sortOrder: "asc" | "desc" = sortOrderRaw === "asc" || sortOrderRaw === "desc" ? sortOrderRaw : "desc";
  // For price, ascending (cheapest first) is more intuitive as default
  if (!url.searchParams.get("sortOrder") && sortBy === "price") {
    sortOrder = "asc";
  }

  const conditions: SQL[] = [...DEVELOPMENT_ONLY_SPECIALIST_CONDITIONS];

  // Base: only active users
  conditions.push(eq(marketplaceSpecialistAccounts.isActive, true));

  // Public marketplace searches must never reveal unapproved specialist profiles.
  // Staff review queues use the separately authorized /api/admin/specialists API.
  conditions.push(identityApprovedFilter());
  conditions.push(PUBLIC_QUALIFIED_SERVICE_CONDITION);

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
    conditions.push(sql`exists (
      select 1 from ${specialistServices} ss
      inner join ${services} svc on ss.service_id = svc.id
      left join ${specialistServiceQualifications} q
        on q.specialist_id = ss.specialist_id and q.service_id = ss.service_id
      where ss.specialist_id = ${specialistProfiles.id}
        and ss.is_active = true and svc.is_active = true
        and ${LICENSE_FREE_OR_QUALIFIED_CONDITION}
        and (${activeServiceChain(sql`svc.category_id`)} )
        and (svc.name ilike ${like} or svc.slug ilike ${like} or svc.attributes::text ilike ${like})
    )`);
  }

  // Category / specialty / subcategory via EXISTS subqueries — real DB
  // filtering. Every service-scoped filter requires the matched service to
  // be legally publishable for this specialist: license-free services need
  // identity approval only (getServiceEligibility parity); license-required
  // services additionally need an approved, unexpired qualification.
  // Optional trust evidence never gates a match.
  const qualifiedForService = sql`exists (
    select 1 from ${specialistServiceQualifications} q
    where q.specialist_id = ${specialistProfiles.id}
      and q.service_id = ${specialistServices.serviceId}
      and q.status = 'approved'
      and (q.expires_at is null or q.expires_at > now())
  )`;
  const licenseFreeForService = sql`(
    (
      ${services.id} not in (${STATIC_LICENSE_REQUIRED_SERVICE_IDS.length > 0
        ? sql.join(STATIC_LICENSE_REQUIRED_SERVICE_IDS.map((id) => sql`${id}`), sql`, `)
        : sql`''`})
      and not exists (select 1 from ${serviceRiskOverrides} oro where oro.service_id = ${services.id} and oro.requires_license = true)
    )
    or exists (select 1 from ${serviceRiskOverrides} oro where oro.service_id = ${services.id} and oro.requires_license = false)
  )`;
  // An explicit admin suspension/rejection of this service's qualification
  // is a real authorization limit (not missing optional evidence) and
  // removes the service from public matching until reviewed.
  const adminBlockedForService = sql`exists (
    select 1 from ${specialistServiceQualifications} qn
    where qn.specialist_id = ${specialistProfiles.id}
      and qn.service_id = ${specialistServices.serviceId}
      and qn.status in ('suspended', 'rejected')
  )`;
  const publishableForService = sql`(((${licenseFreeForService} or ${qualifiedForService})) and not ${adminBlockedForService})`;

  if (category && !subcategory && !specialty) {
    // Category filter: specialist has at least one service anywhere inside
    // this top-level category's subtree (depth-agnostic — services may be
    // attached to the subcategory directly or to a 4th-level group).
    conditions.push(
      sql`exists (
        select 1 from ${specialistServices}
        inner join ${services} on ${specialistServices.serviceId} = ${services.id}
        where ${specialistServices.specialistId} = ${specialistProfiles.id}
        and ${specialistServices.isActive} = true
        and ${services.isActive} = true
        and ${inCategorySubtree(services.categoryId, category)}
        and ${publishableForService}
      )`
    );
  }

  if (specialty) {
    conditions.push(
      sql`exists (
        select 1 from ${specialistServices}
        inner join ${services} on ${specialistServices.serviceId} = ${services.id}
        where ${specialistServices.specialistId} = ${specialistProfiles.id}
        and ${specialistServices.isActive} = true
        and ${services.isActive} = true
        and ${services.slug} = ${specialty}
        and ${activeServiceChain(services.categoryId)}
        and ${publishableForService}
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
    // Subcategory filter — depth-agnostic subtree match, so admin-created
    // services under this subcategory (or under a group of it) are found too.
    // An unknown/inactive subcategory yields no matching services at all,
    // which is exactly the precise no-results semantics this path had before.
    conditions.push(
      sql`exists (
        select 1 from ${specialistServices}
        inner join ${services} on ${specialistServices.serviceId} = ${services.id}
        where ${specialistServices.specialistId} = ${specialistProfiles.id}
        and ${specialistServices.isActive} = true
        and ${services.isActive} = true
        and ${inCategorySubtree(services.categoryId, subcategory)}
        and ${publishableForService}
      )`
    );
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
      .innerJoin(marketplaceSpecialistAccounts, eq(specialistProfiles.userId, marketplaceSpecialistAccounts.userId))
      .where(whereClause);

    const total = Number(totalRows[0]?.value ?? 0);

    // Data query — only needed columns, no SELECT *, no N+1
    const rows = await db
      .select({
        id: specialistProfiles.id,
        firstName: marketplaceSpecialistAccounts.firstName,
        lastName: marketplaceSpecialistAccounts.lastName,
        bio: specialistProfiles.bio,
        rating: specialistProfiles.rating,
        totalReviews: specialistProfiles.totalReviews,
        completedJobs: specialistProfiles.completedJobs,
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
        userIsActive: marketplaceSpecialistAccounts.isActive,
      })
      .from(specialistProfiles)
      .innerJoin(marketplaceSpecialistAccounts, eq(specialistProfiles.userId, marketplaceSpecialistAccounts.userId))
      .leftJoin(provinces, eq(specialistProfiles.provinceId, provinces.id))
      .leftJoin(cities, eq(specialistProfiles.cityId, cities.id))
      .where(whereClause)
      .orderBy(orderBy, desc(specialistProfiles.completedJobs)) // secondary for stability
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const items = rows.map((r) => ({
      id: r.id,
      firstName: r.firstName ?? "",
      lastName: r.lastName ?? "",
      fullName: `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || "متخصص",
      // No reviewer-approved specialist avatar publication path exists yet.
      avatarUrl: null,
      bio: r.bio ?? "",
      rating: r.rating == null || r.totalReviews <= 0 ? null : Number(r.rating),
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
      isAvailable: r.isAvailable,
      isActive: r.userIsActive && r.isAvailable,
      experienceYears: r.experienceYears,
      // Backward compat with mock's basePrice
      basePrice: r.minProjectPrice != null ? Number(r.minProjectPrice) : 0,
      minProjectPrice: r.minProjectPrice != null ? Number(r.minProjectPrice) : null,
      hourlyRate: r.hourlyRate != null ? Number(r.hourlyRate) : null,
      trustScore: r.trustScore ?? computeTrustScore(r.rating, r.completedJobs, r.totalReviews),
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
