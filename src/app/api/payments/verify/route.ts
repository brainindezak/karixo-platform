import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { paymentGatewayService } from "@/services/payment/payment-service";
import { confirmPaymentForRequest, notifyPaymentConfirmed } from "../../_lib/payments";

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json();
    const paymentId = String(body.transactionId ?? body.paymentId ?? "");
    const gatewayRef = String(body.gatewayRef ?? "");

    if (!paymentId || !gatewayRef) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه تراکنش و ارجاع درگاه الزامی است" },
        { status: 400 }
      );
    }

    const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
    if (!payment) {
      return NextResponse.json({ error: "NOT_FOUND", message: "پرداخت یافت نشد" }, { status: 404 });
    }
    const verification = await paymentGatewayService.verifyPayment({
      gatewayRef, amount: Number(payment.amount),
    });
    if (!verification.success || verification.paidAmount !== Number(payment.amount)) {
      return NextResponse.json({ error: "PAYMENT_VERIFICATION_FAILED", message: "تطبیق پرداخت با درگاه ناموفق بود" }, { status: 409 });
    }
    const result = await confirmPaymentForRequest(auth.callerUser, paymentId, gatewayRef);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, message: result.message },
        { status: result.status }
      );
    }

    if (!result.idempotent && result.specialistUserId !== undefined) {
      // Fire-and-forget notifications (never block the confirm response).
      void notifyPaymentConfirmed({
        paymentId,
        customerUserId: auth.callerUser.user.id,
        specialistUserId: result.specialistUserId ?? null,
        requestId: result.requestId ?? "",
        requestTitle: result.requestTitle ?? "",
      });
    }

    return NextResponse.json({
      success: true,
      message: result.message,
      data: {
        transactionId: paymentId,
        gatewayRef,
        status: "paid",
        paidAt: new Date().toISOString(),
        idempotent: result.idempotent,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "PAYMENT_ERROR", message: "خطا در تایید پرداخت" },
      { status: 400 }
    );
  }
}
