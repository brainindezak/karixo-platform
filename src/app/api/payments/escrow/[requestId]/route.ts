import { NextRequest, NextResponse } from "next/server";
import type { EscrowStatus } from "@/core/workflows/escrowStateMachine";

interface EscrowRecord {
  status: EscrowStatus;
  amount: number;
  commissionAmount: number;
  settlementAmount: number;
  updatedAt: string;
}

const MOCK_ESCROW: Record<string, EscrowRecord> = {
  req_001: {
    status: "held_in_escrow",
    amount: 350000,
    commissionAmount: 35000,
    settlementAmount: 315000,
    updatedAt: new Date(Date.now() - 3600000).toISOString(),
  },
  req_003: {
    status: "paid",
    amount: 950000,
    commissionAmount: 95000,
    settlementAmount: 855000,
    updatedAt: new Date(Date.now() - 172800000).toISOString(),
  },
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ requestId: string }> }
) {
  const { requestId } = await params;
  const escrow = MOCK_ESCROW[requestId];

  if (!escrow) {
    return NextResponse.json({
      success: true,
      data: null,
      message: "صندوق امانتی برای این درخواست ثبت نشده است",
    });
  }

  return NextResponse.json({ success: true, data: escrow });
}
