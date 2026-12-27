import { NextRequest, NextResponse } from "next/server";
import { isUuid } from "@/core/validation/identifiers";
import { withCallerUser } from "../../../../_lib/slice";

// Retired with the direct-payment model (mission 3) — see ../route.ts.
// Payout bank cards are no longer collected from specialists. The UUID
// guard runs first so malformed identifiers still 404 exactly like every
// other uuid-keyed route; authenticated callers then get the same
// session-bound 410 as the collection route. No state is read or written.
const NOT_FOUND = () =>
  NextResponse.json(
    { error: "NOT_FOUND", message: "کارت بانکی یافت نشد" },
    { status: 404, headers: { "Cache-Control": "private, no-store" } }
  );

const RETIRED = () =>
  NextResponse.json(
    {
      error: "BANK_CARDS_RETIRED",
      message:
        "ثبت کارت بانکی برای متخصصان حذف شده است؛ مبلغ خدمت مستقیماً از مشتری دریافت می‌شود و کمیسیون جداگانه صورتحساب می‌شود.",
    },
    { status: 410, headers: { "Cache-Control": "private, no-store" } }
  );

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!isUuid(id)) return NOT_FOUND();
  return withCallerUser(req, async () => RETIRED());
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!isUuid(id)) return NOT_FOUND();
  return withCallerUser(req, async () => RETIRED());
}
