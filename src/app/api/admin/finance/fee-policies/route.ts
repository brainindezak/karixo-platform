import { NextRequest, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { feePolicies } from "@/db/schema";
import { requireStaffAccess } from "../../../_lib/authorization";
import { requireRecentStepUp } from "../../../_lib/step-up";
import { writeFinancialAudit } from "@/services/finance/ledger-service";
import { PLATFORM_CURRENCY } from "@/core/finance/money";

export async function GET(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.finance.manage");
  if (!staff.ok) return staff.res;

  const rows = await db.select().from(feePolicies).orderBy(desc(feePolicies.version));
  return NextResponse.json({
    success: true,
    data: rows.map((r) => ({
      id: r.id,
      version: r.version,
      name: r.name,
      customerFeeType: r.customerFeeType,
      customerFeeValue: Number(r.customerFeeValue),
      specialistFeeType: r.specialistFeeType,
      specialistFeeValue: Number(r.specialistFeeValue),
      currency: r.currency,
      isActive: r.isActive,
      effectiveFrom: r.effectiveFrom.toISOString(),
      effectiveUntil: r.effectiveUntil?.toISOString() ?? null,
    })),
  });
}

/** New versions only — existing rows are never updated (non-retroactive). */
export async function POST(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.finance.manage");
  if (!staff.ok) return staff.res;
  const stepUp = await requireRecentStepUp(req, staff.ctx.user.id);
  if (!stepUp.ok) return stepUp.res;

  let body: {
    name?: string;
    customerFeeValue?: number;
    specialistFeeValue?: number;
    customerFeeType?: string;
    specialistFeeType?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "بدنه نامعتبر است" }, { status: 400 });
  }

  const specialistFeeValue = Number(body.specialistFeeValue);
  const customerFeeValue = Number(body.customerFeeValue ?? 0);
  if (!Number.isFinite(specialistFeeValue) || specialistFeeValue < 0 || specialistFeeValue > 100) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "نرخ کارمزد متخصص نامعتبر است" }, { status: 400 });
  }

  const existing = await db.select({ version: feePolicies.version }).from(feePolicies);
  const nextVersion = existing.reduce((m, r) => Math.max(m, r.version), 0) + 1;
  const id = `fee_policy_v${nextVersion}`;

  const [row] = await db
    .insert(feePolicies)
    .values({
      id,
      version: nextVersion,
      name: String(body.name ?? `سیاست کارمزد نسخه ${nextVersion}`).slice(0, 200),
      customerFeeType: body.customerFeeType === "fixed" ? "fixed" : "percentage",
      customerFeeValue: customerFeeValue.toFixed(2),
      specialistFeeType: body.specialistFeeType === "fixed" ? "fixed" : "percentage",
      specialistFeeValue: specialistFeeValue.toFixed(2),
      currency: PLATFORM_CURRENCY,
      isActive: true,
      createdBy: staff.ctx.user.id,
    })
    .returning();

  await writeFinancialAudit({
    actorId: staff.ctx.user.id,
    actorRole: staff.ctx.user.role,
    action: "fee_policy_created",
    entityType: "fee_policy",
    entityId: row.id,
    afterState: { version: nextVersion, specialistFeeValue, customerFeeValue },
    reason: "new_version_only",
  });

  return NextResponse.json({
    success: true,
    message: "نسخه جدید سیاست کارمزد ثبت شد. قراردادهای قبلی تغییر نمی‌کنند.",
    data: { id: row.id, version: row.version },
  });
}
