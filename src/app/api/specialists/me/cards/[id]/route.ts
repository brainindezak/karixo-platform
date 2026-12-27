import { NextResponse } from "next/server";
import { isUuid } from "@/core/validation/identifiers";

// Retired with the direct-payment model (mission 3) — see
// ../route.ts. Payout bank cards are no longer collected from specialists.
const RETIRED = (id: string) =>
  isUuid(id)
    ? NextResponse.json(
        {
          error: "BANK_CARDS_RETIRED",
          message:
            "ثبت کارت بانکی برای متخصصان حذف شده است؛ مبلغ خدمت مستقیماً از مشتری دریافت می‌شود و کمیسیون جداگانه صورتحساب می‌شود.",
        },
        { status: 410, headers: { "Cache-Control": "private, no-store" } }
      )
    : NextResponse.json(
        { error: "NOT_FOUND", message: "کارت بانکی یافت نشد" },
        { status: 404, headers: { "Cache-Control": "private, no-store" } }
      );

export async function PATCH(_req: Request, context: { params: Promise<{ id: string }> }) {
  return RETIRED((await context.params).id);
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  return RETIRED((await context.params).id);
}
