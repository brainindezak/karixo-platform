import type { OtpProvider, OtpSendResult, OtpVerifyResult } from "../otp-provider";

export class SmsIrProvider implements OtpProvider {
  readonly name = "smsir";
  private apiKey: string | undefined;
  private templateId: number;

  constructor() {
    this.apiKey = process.env.SMSIR_API_KEY;
    this.templateId = Number(process.env.SMSIR_TEMPLATE_ID || 619781);
  }

  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
    if (!this.apiKey) {
      console.error("[smsir] SMSIR_API_KEY is not configured");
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

      const data = await response.json();

      if (response.ok && data.status === 1) {
        return {
          success: true,
          message: "کد تأیید با موفقیت ارسال شد",
        };
      }

      console.error("SMS.ir Error Response:", data);
      return {
        success: false,
        message: data.message || "خطا در ارسال پیامک از طریق SMS.ir",
        errorCode: "provider_unavailable",
      };
    } catch (error) {
      console.error("SMS.ir Network/Server Error:", error);
      return {
        success: false,
        message: "خطا در ارتباط با سرور پیامک",
        errorCode: "provider_unavailable",
      };
    }
  }

  async verifyOTP(_phone: string, _code: string): Promise<OtpVerifyResult> {
    return { success: true, message: "تأیید دستی" };
  }
}