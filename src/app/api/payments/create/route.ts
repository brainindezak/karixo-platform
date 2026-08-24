import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { createPaymentForRequest } from "../../_lib/payments";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  // Rate limit: 10 payment creations per hour per user
  const rateLimitResponse = await enforceRateLimit(
    req,
    "payment:create",
    RATE_LIMITS.paymentCreate,
    auth.callerUser.user.id
  );
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const body = await req.json();
    const requestId = String(body.requestId ?? "");

    if (!requestId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه درخواست الزامی است" },
        { status: 400 }
      );
    }

    // Amount is NEVER accepted from the client — the server derives it from
    // the persisted accepted offer.
    const result = await createPaymentForRequest(auth.callerUser, requestId);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, message: result.message },
        { status: result.status }
      );
    }

    return NextResponse.json({
      success: true,
      message: "پرداخت ایجاد شد",
      data: {
        transaction: result.payment,
        gatewayUrl: result.gatewayUrl,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "PAYMENT_ERROR", message: "خطا در ایجاد پرداخت" },
      { status: 400 }
    );
  }
}
