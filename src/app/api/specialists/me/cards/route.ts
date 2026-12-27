import { NextResponse } from "next/server";

// Retired with the direct-payment model (mission 3): Karixo never holds the
// service fee, so specialists no longer register payout bank cards. The
// route stays as an explicit 410 (like specialist withdrawal creation) so
// stale clients get a Persian explanation instead of a 404. Historical
// card rows remain in the database for legacy settlement records; staff
// finance keeps reading them through its own audited paths.
const RETIRED = () =>
  NextResponse.json(
    {
      error: "BANK_CARDS_RETIRED",
      message:
        "ثبت کارت بانکی برای متخصصان حذف شده است؛ مبلغ خدمت مستقیماً از مشتری دریافت می‌شود و کمیسیون جداگانه صورتحساب می‌شود.",
    },
    { status: 410, headers: { "Cache-Control": "private, no-store" } }
  );

export async function GET() {
  return RETIRED();
}

export async function POST() {
  return RETIRED();
}
