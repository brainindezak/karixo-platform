import { NextRequest, NextResponse } from "next/server";
import { desc, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requirePlatformAdminAccess } from "../../_lib/authorization";

// ─── KARIXO ADMIN USER MANAGEMENT (final completion) ────────────────────────
// GET /api/admin/users?search=…
// Real user list from PostgreSQL (admin panel). Staff-only.

export async function GET(req: NextRequest) {
  const staff = await requirePlatformAdminAccess(req);
  if (!staff.ok) return staff.res;

  const url = new URL(req.url);
  const search = url.searchParams.get("search")?.trim() || "";

  const conditions = [];
  if (search) {
    conditions.push(
      or(
        ilike(users.firstName, `%${search}%`),
        ilike(users.lastName, `%${search}%`),
        ilike(users.phone, `%${search}%`)
      )
    );
  }

  const rows = await db
    .select({
      id: users.id,
      phone: users.phone,
      email: users.email,
      firstName: users.firstName,
      lastName: users.lastName,
      role: users.role,
      isActive: users.isActive,
      isVerified: users.isVerified,
      avatarUrl: users.avatarUrl,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .where(conditions.length > 0 ? or(...conditions) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(200);

  return NextResponse.json({
    success: true,
    data: rows.map((row) => ({
      id: row.id,
      phone: row.phone,
      email: row.email,
      firstName: row.firstName,
      lastName: row.lastName,
      role: row.role,
      isActive: row.isActive,
      isVerified: row.isVerified,
      avatarUrl: row.avatarUrl,
      createdAt: row.createdAt.toISOString(),
      lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    })),
  });
}
