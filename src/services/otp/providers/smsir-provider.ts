// ─── KARIXO SMS.IR OTP PROVIDER ────────────────────────────────────────────
// Uses https://api.sms.ir/v1/send/verify with the X-API-KEY header and a
// verified template id.
// Env vars: SMSIR_API_KEY, SMSIR_TEMPLATE_ID
//
// The API key must ONLY ever come from the environment — never hardcode it.

import type { OtpProvider, OtpSendResult, OtpVerifyResult } from "../otp-provider";

const DEFAULT_TEMPLATE_ID = 619781;

export class SmsIrProvider implements OtpProvider {
  readonly name = "smsir";

  private apiKey: string;
  private templateId: number;

  constructor(opts?: { apiKey?: string; templateId?: number }) {
    // SECURITY: the API key comes ONLY from the environment — never hardcode
    // credentials in source.
    this.apiKey = opts?.apiKey || process.env.SMSIR_API_KEY || "";
    this.templateId = Number(
      opts?.templateId || process.env.SMSIR_TEMPLATE_ID || DEFAULT_TEMPLATE_ID,
    );
    if (!this.apiKey && process.env.NODE_ENV === "production") {
      console.warn("[smsir] SMSIR_API_KEY is missing — real SMS delivery is disabled");
    }
  }

  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
    const isDev = process.env.NODE_ENV !== "production";

    // In development/preview without an API key, simulate success instead of
    // hitting the real gateway.
    if (isDev && !this.apiKey) {
      console.info(`[smsir dev mock] code for ${phone}: ${code}`);
      return {
        success: true,
        message: "کد تأیید با موفقیت ارسال شد",
        referenceId: `smsir_mock_${Date.now()}`,
        errorCode: "none",
      };
    }

    // Production without a key: fail fast, never silently pretend to send.
    if (!this.apiKey) {
      console.error("[smsir] SMSIR_API_KEY is not configured in this environment");
      return {
        success: false,
        message: "سرویس پیامک پیکربندی نشده است",
        errorCode: "provider_unavailable",
      };
    }

    try {
      const response = await fetch("https://api.sms.ir/v1/send/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": this.apiKey,
        },
        body: JSON.stringify({
          mobile: phone,
          templateId: this.templateId,
          parameters: [
            {
              name: "OTP",
              value: code,
            },
          ],
        }),
      });

      const data = await response.json().catch(() => null);

      if (response.ok && data?.status === 1) {
        return {
          success: true,
          message: "کد تأیید با موفقیت ارسال شد",
          referenceId: data?.data?.messageId ? String(data.data.messageId) : undefined,
          errorCode: "none",
        };
      }

      // Never log the response body verbatim — it can echo back credentials.
      console.error(`[smsir] send failed: ${response.status}`);
      return {
        success: false,
        message: data?.message || "خطا در ارسال پیامک از طریق SMS.ir",
        errorCode: "provider_unavailable",
      };
    } catch (error) {
      console.error("[smsir] network/server error:", error);
      return {
        success: false,
        message: "خطا در ارتباط با سرور پیامک",
        errorCode: "provider_unavailable",
      };
    }
  }

  async verifyOTP(_phone: string, _code: string): Promise<OtpVerifyResult> {
    return { success: true, message: "تأیید دستی", errorCode: "none" };
  }
}
