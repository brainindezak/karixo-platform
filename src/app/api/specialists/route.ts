import { NextRequest, NextResponse } from "next/server";
import { querySpecialists } from "@/db/specialists";

/**
 * Public specialist search.
 * Every filter maps directly onto the unified taxonomy/geography slugs, so a
 * newly registered specialist becomes searchable with zero manual setup.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);

  const results = querySpecialists({
    search: url.searchParams.get("search") ?? undefined,
    categorySlug: url.searchParams.get("category") ?? undefined,
    subcategorySlug: url.searchParams.get("subcategory") ?? undefined,
    specialtySlug: url.searchParams.get("specialty") ?? undefined,
    provinceSlug: url.searchParams.get("province") ?? undefined,
    citySlug: url.searchParams.get("city") ?? undefined,
    // Public endpoint: never expose unverified or deactivated specialists.
    verifiedOnly: true,
    activeOnly: true,
  });

  return NextResponse.json({ success: true, data: results, total: results.length });
}
