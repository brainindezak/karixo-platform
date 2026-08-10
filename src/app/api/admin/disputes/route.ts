import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { disputes, requests, users } from "@/db/schema";
import { requireStaffAccess } from "../../_lib/authorization";

// ─── KARIXO ADMIN DISPUTES (final completion) ───────────────────────────────
// GET /api/admin/disputes — real dispute list from PostgreSQL (staff-only).
// Honest empty state when no disputes exist yet.

export async function GET(req: NextRequest) {
  const staff = await requireStaffAccess(req, "disputes.manage");
  if (!staff.ok) return staff.res;

  const rows = await db
    .select({
      dispute: disputes,
      requestTitle: requests.title,
      filerFirstName: users.firstName,
      filerLastName: users.lastName,
    })
    .from(disputes)
    .leftJoin(requests, eq(disputes.requestId, requests.id))
    .leftJoin(users, eq(disputes.filedById, users.id))
    .orderBy(desc(disputes.createdAt))
    .limit(100);

  return NextResponse.json({
    success: true,
    data: rows.map((r) => ({
      id: r.dispute.id,
      requestId: r.dispute.requestId,
      requestTitle: r.requestTitle,
      filedById: r.dispute.filedById,
      filedByName:
        `${r.filerFirstName ?? ""} ${r.filerLastName ?? ""}`.trim() || null,
      filedByRole: r.dispute.filedByRole,
      reason: r.dispute.reason,
      description: r.dispute.description,
      status: r.dispute.status,
      resolution: r.dispute.resolution,
      createdAt: r.dispute.createdAt.toISOString(),
      updatedAt: r.dispute.updatedAt.toISOString(),
    })),
  });
}
