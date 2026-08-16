import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { calculateCommission, DEFAULT_COMMISSION_RULES, validateTransactionAmount } from "@/core/finance/commissionEngine";

// Single source of truth for the platform's financial bounds, mirrored by
// GET /api/payments/rules.
const DEFAULT_COMMISSION_PERCENTAGE = 10;
const MIN_TRANSACTION_AMOUNT = 50_000;
const MAX_TRANSACTION_AMOUNT = 100_000_000;

export async function POST(req: NextRequest) {
  // Commission maths exposes the platform's internal rate table, so it is
  // authenticated like every other route under /api/payments.
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json();
    const amount = Number(body.amount);

    // The rate table, the default percentage and the transaction bounds are
    // server-authoritative. They used to be taken from the request body, which
    // let a caller pass rules: [] and defaultPercentage: 0 to have the platform
    // quote itself a zero commission.
    const defaultPercentage = DEFAULT_COMMISSION_PERCENTAGE;
    const minimum = MIN_TRANSACTION_AMOUNT;
    const maximum = MAX_TRANSACTION_AMOUNT;

    const amountValidation = validateTransactionAmount(amount, minimum, maximum);
    if (!amountValidation.valid) {
      return NextResponse.json(
        { error: "INVALID_AMOUNT", message: amountValidation.message },
        { status: 400 }
      );
    }

    const result = calculateCommission({
      amount,
      categoryId: body.categoryId,
      specialistId: body.specialistId,
      rules: DEFAULT_COMMISSION_RULES,
      defaultPercentage,
    });

    return NextResponse.json({
      success: true,
      message: "کمیسیون با موفقیت محاسبه شد",
      data: result,
    });
  } catch {
    return NextResponse.json(
      { error: "COMMISSION_ERROR", message: "خطا در محاسبه کمیسیون" },
      { status: 500 }
    );
  }
}
