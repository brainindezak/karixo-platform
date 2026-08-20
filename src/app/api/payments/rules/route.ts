import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    success: true,
    data: {
      currency: "TOMAN",
      commissionPercentage: 10,
      customerFeePercentage: 0,
      prePaymentPercentage: 100,
      minimumTransactionAmount: 50000,
      maximumTransactionAmount: 100000000,
      settlementDelayHours: 24,
      paymentMode: "full",
    },
  });
}
