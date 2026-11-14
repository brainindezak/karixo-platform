import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { buildQuoteForRequest } from "../../_lib/payments";
import { DEFAULT_PAYMENT_POLICY, disputePolicySummary, refundPolicySummary } from "@/core/finance/paymentPolicy";
import { minorToNumber } from "@/core/finance/money";

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const requestId = new URL(req.url).searchParams.get("requestId") ?? "";
  if (!requestId) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "شناسه درخواست الزامی است" },
      { status: 400 }
    );
  }

  let built: Awaited<ReturnType<typeof buildQuoteForRequest>>;
  try {
    built = await buildQuoteForRequest(requestId);
  } catch (error) {
    const code = error instanceof Error ? error.message : "PAYMENT_POLICY_ERROR";
    if (code === "PAYMENT_BELOW_MINIMUM") {
      return NextResponse.json({ error: code, message: "مبلغ پیشنهاد کمتر از حداقل مبلغ سیاست پرداخت است" }, { status: 400 });
    }
    return NextResponse.json({ error: code, message: "سیاست پرداخت برای این درخواست قابل اعمال نیست" }, { status: 409 });
  }
  if (!built) {
    return NextResponse.json({ error: "NOT_FOUND", message: "درخواست یافت نشد" }, { status: 404 });
  }

  const isStaff = ["admin", "super_admin", "financial_manager"].includes(auth.callerUser.user.role);
  if (!isStaff && built.request.userId !== auth.callerUser.user.id) {
    return NextResponse.json({ error: "FORBIDDEN", message: "این درخواست متعلق به شما نیست" }, { status: 403 });
  }

  if (!built.quote) {
    return NextResponse.json(
      { error: "NO_OFFER", message: "پیشنهاد پذیرفته‌شده‌ای برای محاسبه مبلغ وجود ندارد" },
      { status: 409 }
    );
  }

  const policy = built.paymentPolicy ?? DEFAULT_PAYMENT_POLICY;

  return NextResponse.json({
    success: true,
    data: {
      currency: built.quote.currency,
      serviceAmount: minorToNumber(built.quote.contractAmountMinor),
      customerFee: minorToNumber(built.quote.customerFeeMinor),
      specialistFee: minorToNumber(built.quote.specialistFeeMinor),
      platformFee: minorToNumber(built.quote.platformFeeMinor),
      totalPayable: minorToNumber(built.quote.customerPayableMinor),
      specialistNet: minorToNumber(built.quote.specialistNetMinor),
      feePolicyVersion: built.quote.feePolicyVersion,
      rateLabel: built.quote.rateLabel,
      paymentMode: policy.paymentMode,
      contactUnlockRule: policy.contactUnlockRule,
      minPayment: minorToNumber(policy.minPaymentMinor),
      refundPolicySummary: refundPolicySummary(policy.refundPolicyVersion),
      disputePolicySummary: disputePolicySummary(policy.disputeWindowHours),
    },
  });
}
