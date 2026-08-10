import { NextResponse } from "next/server";
import { count, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { categories, requests } from "@/db/schema";

// ─── KARIXO EXPLORE CATEGORIES (PUBLIC) ────────────────────────────────────
// Categories with live open-request counts for marketplace browsing.

const OPEN_STATUSES = ["waiting_for_offers", "offers_received"] as const;

export async function GET() {
  const catRows = await db
    .select({ id: categories.id, name: categories.name, slug: categories.slug, icon: categories.icon })
    .from(categories);

  // Count open requests per category in one grouped query, then merge in JS.
  const countRows = await db
    .select({ categoryId: requests.categoryId, value: count() })
    .from(requests)
    .where(inArray(requests.status, [...OPEN_STATUSES]))
    .groupBy(requests.categoryId);
  const countByCategory = new Map(countRows.map((r) => [r.categoryId, Number(r.value)]));

  const items = catRows
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      icon: c.icon,
      openRequestCount: countByCategory.get(c.id) ?? 0,
    }))
    .sort((a, b) => b.openRequestCount - a.openRequestCount);

  return NextResponse.json({ success: true, data: items });
}
