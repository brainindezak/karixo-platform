import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { buildQuoteForRequest } from "../../_lib/payments";
import { DEFAULT_PAYMENT_POLICY, disputePolicySummary, refundPolicySummary } from "@/core/finance/paymentPolicy";
import { minorToNumber } from "@/core/finance/money";
import { getContractByRequest } from "@/services/finance/contract-service";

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

  const built = await buildQuoteForRequest(requestId);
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

  const contract = built.contract ?? (await getContractByRequest(requestId));
  const policy = DEFAULT_PAYMENT_POLICY;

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
      paymentMode: contract?.paymentMode ?? policy.paymentMode,
      contactUnlockRule: contract?.contactUnlockRule ?? policy.contactUnlockRule,
      refundPolicySummary: refundPolicySummary(contract?.refundPolicyVersion ?? 1),
      disputePolicySummary: disputePolicySummary(policy.disputeWindowHours),
    },
  });
}
