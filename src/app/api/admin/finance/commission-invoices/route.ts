import { desc } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import { commissionInvoices } from "@/db/schema";
import { requireStaffAccess } from "../../../_lib/authorization";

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
