// ─── KARIXO ZIBAL PAYMENT GATEWAY PROVIDER (v1 REST API) ───────────────────
// Connects Karixo to Shaparak via Zibal official gateway API with escrow support.
// Request: https://gateway.zibal.ir/v1/request
// StartPay: https://gateway.zibal.ir/start/{trackId}
// Verify:  https://gateway.zibal.ir/v1/verify

import type {
  PaymentProvider,
  CreatePaymentInput,
  CreatePaymentResult,
  VerifyPaymentInput,
  VerifyPaymentResult,
  RefundPaymentInput,
  RefundPaymentResult,
  GatewayCallbackPayload,
  CallbackParsedResult,
} from "./payment-provider";

export interface ZibalConfig {
  merchantKey: string;
  callbackUrl?: string;
}

export class ZibalProvider implements PaymentProvider {
  readonly name = "zibal";
  private merchantKey: string;
  private callbackUrl: string;

  constructor(config: ZibalConfig) {
    this.merchantKey = config.merchantKey || process.env.ZIBAL_MERCHANT_KEY || "";
    this.callbackUrl =
      config.callbackUrl ||
      process.env.ZIBAL_CALLBACK_URL ||
      `${process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir"}/api/payments/verify`;
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    try {
      // Zibal accepts Rials (1 Toman = 10 Rials)
      const amountInRials = input.amount * 10;
      const res = await fetch("https://gateway.zibal.ir/v1/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: this.merchantKey,
          amount: amountInRials,
          callbackUrl: input.callbackUrl || `${this.callbackUrl}${this.callbackUrl.includes("?") ? "&" : "?"}requestId=${encodeURIComponent(input.requestId)}`,
          description: input.description || `کاریکسو - سفارش ${input.requestId}`,
          orderId: input.attemptId || input.requestId,
        }),
      });

      const json = await res.json();
      if (json.result === 100 && json.trackId) {
        return {
          success: true,
          gatewayRef: String(json.trackId),
          redirectUrl: `https://gateway.zibal.ir/start/${json.trackId}`,
          message: "هدایت به درگاه پرداخت زیبال",
          errorCode: "none",
        };
      }

      return {
        success: false,
        gatewayRef: "",
        redirectUrl: "",
        message: json.message || `خطای درگاه زیبال (کد ${json.result})`,
        errorCode: "provider_unavailable",
      };
    } catch {
      return {
        success: false,
        gatewayRef: "",
        redirectUrl: "",
        message: "خطا در ارتباط با درگاه پرداخت زیبال",
        errorCode: "provider_unavailable",
      };
    }
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    try {
      const res = await fetch("https://gateway.zibal.ir/v1/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: this.merchantKey,
          trackId: input.gatewayRef,
        }),
      });

      const json = await res.json();
      // 100 = success, 201 = already verified
      if (json.result === 100 || json.result === 201) {
        return {
          success: true,
          message: `پرداخت با موفقیت در زیبال تایید شد (شماره ارجاع: ${json.refNumber})`,
          // Do not echo the requested amount as if it came from the provider.
          // The trackId is verified server-to-server; any reported amount must
          // be parsed only after its unit is confirmed against provider docs.
          errorCode: "none",
        };
      }

      return {
        success: false,
        message: json.message || "تایید پرداخت در زیبال ناموفق بود",
        errorCode: "verification_failed",
      };
    } catch {
      return {
        success: false,
        message: "ارتباط با زیبال قطع شد؛ وضعیت پرداخت نامشخص است",
        errorCode: "provider_unavailable",
      };
    }
  }

  async refundPayment(_input: RefundPaymentInput): Promise<RefundPaymentResult> {
    // Fail closed until an approved Zibal refund API contract is implemented.
    return {
      success: false,
      message: "استرداد خودکار زیبال در این نسخه پیکربندی نشده است",
      errorCode: "refund_failed",
    };
  }

  async parseCallback(payload: GatewayCallbackPayload): Promise<CallbackParsedResult> {
    const trackId = String(payload.trackId || payload.gatewayRef || "");
    const success = payload.success === "1" || payload.status === "2";

    return {
      gatewayRef: trackId,
      success,
      errorCode: success ? "none" : "verification_failed",
    };
  }
}
