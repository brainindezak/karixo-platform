import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { confirmPaymentForRequest, notifyPaymentConfirmed } from "../../_lib/payments";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  // Rate limit: 10 payment verifications per hour per user
  const rateLimitResponse = await enforceRateLimit(
    req,
    "payment:verify",
    RATE_LIMITS.paymentVerify,
    auth.callerUser.user.id
  );
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const body = await req.json();
    const paymentId = String(body.transactionId ?? body.paymentId ?? "");
    const gatewayRef = String(body.gatewayRef ?? `GW_${Date.now()}`);

    if (!paymentId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه تراکنش الزامی است" },
        { status: 400 }
      );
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
        actorUserId: auth.callerUser.user.id,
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
