import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { commissionInvoices, specialistProfiles } from "@/db/schema";
import { withCallerUser } from "../../../_lib/slice";
import { issueCommissionInvoice } from "@/services/finance/commission-invoice-service";

const privateHeaders = { "Cache-Control": "private, no-store" };

function serializeInvoice(row: typeof commissionInvoices.$inferSelect) {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    contractId: row.contractId,
    amountVersionId: row.amountVersionId,
    specialistId: row.specialistId,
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
  };
}

export async function GET(req: NextRequest) {
  return withCallerUser(req, async (auth) => {
    if (auth.callerUser.user.role !== "specialist") {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    const [profile] = await db.select({ id: specialistProfiles.id }).from(specialistProfiles)
      .where(eq(specialistProfiles.userId, auth.callerUser.user.id)).limit(1);
    if (!profile) return NextResponse.json({ success: true, data: [] }, { headers: privateHeaders });
    const rows = await db.select().from(commissionInvoices)
      .where(eq(commissionInvoices.specialistId, profile.id));
    return NextResponse.json({ success: true, data: rows.map(serializeInvoice) }, { headers: privateHeaders });
  });
}

export async function POST(req: NextRequest) {
  return withCallerUser(req, async (auth) => {
    if (auth.callerUser.user.role !== "specialist") {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    let body: { contractId?: unknown };
    try { body = await req.json(); }
    catch { return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 }); }
    const contractId = typeof body.contractId === "string" ? body.contractId.trim() : "";
    if (!contractId || contractId.length > 180) {
      return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    }
    const result = await issueCommissionInvoice({ kind: "user", subject: auth.callerUser.user.id }, contractId);
    if (result.kind === "not_found" || result.kind === "not_specialist") {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    if (result.kind === "pending_or_disputed") {
      return NextResponse.json({ error: "AMOUNT_NOT_SETTLED", message: "مبلغ نهایی هنوز مورد توافق دوطرفه نیست یا در اختلاف است" }, { status: 409 });
    }
    if (result.kind === "already_invoiced") {
      return NextResponse.json({ error: "INVOICE_ALREADY_ISSUED", message: "برای این قرارداد صورتحساب صادر شده است؛ اصلاح فقط با ثبت مالی مستند ممکن است" }, { status: 409 });
    }
    if (result.kind === "not_eligible") {
      return NextResponse.json({ error: result.reason, message: "شرایط صدور صورتحساب مستقل کمیسیون احراز نشد" }, { status: 409 });
    }
    if (result.kind === "exempt") {
      return NextResponse.json({
        success: true,
        kind: "first_contract_commission_exempt",
        message: "این قرارداد طبق سهمیهٔ نسخه‌دار اولین قرارداد واجدشرایط از کمیسیون متخصص معاف است؛ صورتحساب یا پرداختی ایجاد نشده است.",
        data: { policyVersion: result.policyVersion, finalAmountMinor: result.finalAmountMinor.toString(), currency: result.currency },
      }, { headers: privateHeaders });
    }
    return NextResponse.json({
      success: true,
      idempotent: result.kind === "existing",
      data: serializeInvoice(result.invoice),
    }, { status: result.kind === "created" ? 201 : 200, headers: privateHeaders });
  });
}
