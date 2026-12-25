import { desc } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import { commissionInvoices } from "@/db/schema";
import { requireStaffAccess } from "../../../_lib/authorization";
import { requireRecentStepUp } from "../../../_lib/step-up";
import { voidCommissionInvoice } from "@/services/finance/commission-payment-service";

export async function GET(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.finance.manage");
  if (!staff.ok) return staff.res;
  const rows = await runWithRlsUserIdentity({ kind: "user", subject: staff.ctx.user.id }, () =>
    db.select().from(commissionInvoices)
      .orderBy(desc(commissionInvoices.issuedAt)).limit(500));
  return NextResponse.json({
    success: true,
    data: rows.map((row) => ({
      id: row.id,
      invoiceNumber: row.invoiceNumber,
      contractId: row.contractId,
      amountVersionId: row.amountVersionId,
      specialistId: row.specialistId,
      specialistUserId: row.specialistUserId,
      feePolicyId: row.feePolicyId,
      feePolicyVersion: row.feePolicyVersion,
      feeType: row.feeType,
      feeValue: Number(row.feeValue),
      serviceAmountMinor: row.serviceAmountMinor.toString(),
      visitFeeMinor: row.visitFeeMinor.toString(),
      commissionBaseMinor: row.commissionBaseMinor.toString(),
      amountMinor: row.amountMinor.toString(),
      currency: row.currency,
      issuedAt: row.issuedAt.toISOString(),
      dueAt: row.dueAt.toISOString(),
      graceUntil: row.graceUntil?.toISOString() ?? null,
      status: row.status,
    })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

// Administrative void of an unpaid commission invoice. Super-admin only with
// a recent step-up (mirrors fee-policy publication): voiding money records
// requires an audited reason, and restoring the first-project quota is an
// explicit opt-in. Paid invoices can never be voided here.
export async function POST(req: NextRequest) {
  const staff = await requireStaffAccess(req, "admin.finance.manage");
  if (!staff.ok) return staff.res;
  if (staff.ctx.user.role !== "super_admin") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const stepUp = await requireRecentStepUp(req, staff.ctx.user.id);
  if (!stepUp.ok) return stepUp.res;

  let body: { invoiceId?: unknown; reason?: unknown; restoreQuota?: unknown };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 }); }
  const invoiceId = typeof body.invoiceId === "string" ? body.invoiceId.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!invoiceId || reason.length < 10 || reason.length > 1000) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "شناسه صورتحساب و دلیل ابطال (حداقل ۱۰ نویسه) الزامی است" }, { status: 400 });
  }
  const result = await voidCommissionInvoice(
    { kind: "user", subject: staff.ctx.user.id },
    staff.ctx.user.role,
    invoiceId,
    reason,
    body.restoreQuota === true,
  );
  if (result.kind === "not_found") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (result.kind === "not_voidable") {
    return NextResponse.json({
      error: "INVOICE_NOT_VOIDABLE",
      message: "فقط صورتحساب‌های صادرشده یا معوق قابل ابطال هستند",
      data: { invoiceStatus: result.invoiceStatus },
    }, { status: 409 });
  }
  return NextResponse.json({ success: true, data: { invoiceId, quotaRestored: result.quotaRestored } });
}
