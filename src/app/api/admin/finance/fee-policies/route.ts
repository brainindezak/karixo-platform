import { desc, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { categories, feePolicies, services, specialistProfiles } from "@/db/schema";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import { requireStaffAccess } from "../../../_lib/authorization";
import { requireRecentStepUp } from "../../../_lib/step-up";
import { appendFinancialAudit } from "@/services/finance/ledger-service";
import { PLATFORM_CURRENCY } from "@/core/finance/money";
import { PLATFORM_MAX_TRANSACTION_AMOUNT } from "@/core/finance/platformRates";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.finance.manage");
  if (!staff.ok) return staff.res;
  const rows = await db.select().from(feePolicies).orderBy(desc(feePolicies.version), desc(feePolicies.priority)).limit(500);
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
      categoryId: r.categoryId,
      serviceId: r.serviceId,
      specialistId: r.specialistId,
      priority: r.priority,
      changeReason: r.changeReason,
      commissionInvoiceDueHours: r.commissionInvoiceDueHours,
      commissionGraceHours: r.commissionGraceHours,
      visitFeeCommissionable: r.visitFeeCommissionable,
      createdBy: r.createdBy,
      createdAt: r.createdAt.toISOString(),
    })),
  }, { headers: privateHeaders });
}

/** Publish an append-only version. Existing rows and contract snapshots never update. */
export async function POST(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.finance.manage");
  if (!staff.ok) return staff.res;
  if (staff.ctx.user.role !== "super_admin") {
    return NextResponse.json({ error: "FORBIDDEN", message: "تنظیم سیاست کمیسیون فقط در اختیار مدیر ارشد است" }, { status: 403 });
  }
  const stepUp = await requireRecentStepUp(req, staff.ctx.user.id);
  if (!stepUp.ok) return stepUp.res;

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "VALIDATION_ERROR", message: "بدنه نامعتبر است" }, { status: 400 }); }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 200) : "";
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
  const feeType = body.specialistFeeType === "fixed" ? "fixed" : body.specialistFeeType === "percentage" ? "percentage" : null;
  const feeValue = typeof body.specialistFeeValue === "number" ? body.specialistFeeValue : Number(body.specialistFeeValue);
  const scopeIds = {
    categoryId: typeof body.categoryId === "string" && body.categoryId.trim() ? body.categoryId.trim() : null,
    serviceId: typeof body.serviceId === "string" && body.serviceId.trim() ? body.serviceId.trim() : null,
    specialistId: typeof body.specialistId === "string" && body.specialistId.trim() ? body.specialistId.trim() : null,
  };
  const scopeCount = Object.values(scopeIds).filter(Boolean).length;
  const priority = body.priority == null ? 0 : Number(body.priority);
  const dueHours = body.commissionInvoiceDueHours == null ? 48 : Number(body.commissionInvoiceDueHours);
  const graceHours = body.commissionGraceHours == null ? null : Number(body.commissionGraceHours);
  const visitFeeCommissionable = body.visitFeeCommissionable === true;
  const effectiveFrom = body.effectiveFrom == null ? new Date() : new Date(String(body.effectiveFrom));
  const effectiveUntil = body.effectiveUntil == null || body.effectiveUntil === "" ? null : new Date(String(body.effectiveUntil));
  const customerFeeValue = Number(body.customerFeeValue ?? 0);

  const feeMaximum = feeType === "fixed" ? PLATFORM_MAX_TRANSACTION_AMOUNT : 100;
  if (!name || reason.length < 10 || !feeType || !Number.isFinite(feeValue) || feeValue < 0 || feeValue > feeMaximum ||
      !Number.isSafeInteger(priority) || priority < -1000 || priority > 1000 ||
      !Number.isSafeInteger(dueHours) || dueHours < 1 || dueHours > 720 ||
      (graceHours !== null && (!Number.isSafeInteger(graceHours) || graceHours < 0 || graceHours > 720)) ||
      Number.isNaN(effectiveFrom.getTime()) || (effectiveUntil && Number.isNaN(effectiveUntil.getTime())) ||
      (effectiveUntil && effectiveUntil.getTime() <= effectiveFrom.getTime()) ||
      (scopeCount > 1 && scopeIds.specialistId !== null) ||
      !Number.isFinite(customerFeeValue) || customerFeeValue !== 0 ||
      (body.customerFeeType != null && body.customerFeeType !== "percentage")) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "دامنه، نرخ، دلیل یا بازهٔ سیاست نامعتبر است؛ کارمزد مشتری باید صفر باشد" }, { status: 400 });
  }

  if (scopeIds.categoryId) {
    const [category] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, scopeIds.categoryId)).limit(1);
    if (!category) return NextResponse.json({ error: "VALIDATION_ERROR", message: "دسته‌بندی پیدا نشد" }, { status: 400 });
  }
  if (scopeIds.serviceId) {
    const [service] = await db.select({ id: services.id, categoryId: services.categoryId }).from(services).where(eq(services.id, scopeIds.serviceId)).limit(1);
    if (!service || (scopeIds.categoryId && service.categoryId !== scopeIds.categoryId)) {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "خدمت با دسته‌بندی انتخاب‌شده سازگار نیست" }, { status: 400 });
    }
  }
  if (scopeIds.specialistId) {
    const [specialist] = await db.select({ id: specialistProfiles.id }).from(specialistProfiles).where(eq(specialistProfiles.id, scopeIds.specialistId)).limit(1);
    if (!specialist) return NextResponse.json({ error: "VALIDATION_ERROR", message: "متخصص پیدا نشد" }, { status: 400 });
  }

  const created = await runWithRlsUserIdentity({ kind: "user", subject: staff.ctx.user.id }, () => db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('karixo_fee_policy_version'))`);
    const [maxVersion] = await tx.select({ version: sql<number>`coalesce(max(${feePolicies.version}), 0)` }).from(feePolicies);
    const version = Number(maxVersion?.version ?? 0) + 1;
    const id = `fee_policy_v${version}`;
    const [row] = await tx.insert(feePolicies).values({
      id,
      version,
      name,
      customerFeeType: "percentage",
      customerFeeValue: "0.00",
      specialistFeeType: feeType,
      specialistFeeValue: feeValue.toFixed(2),
      minFee: "0.00",
      maxFee: null,
      ...scopeIds,
      priority,
      changeReason: reason,
      commissionInvoiceDueHours: dueHours,
      commissionGraceHours: graceHours,
      visitFeeCommissionable,
      currency: PLATFORM_CURRENCY,
      effectiveFrom,
      effectiveUntil,
      isActive: true,
      createdBy: staff.ctx.user.id,
    }).returning();
    await appendFinancialAudit(tx, {
      actorId: staff.ctx.user.id,
      actorRole: staff.ctx.user.role,
      action: "commission_policy_published",
      entityType: "fee_policy",
      entityId: row.id,
      afterState: {
        version: row.version,
        name: row.name,
        specialistFeeType: row.specialistFeeType,
        specialistFeeValue: row.specialistFeeValue,
        scopeIds,
        priority,
        effectiveFrom: effectiveFrom.toISOString(),
        effectiveUntil: effectiveUntil?.toISOString() ?? null,
        reason,
      },
      reason,
    });
    return row;
  }));
  return NextResponse.json({
    success: true,
    message: "نسخهٔ جدید سیاست ثبت شد؛ قراردادهای موجود بدون تغییر می‌مانند",
    data: { id: created.id, version: created.version },
  }, { headers: privateHeaders });
}
