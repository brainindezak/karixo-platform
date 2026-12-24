import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { specialistServiceQualifications } from "@/db/schema";
import { withStaffAccess } from "../../../../_lib/authorization";
import { logActivity } from "../../../../_lib/activity";
import { isUuid } from "@/core/validation/identifiers";
import { evaluateQualificationForSpecialist } from "@/core/trust/qualification-db";

// ─── ADMIN: CONTROLLED AUTOMATIC RE-EVALUATION ──────────────────────────────
// POST /api/admin/qualifications/[id]/reevaluate
//
// Runs the CENTRAL deterministic evaluator for one engine-managed row on
// demand (e.g. after evidence was corrected out-of-band). Admin-decided
// rows are authoritative human decisions and are refused with 409 — a
// controlled re-evaluation must never rewrite them.

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withStaffAccess(req, "admin.specialists.verify", async (staff) => {
    const { id } = await params;
    if (!isUuid(id)) {
      return NextResponse.json({ error: "NOT_FOUND", message: "تاییدیه یافت نشد" }, { status: 404 });
    }

    const [row] = await db
      .select({
        specialistId: specialistServiceQualifications.specialistId,
        serviceId: specialistServiceQualifications.serviceId,
        decisionSource: specialistServiceQualifications.decisionSource,
      })
      .from(specialistServiceQualifications)
      .where(eq(specialistServiceQualifications.id, id))
      .limit(1);
    if (!row) {
      return NextResponse.json({ error: "NOT_FOUND", message: "تاییدیه یافت نشد" }, { status: 404 });
    }
    if (row.decisionSource === "admin") {
      return NextResponse.json(
        {
          error: "ADMIN_DECISION_LOCKED",
          message: "این تاییدیه تصمیم انسانی است و با ارزیابی خودکار تغییر نمی‌کند؛ برای تغییر آن از تصمیم‌گیری دستی استفاده کنید",
        },
        { status: 409 }
      );
    }

    try {
      const evaluation = await evaluateQualificationForSpecialist(db, row.specialistId, row.serviceId);
      await logActivity({
        userId: staff.ctx.user.id,
        action: "qualification_reevaluated",
        entityType: "specialist_service_qualification",
        entityId: id,
        metadata: {
          serviceId: row.serviceId,
          status: evaluation.status,
          reasonCode: evaluation.reasonCode,
          decisionSource: evaluation.decisionSource,
          changed: evaluation.changed,
        },
      });
      return NextResponse.json({
        success: true,
        data: {
          id,
          status: evaluation.status,
          path: evaluation.path,
          decisionSource: evaluation.decisionSource,
          reasonCode: evaluation.reasonCode,
          evaluatedAt: evaluation.evaluatedAt?.toISOString() ?? null,
          changed: evaluation.changed,
        },
      });
    } catch {
      return NextResponse.json(
        { error: "INTERNAL_ERROR", message: "ارزیابی مجدد انجام نشد؛ وضعیت تاییدیه تغییر نکرده است" },
        { status: 500 }
      );
    }
  });
}
