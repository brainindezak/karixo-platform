import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  specialistProfiles,
  users,
  marketplaceSpecialistAccounts,
  specialistServices,
  specialistServiceQualifications,
  services,
} from "@/db/schema";
import { PUBLIC_SPECIALIST_CONDITIONS } from "@/services/search/specialistSearch";
import { activeServiceCategoryChain } from "@/db/catalog";
import { buildPersianLikePattern } from "@/core/utils/persianSearch";
import { parseBoundedInt, parsePage } from "../../_lib/pagination";
import { computeTrustScore } from "@/core/trust/marketplaceTrust";
import { requireMarketplaceClient } from "../../_lib/slice";

// ─── KARIXO EXPLORE SPECIALISTS (PUBLIC) ───────────────────────────────────
// Public specialist discovery: verified + available specialists only.
// Exposes public profile data (name, bio, rating, completed jobs, skills) —
// no contact info, no private account data.

const PAGE_SIZE = 8;

export async function GET(req: NextRequest) {
  const auth = await requireMarketplaceClient(req);
  if (!auth.ok) return auth.res;
  const url = new URL(req.url);
  const page = parsePage(url.searchParams.get("page"));
  const search = url.searchParams.get("q")?.trim() || "";
  const sort = url.searchParams.get("sort") || "rating";
  // Guarded: Number("abc") is NaN, and NaN silently disables the filter
  // rather than being reported, so parse it explicitly.
  const minRating = parseBoundedInt(url.searchParams.get("minRating"), { fallback: 0, min: 0, max: 5 });
  const province = url.searchParams.get("province") || "";
  const city = url.searchParams.get("city") || "";

  const conditions: SQL[] = [...PUBLIC_SPECIALIST_CONDITIONS];
  if (minRating > 0) conditions.push(gte(specialistProfiles.rating, String(minRating)));
  if (province) conditions.push(eq(specialistProfiles.provinceId, province));
  if (city) conditions.push(eq(specialistProfiles.cityId, city));
  if (search) {
    const pattern = buildPersianLikePattern(search);
    conditions.push(sql`exists (
      select 1 from ${specialistServices} ss
      inner join ${services} svc on svc.id = ss.service_id
      inner join ${specialistServiceQualifications} q
        on q.specialist_id = ss.specialist_id and q.service_id = ss.service_id
      where ss.specialist_id = ${specialistProfiles.id}
        and ss.is_active = true and svc.is_active = true
        and q.status = 'approved' and (q.expires_at is null or q.expires_at > now())
        and ${activeServiceCategoryChain(sql`svc.category_id`)}
        and (svc.name ilike ${pattern} or svc.slug ilike ${pattern} or svc.attributes::text ilike ${pattern})
    )`);
  }

  const orderBy =
    sort === "jobs"
      ? desc(specialistProfiles.completedJobs)
      : sort === "reviews"
      ? desc(specialistProfiles.totalReviews)
      : desc(specialistProfiles.rating);

  const totalRows = await db
    .select({ value: sql<number>`count(*)` })
    .from(specialistProfiles)
    .innerJoin(marketplaceSpecialistAccounts, eq(specialistProfiles.userId, marketplaceSpecialistAccounts.userId))
    .where(and(...conditions));

  const rows = await db
    .select({
      id: specialistProfiles.id,
      firstName: marketplaceSpecialistAccounts.firstName,
      lastName: marketplaceSpecialistAccounts.lastName,
      bio: specialistProfiles.bio,
      rating: specialistProfiles.rating,
      totalReviews: specialistProfiles.totalReviews,
      completedJobs: specialistProfiles.completedJobs,
      experienceYears: specialistProfiles.experienceYears,
      responseTimeMinutes: specialistProfiles.responseTimeMinutes,
      skills: sql<string[]>`coalesce(array(
        select distinct svc.name from ${specialistServices} ss
        inner join ${services} svc on svc.id = ss.service_id
        inner join ${specialistServiceQualifications} q
          on q.specialist_id = ss.specialist_id and q.service_id = ss.service_id
        where ss.specialist_id = ${specialistProfiles.id}
          and ss.is_active = true and svc.is_active = true
          and q.status = 'approved' and (q.expires_at is null or q.expires_at > now())
          and ${activeServiceCategoryChain(sql`svc.category_id`)}
        order by svc.name
      ), ARRAY[]::text[])`,
    })
    .from(specialistProfiles)
    .innerJoin(marketplaceSpecialistAccounts, eq(specialistProfiles.userId, marketplaceSpecialistAccounts.userId))
    .where(and(...conditions))
    .orderBy(orderBy)
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  const items = rows.map((r) => ({
    id: r.id,
    name: `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || "متخصص",
    bio: r.bio,
    rating: r.rating == null || r.totalReviews <= 0 ? null : Number(r.rating),
    totalReviews: r.totalReviews,
    completedJobs: r.completedJobs,
    experienceYears: r.experienceYears,
    responseTimeMinutes: r.responseTimeMinutes,
    skills: r.skills,
    // Trust score: derived from rating + completed jobs + review volume.
    trustScore: computeTrustScore(r.rating, r.completedJobs, r.totalReviews),
  }));

  return NextResponse.json({
    success: true,
    data: {
      items,
      total: Number(totalRows[0]?.value ?? 0),
      page,
      pageSize: PAGE_SIZE,
      hasMore: page * PAGE_SIZE < Number(totalRows[0]?.value ?? 0),
    },
  });
}
