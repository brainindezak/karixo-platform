import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { escrows } from "@/db/schema";
import { requireCallerUser } from "../../../_lib/slice";

// Escrow is now read from PostgreSQL (the source of truth). The mock escrow
// store is gone — a request with no escrow record returns data:null, which
// the UI already handles ("no escrow recorded for this request").

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ requestId: string }> }
) {
  const { requestId } = await params;
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const [escrow] = await db
    .select()
    .from(escrows)
    .where(eq(escrows.requestId, requestId))
    .limit(1);

  if (!escrow) {
    return NextResponse.json({
      success: true,
      data: null,
      message: "صندوق امانتی برای این درخواست ثبت نشده است",
    });
  }

  return NextResponse.json({
    success: true,
    data: {
      status: escrow.status,
      amount: Number(escrow.amount),
      commissionAmount: Number(escrow.commissionAmount),
      settlementAmount: Number(escrow.settlementAmount),
      updatedAt: escrow.updatedAt.toISOString(),
    },
  });
}
