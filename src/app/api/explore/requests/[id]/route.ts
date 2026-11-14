import { NextRequest, NextResponse } from "next/server";
import { and, count, eq, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { requests, offers, categories, provinces, cities } from "@/db/schema";
import { DEVELOPMENT_ONLY_REQUEST_IDS, DEVELOPMENT_ONLY_USER_IDS } from "@/core/dev/testData";

// ─── KARIXO PUBLIC REQUEST DETAIL ─────────────────────────────────────────
// Public marketplace view of a single open request. Returns ONLY public
// fields — the owner identity, contact info, private address and payment
// data are never exposed. Requires no authentication.

export const PUBLIC_REQUEST_STATUSES = ["waiting_for_offers", "offers_received"] as const;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const [row] = await db
    .select({
      id: requests.id,
      title: requests.title,
      description: requests.description,
      categoryId: requests.categoryId,
      categoryName: categories.name,
      provinceName: provinces.name,
      cityName: cities.name,
      budgetMin: requests.budgetMin,
      budgetMax: requests.budgetMax,
      isUrgent: requests.isUrgent,
      offerCount: requests.offerCount,
      status: requests.status,
      createdAt: requests.createdAt,
      preferredDate: requests.preferredDate,
    })
    .from(requests)
    .leftJoin(categories, eq(requests.categoryId, categories.id))
    .leftJoin(provinces, eq(requests.provinceId, provinces.id))
    .leftJoin(cities, eq(requests.cityId, cities.id))
    .where(and(
      eq(requests.id, id),
      notInArray(requests.id, [...DEVELOPMENT_ONLY_REQUEST_IDS]),
      notInArray(requests.userId, [...DEVELOPMENT_ONLY_USER_IDS])
    ))
    .limit(1);

  if (!row) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "درخواست یافت نشد" },
      { status: 404 }
    );
  }

  // Only marketplace-eligible requests are publicly viewable.
  if (!(PUBLIC_REQUEST_STATUSES as readonly string[]).includes(row.status)) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "این درخواست در بازار فعال نیست" },
      { status: 404 }
    );
  }

  // Live offer count (authoritative from the offers table).
  const [offerCountRow] = await db
    .select({ value: count() })
    .from(offers)
    .where(eq(offers.requestId, id));

  return NextResponse.json({
    success: true,
    data: {
      id: row.id,
      title: row.title,
      // Public full description — the request is intentionally public once
      // published; only owner identity/contact/address stay hidden.
      description: row.description,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      provinceName: row.provinceName,
      cityName: row.cityName,
      budgetMin: row.budgetMin == null ? null : Number(row.budgetMin),
      budgetMax: row.budgetMax == null ? null : Number(row.budgetMax),
      isUrgent: row.isUrgent,
      offerCount: Number(offerCountRow?.value ?? 0),
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      preferredDate: row.preferredDate?.toISOString() ?? null,
    },
  });
}
