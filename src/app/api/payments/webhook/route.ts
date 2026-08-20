import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { paymentGatewayService } from "@/services/payment/payment-service";
import { confirmPaymentForRequest } from "../../_lib/payments";
import { writeFinancialAudit } from "@/services/finance/ledger-service";
import { PLATFORM_CURRENCY } from "@/core/finance/money";

/**
 * Provider webhook. Authenticity is delegated to PaymentProvider.parseCallback
 * (signature_invalid on failure). Duplicate deliveries are harmless because
 * confirmPaymentForRequest is idempotent on gateway_ref / paid status.
 */
export async function POST(req: NextRequest) {
  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "INVALID_PAYLOAD", message: "بدنه وب‌هوک نامعتبر است" }, { status: 400 });
  }

  const parsed = await paymentGatewayService.handleCallback(payload);
  if (parsed.errorCode === "signature_invalid") {
    return NextResponse.json({ error: "SIGNATURE_INVALID", message: "امضای وب‌هوک نامعتبر است" }, { status: 401 });
  }
  if (!parsed.gatewayRef) {
    return NextResponse.json({ error: "UNKNOWN_REF", message: "شناسه درگاه یافت نشد" }, { status: 400 });
  }

  const [payment] = await db.select().from(payments).where(eq(payments.gatewayRef, parsed.gatewayRef)).limit(1);
  if (!payment) {
    return NextResponse.json({ error: "NOT_FOUND", message: "پرداخت متناظر یافت نشد" }, { status: 404 });
  }

  if (!parsed.success) {
    if (payment.status === "created" || payment.status === "payment_pending") {
      await db.update(payments).set({ status: "failed", updatedAt: new Date() }).where(eq(payments.id, payment.id));
    }
    return NextResponse.json({ success: true, data: { status: "failed", idempotent: true } });
  }

  const result = await confirmPaymentForRequest(
    {
      caller: { id: payment.userId, role: "client" },
      user: { id: payment.userId, role: "client" } as never,
    },
    payment.id,
    parsed.gatewayRef,
    {
      paidAmount: parsed.paidAmount,
      currency: PLATFORM_CURRENCY,
    }
  );

  if (!result.ok) {
    await writeFinancialAudit({
      actorId: payment.userId,
      action: "webhook_rejected",
      entityType: "payment",
      entityId: payment.id,
      reason: result.error,
      metadata: { gatewayRef: parsed.gatewayRef },
    });
    return NextResponse.json({ error: result.error, message: result.message }, { status: result.status });
  }

  return NextResponse.json({
    success: true,
    data: { status: "paid", idempotent: result.idempotent, paymentId: payment.id },
  });
}
