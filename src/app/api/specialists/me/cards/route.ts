import { NextRequest, NextResponse } from "next/server";
import { withCallerUser } from "../../../_lib/slice";

// Retired with the direct-payment model (mission 3): Karixo never holds the
// service fee, so specialists no longer register payout bank cards. The
// route stays as an explicit 410 (like specialist withdrawal creation) so
// stale clients get a Persian explanation instead of a 404. Historical
// card rows remain in the database for legacy settlement records; staff
// finance keeps reading them through its own audited paths. The handler
// still binds the verified session identity like every other specialist
// self API — it just never reads or writes state.
const RETIRED = () =>
  NextResponse.json(
    {
      error: "BANK_CARDS_RETIRED",
      message:
        "ثبت کارت بانکی برای متخصصان حذف شده است؛ مبلغ خدمت مستقیماً از مشتری دریافت می‌شود و کمیسیون جداگانه صورتحساب می‌شود.",
    },
    { status: 410, headers: { "Cache-Control": "private, no-store" } }
  );

export async function GET(req: NextRequest) {
  return withCallerUser(req, async () => RETIRED());
}

export async function POST(req: NextRequest) {
  return withCallerUser(req, async () => RETIRED());
}
