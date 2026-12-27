import { desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  commissionInvoices,
  commissionPaymentAttempts,
  requests,
  serviceContracts,
  specialistFirstCommissionRedemptions,
  specialistProfiles,
  users,
} from "@/db/schema";
import { withCallerUser } from "../../../_lib/slice";
import { issueCommissionInvoice } from "@/services/finance/commission-invoice-service";
import { startCommissionPayment } from "@/services/finance/commission-payment-service";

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
    if (!profile) return NextResponse.json({ success: true, data: [], outstanding: false, redemption: null }, { headers: privateHeaders });
    // Invoice rows joined with the contract's request title + customer name
    // so the history list never has to show ids to the specialist.
    const rows = await db.select({ invoice: commissionInvoices, requestTitle: requests.title, customerFirstName: users.firstName, customerLastName: users.lastName })
      .from(commissionInvoices)
      .leftJoin(serviceContracts, eq(serviceContracts.id, commissionInvoices.contractId))
      .leftJoin(requests, eq(requests.id, serviceContracts.requestId))
      .leftJoin(users, eq(users.id, serviceContracts.customerUserId))
      .where(eq(commissionInvoices.specialistId, profile.id))
      .orderBy(desc(commissionInvoices.issuedAt), desc(commissionInvoices.createdAt));
    const attempts = await db.select().from(commissionPaymentAttempts)
      .where(eq(commissionPaymentAttempts.specialistUserId, auth.callerUser.user.id));
    const attemptsByInvoice = new Map<string, typeof attempts>();
    for (const attempt of attempts) {
      const list = attemptsByInvoice.get(attempt.invoiceId) ?? [];
      list.push(attempt);
      attemptsByInvoice.set(attempt.invoiceId, list);
    }
    const outstanding = rows.some((row) => row.invoice.status === "issued" || row.invoice.status === "overdue");
    // First-contract-free benefit redemption (if any) — the one completed
    // contract that intentionally has NO invoice. Title/customer are joined
    // so the history can show it as «بدون کمیسیون» without internal ids.
    const [redemptionRow] = await db
      .select({
        contractId: specialistFirstCommissionRedemptions.contractId,
        finalAmountMinor: specialistFirstCommissionRedemptions.finalAmountMinor,
        currency: specialistFirstCommissionRedemptions.currency,
        redeemedAt: specialistFirstCommissionRedemptions.redeemedAt,
        requestTitle: requests.title,
        customerFirstName: users.firstName,
        customerLastName: users.lastName,
      })
      .from(specialistFirstCommissionRedemptions)
      .leftJoin(serviceContracts, eq(serviceContracts.id, specialistFirstCommissionRedemptions.contractId))
      .leftJoin(requests, eq(requests.id, serviceContracts.requestId))
      .leftJoin(users, eq(users.id, serviceContracts.customerUserId))
      .where(eq(specialistFirstCommissionRedemptions.specialistId, profile.id))
      .limit(1);
    const redemption = redemptionRow
      ? {
          contractId: redemptionRow.contractId,
          requestTitle: redemptionRow.requestTitle,
          customerName: `${redemptionRow.customerFirstName ?? ""} ${redemptionRow.customerLastName ?? ""}`.trim() || null,
          finalAmountMinor: redemptionRow.finalAmountMinor.toString(),
          currency: redemptionRow.currency,
          redeemedAt: redemptionRow.redeemedAt.toISOString(),
        }
      : null;
    return NextResponse.json({
      success: true,
      outstanding,
      locked: outstanding,
      redemption,
      data: rows.map((row) => ({
        ...serializeInvoice(row.invoice),
        requestTitle: row.requestTitle,
        customerName: `${row.customerFirstName ?? ""} ${row.customerLastName ?? ""}`.trim() || null,
        paidAt: row.invoice.paidAt?.toISOString() ?? null,
        voidedAt: row.invoice.voidedAt?.toISOString() ?? null,
        attempts: (attemptsByInvoice.get(row.invoice.id) ?? []).map((attempt) => ({
          id: attempt.id,
          provider: attempt.provider,
          amountMinor: attempt.amountMinor.toString(),
          currency: attempt.currency,
          status: attempt.status,
          createdAt: attempt.createdAt.toISOString(),
          succeededAt: attempt.succeededAt?.toISOString() ?? null,
        })),
      })),
    }, { headers: privateHeaders });
  });
}

export async function POST(req: NextRequest) {
  return withCallerUser(req, async (auth) => {
    if (auth.callerUser.user.role !== "specialist") {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    let body: { contractId?: unknown; invoiceId?: unknown; idempotencyKey?: unknown };
    try { body = await req.json(); }
    catch { return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 }); }

    // Marketplace v2: pay an issued commission invoice via Zibal. The
    // idempotency key makes retries safe — the same live attempt is reused,
    // and a fresh key after a failed attempt starts a new gateway session.
    const invoiceId = typeof body.invoiceId === "string" ? body.invoiceId.trim() : "";
    if (invoiceId) {
      const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
      if (!/^[A-Za-z0-9:_-]{8,220}$/.test(idempotencyKey)) {
        return NextResponse.json({ error: "VALIDATION_ERROR", message: "کلید یکتایی پرداخت نامعتبر است" }, { status: 400 });
      }
      const configuredSite = process.env.NEXT_PUBLIC_SITE_URL;
      const origin = configuredSite ? new URL(configuredSite).origin : new URL(req.url).origin;
      const result = await startCommissionPayment(
        { kind: "user", subject: auth.callerUser.user.id },
        invoiceId,
        idempotencyKey,
        `${origin}/api/payments/commission/callback`,
      );
      if (result.kind === "not_found") {
        return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      }
      if (result.kind === "not_payable") {
        return NextResponse.json({
          error: "INVOICE_NOT_PAYABLE",
          message: "این صورتحساب قابل پرداخت نیست",
          data: { invoiceStatus: result.invoiceStatus },
        }, { status: 409, headers: privateHeaders });
      }
      if (result.kind === "attempt_uncertain") {
        // The gateway never confirmed the outcome (timeout/lost response).
        // The attempt is preserved for reconciliation — the specialist must
        // NOT pay again until support resolves it, or a second charge could
        // be created for the same invoice.
        return NextResponse.json({
          error: "PAYMENT_UNCERTAIN",
          message: "نتیجه پرداخت نامشخص است و در حال بررسی است؛ تا تعیین تکلیف، پرداخت دیگری انجام ندهید. بدهی شما بدون تغییر باقی مانده است.",
          data: { attemptId: result.attemptId, errorCode: result.errorCode, redirectUrl: result.redirectUrl },
        }, { status: 409, headers: privateHeaders });
      }
      if (result.kind === "gateway_unavailable") {
        return NextResponse.json({
          error: "GATEWAY_UNAVAILABLE",
          message: "درگاه پرداخت در دسترس نیست؛ بدون تغییر وضعیت بدهی می‌توانید دوباره تلاش کنید",
          data: { attemptId: result.attemptId, errorCode: result.errorCode },
        }, { status: 502, headers: privateHeaders });
      }
      return NextResponse.json({
        success: true,
        kind: result.kind === "attempt_in_progress" ? "attempt_in_progress" : "payment_started",
        data: {
          attemptId: result.attemptId,
          provider: result.provider,
          redirectUrl: result.redirectUrl,
          amountMinor: result.amountMinor.toString(),
          currency: result.currency,
          ...(result.kind === "started" ? { reused: result.reused } : {}),
        },
      }, { headers: privateHeaders });
    }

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
