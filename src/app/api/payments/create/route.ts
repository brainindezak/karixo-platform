import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const { requestId, amount } = await req.json();

    const transaction = {
      id: `txn_${Date.now()}`,
      requestId,
      amount,
      commissionAmount: Math.round(amount * 0.1),
      settlementAmount: Math.round(amount * 0.9),
      type: "payment",
      method: "online_gateway",
      status: "created",
      createdAt: new Date().toISOString(),
    };

    return NextResponse.json({
      success: true,
      message: "پرداخت ایجاد شد",
      data: {
        transaction,
        gatewayUrl: `/payment-gateway?txn=${transaction.id}&amount=${amount}`,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "PAYMENT_ERROR", message: "خطا در ایجاد پرداخت" },
      { status: 400 }
    );
  }
}
