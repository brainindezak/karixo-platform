// ─── KARIXO OTP SERVICE — FARAZSMS (IPPanel) PRODUCTION ───────────────────
// Single entry point for OTP. Environment-driven provider selection.
// Hardening: timeout 5s, retry 2 for transient failures, error normalization.
// Provider: FarazSMS/IPPanel via https://api2.ippanel.com/api/v1/sms/pattern/normal/send
// with FARAZSMS_API_KEY, FARAZSMS_PATTERN_CODE and FARAZSMS_SENDER_NUMBER
// Pattern variable: FARAZSMS_PATTERN_VARIABLE (default "OTP", 6-digit code)

import type { OtpProvider, OtpSendResult, OtpVerifyResult, OtpErrorCode } from "./otp-provider";
import { MockOtpProvider } from "./otp-provider";
import { FarazSmsProvider } from "./farazsms-provider";

const OTP_TIMEOUT = 5000;
const OTP_RETRIES = 2;

function resolveProvider(): OtpProvider {
  const provider = (process.env.OTP_PROVIDER || "").toLowerCase();
  const hasFarazSmsKey = !!process.env.FARAZSMS_API_KEY;
  const isProduction = process.env.NODE_ENV === "production";

  // Explicit farazsms selection, presence of FARAZSMS_API_KEY, or production:
  // in production the REAL provider is always used — the mock provider must
  // never be reachable there, even if env vars are misconfigured.
  if (provider === "farazsms" || provider === "ippanel" || hasFarazSmsKey || isProduction) {
    return new FarazSmsProvider({
      apiKey: process.env.FARAZSMS_API_KEY,
      patternCode: process.env.FARAZSMS_PATTERN_CODE,
      senderNumber: process.env.FARAZSMS_SENDER_NUMBER,
      patternVariable: process.env.FARAZSMS_PATTERN_VARIABLE,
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

  setProviderForTesting(p: OtpProvider | null) {
    this.provider = p;
  }

  get mockProvider(): MockOtpProvider | null {
    const p = this.getProvider();
    return p instanceof MockOtpProvider ? (p as MockOtpProvider) : null;
  }

  get farazSmsProvider(): FarazSmsProvider | null {
    const p = this.getProvider();
    return p instanceof FarazSmsProvider ? (p as FarazSmsProvider) : null;
  }
}

export const otpService = new OtpService();
export type { OtpProvider, OtpSendResult, OtpVerifyResult, OtpErrorCode };
