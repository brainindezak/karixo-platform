import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { reports, users } from "@/db/schema";
import { requireStaffAccess } from "../../_lib/authorization";

// ─── KARIXO ADMIN REPORTS LIST ─────────────────────────────────────────────
// GET /api/admin/reports — report list from PostgreSQL (staff-only).
// Requires "admin.users.view" permission (moderator/support/admin/super_admin).

export async function GET(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.users.view");
  if (!staff.ok) return staff.res;

  const url = new URL(req.url);
  const status = url.searchParams.get("status");

  const conditions = [];
  if (status && status !== "all") {
    conditions.push(eq(reports.status, status as never));
  }

  const { and } = await import("drizzle-orm");

  const rows = await db
    .select({
      report: reports,
      reporterFirstName: users.firstName,
      reporterLastName: users.lastName,
      reporterPhone: users.phone,
    })
    .from(reports)
    .leftJoin(users, eq(reports.reporterId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(reports.createdAt))
    .limit(200);

  // Resolve reported user names
  const enriched = await Promise.all(
    rows.map(async (r) => {
      let reportedUserName: string | null = null;
      if (r.report.reportedUserId) {
        const [reported] = await db
          .select({ firstName: users.firstName, lastName: users.lastName })
          .from(users)
          .where(eq(users.id, r.report.reportedUserId))
          .limit(1);
        if (reported) {
          reportedUserName =
            `${reported.firstName ?? ""} ${reported.lastName ?? ""}`.trim() || null;
        }
      }
      return {
        id: r.report.id,
        reporterId: r.report.reporterId,
        reporterName:
          `${r.reporterFirstName ?? ""} ${r.reporterLastName ?? ""}`.trim() || null,
        reporterPhone: r.reporterPhone,
        entityType: r.report.entityType,
        entityId: r.report.entityId,
        reportedUserId: r.report.reportedUserId,
        reportedUserName,
        category: r.report.category,
        description: r.report.description,
        evidence: r.report.evidence,
        status: r.report.status,
        reviewedBy: r.report.reviewedBy,
        reviewNote: r.report.reviewNote,
        reviewedAt: r.report.reviewedAt?.toISOString() ?? null,
        createdAt: r.report.createdAt.toISOString(),
      };
    })
  );

  return NextResponse.json({
    success: true,
    data: enriched,
  });
}
