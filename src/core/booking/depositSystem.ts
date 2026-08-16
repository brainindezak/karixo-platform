// ─── BOOKING DEPOSIT SYSTEM — PHASE 2 ─────────────────────────────────────
// For services with risk of specialist loss on customer cancellation: weddings, photography, consultation, long services.

export interface DepositConfig {
  isDepositRequired: boolean;
  depositPercentage: number; // 0-100
  depositAmount?: number; // fixed amount override
  serviceCategory?: string; // appointment, consultation, etc
}

export interface DepositCalculation {
  depositAmount: number;
  remainingAmount: number;
  totalPrice: number;
  isDepositRequired: boolean;
  percentage: number;
}

// Services that typically require deposit
const DEPOSIT_REQUIRED_CATEGORIES = ["wedding", "photography", "bridal", "consultation", "catering", "events"];
const DEPOSIT_KEYWORDS = ["عروس", "عکاسی", "مراسم", "مشاوره", "کترینگ", "تالار"];

export function shouldRequireDepositByDefault(serviceName: string, categorySlug?: string): boolean {
  const lowerName = serviceName.toLowerCase();
  const lowerCat = (categorySlug || "").toLowerCase();
  return (
    DEPOSIT_REQUIRED_CATEGORIES.some(cat => lowerCat.includes(cat)) ||
    DEPOSIT_KEYWORDS.some(kw => serviceName.includes(kw))
  );
}

export function calculateDeposit(
  totalPrice: number,
  config: DepositConfig
): DepositCalculation {
  if (!config.isDepositRequired) {
    return {
      depositAmount: 0,
      remainingAmount: totalPrice,
      totalPrice,
      isDepositRequired: false,
      percentage: 0,
    };
  }

  let depositAmount = 0;
  if (config.depositAmount && config.depositAmount > 0) {
    depositAmount = config.depositAmount;
  } else if (config.depositPercentage > 0) {
    depositAmount = Math.round((totalPrice * config.depositPercentage) / 100);
  } else {
    // Default 30% for risky services
    depositAmount = Math.round((totalPrice * 30) / 100);
  }

  // Ensure deposit not exceeding total
  depositAmount = Math.min(depositAmount, totalPrice);

  return {
    depositAmount,
    remainingAmount: totalPrice - depositAmount,
    totalPrice,
    isDepositRequired: true,
    percentage: config.depositPercentage || Math.round((depositAmount / totalPrice) * 100),
  };
}

export function getDepositRefundPolicy(bookingStatus: string, hoursBefore: number): { refundAmount: number; shouldRefundDeposit: boolean; message: string } {
  // Reuse cancellation policy logic but for deposit
  if (hoursBefore >= 24) {
    return { refundAmount: 100, shouldRefundDeposit: true, message: "بازگشت کامل ودیعه" };
  } else if (hoursBefore >= 6) {
    return { refundAmount: 50, shouldRefundDeposit: true, message: "بازگشت 50% ودیعه" };
  } else {
    return { refundAmount: 0, shouldRefundDeposit: false, message: "ودیعه غیرقابل بازگشت — لغو کمتر از 6 ساعت" };
  }
}
