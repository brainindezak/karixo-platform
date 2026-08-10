import { NextRequest, NextResponse } from "next/server";
import { desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { users, clientProfiles } from "@/db/schema";
import { requireStaffAccess } from "../../_lib/authorization";

// ─── KARIXO ADMIN USER MANAGEMENT (final completion) ────────────────────────
// GET /api/admin/users?search=…
// Real user list from PostgreSQL (admin panel). Staff-only.

export async function GET(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.users.view");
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
      user: users,
      clientId: clientProfiles.id,
      address: clientProfiles.address,
    })
    .from(users)
    .leftJoin(clientProfiles, eq(users.id, clientProfiles.userId))
    .where(conditions.length > 0 ? or(...conditions) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(200);

  return NextResponse.json({
    success: true,
    data: rows.map((r) => ({
      id: r.user.id,
      phone: r.user.phone,
      email: r.user.email,
      firstName: r.user.firstName,
      lastName: r.user.lastName,
      role: r.user.role,
      isActive: r.user.isActive,
      isVerified: r.user.isVerified,
      avatarUrl: r.user.avatarUrl,
      createdAt: r.user.createdAt.toISOString(),
      lastLoginAt: r.user.lastLoginAt?.toISOString() ?? null,
    })),
  });
}
