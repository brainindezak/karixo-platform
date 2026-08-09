import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const { transactionId, gatewayRef } = await req.json();

    // Mock: always succeed
    return NextResponse.json({
      success: true,
      message: "پرداخت با موفقیت تایید شد. اطلاعات تماس متخصص اکنون قابل مشاهده است.",
      data: {
        transactionId,
        gatewayRef,
        status: "paid",
        paidAt: new Date().toISOString(),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "PAYMENT_ERROR", message: "خطا در تایید پرداخت" },
      { status: 400 }
    );
  }
}
