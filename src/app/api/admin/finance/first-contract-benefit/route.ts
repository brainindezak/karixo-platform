import { desc, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { firstContractCommissionPolicies } from "@/db/schema";
import { runWithRlsUserIdentity, withRlsUserTransaction } from "@/db/rls-identity";
import { requireStaffAccess } from "../../../_lib/authorization";
import { requireRecentStepUp } from "../../../_lib/step-up";
import { appendFinancialAudit } from "@/services/finance/ledger-service";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.finance.manage");
  if (!staff.ok) return staff.res;
  const rows = await runWithRlsUserIdentity({ kind: "user", subject: staff.ctx.user.id }, () =>
    db.select().from(firstContractCommissionPolicies)
      .orderBy(desc(firstContractCommissionPolicies.version)).limit(200));
  return NextResponse.json({ success: true, data: rows.map((row) => ({
    version: row.version,
    name: row.name,
    enabled: row.enabled,
    effectiveFrom: row.effectiveFrom.toISOString(),
    effectiveUntil: row.effectiveUntil?.toISOString() ?? null,
    changeReason: row.changeReason,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  })) }, { headers: privateHeaders });
}

export async function POST(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.finance.manage");
  if (!staff.ok) return staff.res;
  if (staff.ctx.user.role !== "super_admin") {
    return NextResponse.json({ error: "FORBIDDEN", message: "تنظیم معافیت فقط در اختیار Super Admin است" }, { status: 403 });
  }
  const stepUp = await requireRecentStepUp(req, staff.ctx.user.id);
  if (!stepUp.ok) return stepUp.res;

  let body: Record<string, unknown>;
  try {
    const value = await req.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid");
    body = value as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "بدنهٔ درخواست نامعتبر است" }, { status: 400 });
  }
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 200) : "";
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
  const enabled = body.enabled;
  const effectiveFrom = body.effectiveFrom == null || body.effectiveFrom === ""
    ? new Date(Date.now() + 60_000) : new Date(String(body.effectiveFrom));
  const effectiveUntil = body.effectiveUntil == null || body.effectiveUntil === ""
    ? null : new Date(String(body.effectiveUntil));
  if (!name || reason.length < 10 || typeof enabled !== "boolean" || Number.isNaN(effectiveFrom.getTime()) ||
      effectiveFrom.getTime() < Date.now() + 60_000 || (effectiveUntil &&
        (Number.isNaN(effectiveUntil.getTime()) || effectiveUntil.getTime() <= effectiveFrom.getTime()))) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "نام، دلیل، وضعیت یا بازهٔ زمانی معتبر نیست؛ تغییرات فقط برای زمان آینده ثبت می‌شوند" }, { status: 400 });
  }

  const created = await withRlsUserTransaction(db, { kind: "user", subject: staff.ctx.user.id }, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('karixo_first_contract_policy_version',0))`);
    const [latest] = await tx.select({ version: firstContractCommissionPolicies.version })
      .from(firstContractCommissionPolicies).orderBy(desc(firstContractCommissionPolicies.version)).limit(1);
    const version = (latest?.version ?? 0) + 1;
    const [row] = await tx.insert(firstContractCommissionPolicies).values({
      version, name, enabled, effectiveFrom, effectiveUntil, changeReason: reason, createdBy: staff.ctx.user.id,
    }).returning();
    await appendFinancialAudit(tx, {
      actorId: staff.ctx.user.id,
      actorRole: staff.ctx.user.role,
      action: "first_contract_commission_policy_published",
      entityType: "first_contract_commission_policy",
      entityId: String(row.version),
      afterState: { version: row.version, name, enabled, effectiveFrom: effectiveFrom.toISOString(),
        effectiveUntil: effectiveUntil?.toISOString() ?? null, reason },
      reason,
    });
    return row;
  });
  return NextResponse.json({ success: true, message: "نسخهٔ جدید ثبت شد؛ تاریخچه و snapshot قراردادهای قبلی تغییر نمی‌کنند.",
    data: { version: created.version, effectiveFrom: created.effectiveFrom.toISOString() } },
  { status: 201, headers: privateHeaders });
}
