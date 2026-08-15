// ─── KARIXO OTP SERVICE — SMS.IR PRODUCTION ───────────────────────────────
// Single entry point for OTP. Environment-driven provider selection.
// Hardening: timeout 5s, retry 2 for transient failures, error normalization.
// Provider: sms.ir via https://api.sms.ir/v1/send/verify with SMSIR_API_KEY and SMSIR_TEMPLATE_ID
// Template param: OTP (6-digit code)

import type { OtpProvider, OtpSendResult, OtpVerifyResult, OtpErrorCode } from "./otp-provider";
import { MockOtpProvider } from "./otp-provider";
import { SmsIrProvider } from "./smsir-provider";

const OTP_TIMEOUT = 5000;
const OTP_RETRIES = 2;

function resolveProvider(): OtpProvider {
  const provider = (process.env.OTP_PROVIDER || "").toLowerCase();
  const hasSmsIrKey = !!process.env.SMSIR_API_KEY;
  const isProduction = process.env.NODE_ENV === "production";

  // Explicit sms.ir selection, presence of SMSIR_API_KEY, or production:
  // in production the REAL provider is always used — the mock provider must
  // never be reachable there, even if env vars are misconfigured.
  if (provider === "smsir" || provider === "sms.ir" || hasSmsIrKey || isProduction) {
    return new SmsIrProvider({
      apiKey: process.env.SMSIR_API_KEY,
      templateId: process.env.SMSIR_TEMPLATE_ID ? Number(process.env.SMSIR_TEMPLATE_ID) : 619781,
    });
  }

  // Fallback to mock for development/preview only
  return new MockOtpProvider();
}

function toErrorCode(err: unknown): OtpErrorCode {
  if (err instanceof Error && /timeout|abort/i.test(err.message)) return "provider_timeout";
  return "unknown";
}

class OtpService {
  private provider: OtpProvider | null = null;

  private getProvider(): OtpProvider {
    if (!this.provider) this.provider = resolveProvider();
    return this.provider;
  }

  private async withTimeout<T>(fn: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`provider_timeout after ${OTP_TIMEOUT}ms`)), OTP_TIMEOUT);
    });
    try {
      return await Promise.race([fn(), timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
    let lastError: OtpSendResult | null = null;
    for (let attempt = 0; attempt <= OTP_RETRIES; attempt++) {
      try {
        const result = await this.withTimeout(() => this.getProvider().sendOTP(phone, code));
        if (result.success) return result;
        lastError = result;
        if (result.errorCode !== "provider_unavailable") return result;
      } catch (err) {
        lastError = {
          success: false,
          message: "سرویس پیامک در دسترس نیست",
          errorCode: toErrorCode(err),
        };
      }
    }
    return (
      lastError ?? {
        success: false,
        message: "سرویس پیامک در دسترس نیست",
        errorCode: "provider_unavailable" as OtpErrorCode,
      }
    );
  }

  async verifyOTP(phone: string, code: string): Promise<OtpVerifyResult> {
    try {
      return await this.withTimeout(() => this.getProvider().verifyOTP(phone, code));
    } catch (err) {
      return {
        success: false,
        message: "سرویس پیامک در دسترس نیست",
        errorCode: toErrorCode(err),
      };
    }
  }

  get mockProvider(): MockOtpProvider | null {
    const p = this.getProvider();
    return p instanceof MockOtpProvider ? (p as MockOtpProvider) : null;
  }

  get smsIrProvider(): SmsIrProvider | null {
    const p = this.getProvider();
    return p instanceof SmsIrProvider ? (p as SmsIrProvider) : null;
  }
}

export const otpService = new OtpService();
export type { OtpProvider, OtpSendResult, OtpVerifyResult, OtpErrorCode };
