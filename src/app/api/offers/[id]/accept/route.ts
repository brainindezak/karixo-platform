import { NextRequest, NextResponse } from "next/server";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  return NextResponse.json({
    success: true,
    message: "پیشنهاد پذیرفته شد. برای ادامه، پرداخت را انجام دهید.",
    data: {
      offerId: id,
      status: "accepted",
      nextStep: "payment",
    },
  });
}
