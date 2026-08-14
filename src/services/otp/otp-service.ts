// ─── KARIXO OTP SERVICE (ALL-IN-ONE) ───────────────────────────────────────

export interface OtpSendResult {
  success: boolean;
  message?: string;
  errorCode?: "provider_unavailable" | "provider_timeout" | "unknown";
}

export interface OtpVerifyResult {
  success: boolean;
  message?: string;
  errorCode?: "provider_unavailable" | "provider_timeout" | "unknown";
}

// حافظه موقت ذخیره کدها
const otpStore = new Map<string, { code: string; expiresAt: number }>();

// کلاس ارسال پیامک با SMS.ir
class SmsIrProvider {
  private apiKey: string;
  private templateId: number;

  constructor() {
    this.apiKey = process.env.SMSIR_API_KEY || "vykNWm5Px19YaRWrkOIhuL3EteyAyRfaa2cuCv5usXjvfylO";
    this.templateId = Number(process.env.SMSIR_TEMPLATE_ID || 619781);
  }

  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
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
          parameters: [{ name: "OTP", value: code }],
        }),
      });

      const data = await response.json();

      if (response.ok && data.status === 1) {
        return { success: true, message: "کد تأیید با موفقیت ارسال شد" };
      }

      console.error("SMS.ir Error Response:", data);
      return {
        success: false,
        message: data.message || "خطا در ارسال پیامک از طریق SMS.ir",
        errorCode: "provider_unavailable",
      };
    } catch (error) {
      console.error("SMS.ir Network Error:", error);
      return {
        success: false,
        message: "خطا در ارتباط با سرور پیامک",
        errorCode: "provider_unavailable",
      };
    }
  }
}

class OtpService {
  private provider = new SmsIrProvider();

  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
    // ۱. ذخیره در حافظه موقت (۲ دقیقه)
    const expiresAt = Date.now() + 2 * 60 * 1000;
    otpStore.set(phone, { code, expiresAt });

    // ۲. ارسال واقعی با SMS.ir
    return await this.provider.sendOTP(phone, code);
  }

  async verifyOTP(phone: string, code: string): Promise<OtpVerifyResult> {
    const record = otpStore.get(phone);

    if (!record) {
      return {
        success: false,
        message: "کد تایید یافت نشد. لطفاً مجدداً درخواست کد دهید.",
      };
    }

    if (Date.now() > record.expiresAt) {
      otpStore.delete(phone);
      return {
        success: false,
        message: "کد تایید منقضی شده است",
      };
    }

    if (record.code !== code) {
      return {
        success: false,
        message: "کد تایید اشتباه است",
      };
    }

    // پاکسازی کد پس از ورود موفق
    otpStore.delete(phone);
    return { success: true, message: "کد با موفقیت تایید شد" };
  }
}

export const otpService = new OtpService();