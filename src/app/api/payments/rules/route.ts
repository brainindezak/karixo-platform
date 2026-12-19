import { NextResponse } from "next/server";
import { PLATFORM_CURRENCY } from "@/core/finance/money";
import {
  PLATFORM_MAX_TRANSACTION_AMOUNT,
  PLATFORM_MIN_TRANSACTION_AMOUNT,
  PLATFORM_PRE_PAYMENT_PERCENTAGE,
  PLATFORM_SETTLEMENT_DELAY_HOURS,
} from "@/core/finance/platformRates";
import { getDefaultCommissionPolicy } from "@/services/finance/contract-service";

export async function GET() {
  try {
    const commissionPolicy = await getDefaultCommissionPolicy();
    return NextResponse.json({
      success: true,
      data: {
        currency: PLATFORM_CURRENCY,
        commissionPercentage: commissionPolicy.type === "percentage" ? commissionPolicy.value : null,
        commissionPolicy,
        customerFeePercentage: 0,
        prePaymentPercentage: PLATFORM_PRE_PAYMENT_PERCENTAGE,
        minimumTransactionAmount: PLATFORM_MIN_TRANSACTION_AMOUNT,
        maximumTransactionAmount: PLATFORM_MAX_TRANSACTION_AMOUNT,
        settlementDelayHours: PLATFORM_SETTLEMENT_DELAY_HOURS,
        paymentMode: "full",
      },
      commissionPolicySource: "versioned_fee_policies",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "COMMISSION_POLICY_UNAVAILABLE" }, { status: 503 });
  }
}
