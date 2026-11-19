// ─── KARIXO ZARINPAL PAYMENT GATEWAY PROVIDER (v4 REST API) ────────────────
// Connects Karixo to Shaparak via ZarinPal official v4 JSON API.
// Endpoint: https://payment.zarinpal.com/pg/v4/payment/request.json
// StartPay: https://payment.zarinpal.com/pg/StartPay/{authority}
// Verify:   https://payment.zarinpal.com/pg/v4/payment/verify.json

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

export interface ZarinPalConfig {
  merchantId: string;
  sandbox?: boolean;
  callbackUrl?: string;
}

export class ZarinPalProvider implements PaymentProvider {
  readonly name = "zarinpal";
  private merchantId: string;
  private isSandbox: boolean;
  private callbackUrl: string;

  constructor(config: ZarinPalConfig) {
    this.merchantId = config.merchantId || process.env.ZARINPAL_MERCHANT_ID || "";
    this.isSandbox = config.sandbox ?? (process.env.ZARINPAL_SANDBOX === "true");
    this.callbackUrl =
      config.callbackUrl ||
      process.env.ZARINPAL_CALLBACK_URL ||
      `${process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir"}/api/payments/verify`;
  }

  private get baseUrl(): string {
    return this.isSandbox
      ? "https://sandbox.zarinpal.com/pg/v4/payment"
      : "https://payment.zarinpal.com/pg/v4/payment";
  }

  private get startPayUrl(): string {
    return this.isSandbox
      ? "https://sandbox.zarinpal.com/pg/StartPay/"
      : "https://payment.zarinpal.com/pg/StartPay/";
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    if (!this.merchantId) {
      return {
        success: false,
        gatewayRef: "",
        redirectUrl: "",
        message: "مرچنت آی‌دی زرین‌پال تنظیم نشده است",
        errorCode: "invalid_request",
      };
    }

    try {
      // Amount in ZarinPal v4 is in Tomans (or Rials depending on merchant setting; we send Toman)
      const res = await fetch(`${this.baseUrl}/request.json`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          merchant_id: this.merchantId,
          amount: input.amount,
          callback_url: input.callbackUrl || `${this.callbackUrl}${this.callbackUrl.includes("?") ? "&" : "?"}requestId=${encodeURIComponent(input.requestId)}`,
          description: input.description || `پرداخت امن پروژه کاریکسو - شناسه: ${input.requestId}`,
          metadata: {
            requestId: input.requestId,
            platform: "Karixo",
          },
        }),
      });

      const json = await res.json();
      const code = json.data?.code;
      const authority = json.data?.authority;

      if (code === 100 && authority) {
        return {
          success: true,
          gatewayRef: authority,
          redirectUrl: `${this.startPayUrl}${authority}`,
          message: "هدایت به درگاه امن شاپرک / زرین‌پال",
          errorCode: "none",
        };
      }

      return {
        success: false,
        gatewayRef: "",
        redirectUrl: "",
        message: json.errors?.message || `خطای درگاه زرین‌پال (کد: ${code})`,
        errorCode: "provider_unavailable",
      };
    } catch (err) {
      return {
        success: false,
        gatewayRef: "",
        redirectUrl: "",
        message: "خطا در برقراری ارتباط با درگاه زرین‌پال",
        errorCode: "provider_unavailable",
      };
    }
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    if (!this.merchantId) {
      return {
        success: false,
        message: "مرچنت آی‌دی زرین‌پال یافت نشد",
        errorCode: "invalid_request",
      };
    }

    try {
      const res = await fetch(`${this.baseUrl}/verify.json`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          merchant_id: this.merchantId,
          amount: input.amount,
          authority: input.gatewayRef,
        }),
      });

      const json = await res.json();
      const code = json.data?.code;
      const refId = json.data?.ref_id;

      // 100 = success first time, 101 = verified previously
      if (code === 100 || code === 101) {
        return {
          success: true,
          message: `پرداخت با موفقیت تایید شد (کد رهگیری: ${refId})`,
          // Amount was supplied by us, not independently reported. Do not
          // attribute it to the provider before sandbox contract validation.
          errorCode: "none",
        };
      }

      return {
        success: false,
        message: json.errors?.message || `تایید پرداخت ناموفق بود (کد: ${code})`,
        errorCode: "verification_failed",
      };
    } catch {
      return {
        success: false,
        message: "ارتباط با زرین‌پال قطع شد؛ وضعیت پرداخت نامشخص است",
        errorCode: "provider_unavailable",
      };
    }
  }

  async refundPayment(_input: RefundPaymentInput): Promise<RefundPaymentResult> {
    // Fail closed until an approved ZarinPal refund API contract is implemented.
    return {
      success: false,
      message: "استرداد خودکار زرین‌پال در این نسخه پیکربندی نشده است",
      errorCode: "refund_failed",
    };
  }

  async parseCallback(payload: GatewayCallbackPayload): Promise<CallbackParsedResult> {
    const authority = String(payload.Authority || payload.authority || payload.gatewayRef || "");
    const status = String(payload.Status || payload.status || "");
    const isOk = status.toUpperCase() === "OK" || status === "success";

    return {
      gatewayRef: authority,
      success: isOk,
      errorCode: isOk ? "none" : "verification_failed",
    };
  }
}
