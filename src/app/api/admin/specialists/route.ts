import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { users, specialistProfiles, verificationDocuments } from "@/db/schema";
import { requireStaffAccess } from "../../_lib/authorization";

// ─── KARIXO ADMIN SPECIALIST MANAGEMENT (final completion) ──────────────────
// GET /api/admin/specialists?status=…&search=…
// Real specialist registry from PostgreSQL (staff-only). Includes per-
// specialist verification document counts for the review workflow.

export async function GET(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.specialists.view");
  if (!staff.ok) return staff.res;

  const url = new URL(req.url);
  const status = url.searchParams.get("status") || "";
  const search = url.searchParams.get("search")?.trim() || "";

  const conditions = [];
  if (status && status !== "all") conditions.push(eq(specialistProfiles.verificationStatus, status as never));
  if (search) {
    conditions.push(
      sql`(${users.firstName} ilike ${`%${search}%`} or ${users.lastName} ilike ${`%${search}%`} or ${users.phone} ilike ${`%${search}%`})`
    );
  }

  const rows = await db
    .select({
      profile: specialistProfiles,
      firstName: users.firstName,
      lastName: users.lastName,
      phone: users.phone,
      avatarUrl: users.avatarUrl,
    })
    .from(specialistProfiles)
    .innerJoin(users, eq(specialistProfiles.userId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(specialistProfiles.createdAt))
    .limit(200);

  const profileIds = rows.map((r) => r.profile.id);
  const docRows = profileIds.length
    ? await db
        .select({
          specialistId: verificationDocuments.specialistId,
          documentType: verificationDocuments.documentType,
          status: verificationDocuments.status,
        })
        .from(verificationDocuments)
        .where(inArray(verificationDocuments.specialistId, profileIds))
    : [];
  const docsByProfile = new Map<string, typeof docRows>();
  for (const d of docRows) {
    const list = docsByProfile.get(d.specialistId) ?? [];
    list.push(d);
    docsByProfile.set(d.specialistId, list);
  }

  return NextResponse.json({
    success: true,
    data: rows.map((r) => {
      const docs = docsByProfile.get(r.profile.id) ?? [];
      return {
        id: r.profile.id,
        name: `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || "متخصص",
        phone: r.phone,
        avatarUrl: r.avatarUrl,
        bio: r.profile.bio,
        rating: Number(r.profile.rating),
        jobs: r.profile.completedJobs,
        verificationStatus: r.profile.verificationStatus,
        isAvailable: r.profile.isAvailable,
        skills: r.profile.skills,
        documents: docs.map((d) => ({ documentType: d.documentType, status: d.status })),
        createdAt: r.profile.createdAt.toISOString(),
      };
    }),
  });
}
