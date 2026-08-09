import { NextRequest, NextResponse } from "next/server";
import { calculateCommission, DEFAULT_COMMISSION_RULES, validateTransactionAmount } from "@/core/finance/commissionEngine";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const amount = Number(body.amount);
    const defaultPercentage = Number(body.defaultPercentage ?? 10);
    const minimum = Number(body.minimum ?? 50000);
    const maximum = Number(body.maximum ?? 100000000);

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
      rules: body.rules || DEFAULT_COMMISSION_RULES,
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
