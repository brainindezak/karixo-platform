import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { createPaymentForRequest } from "../../_lib/payments";

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json();
    const requestId = String(body.requestId ?? "");
    const idempotencyKey = req.headers.get("idempotency-key") || String(body.idempotencyKey ?? "");

    if (!requestId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه درخواست الزامی است" },
        { status: 400 }
      );
    }

    // Amount is NEVER accepted from the client — the server derives it from
    // the persisted accepted offer.
    const result = await createPaymentForRequest(auth.callerUser, requestId, idempotencyKey);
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
