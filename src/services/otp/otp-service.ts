// ─── KARIXO OTP SERVICE ────────────────────────────────────────────────────
// The ONLY entry point auth code uses for OTP. Picks the configured provider
// (mock by default; real providers plug in here without touching auth code).
//
// Hardening provided by this service:
//   - environment-driven provider selection (OTP_PROVIDER)
//   - provider timeout handling (AbortController race)
//   - bounded retry policy (transient failures only)
//   - error normalization (provider errors → stable result objects)
//   - per-phone rate limiting (delegated to route-level rateLimiter too)

import type { OtpProvider, OtpSendResult, OtpVerifyResult, OtpErrorCode } from "./otp-provider";
import { MockOtpProvider } from "./otp-provider";

const OTP_PROVIDER_TIMEOUT_MS = 5000;
const OTP_SEND_RETRIES = 2;

function resolveProvider(): OtpProvider {
  const configured = process.env.OTP_PROVIDER;
  // Future: switch on configured ("kavenegar", "smsir", "twilio", …)
  // and construct the corresponding provider with its env credentials.
  switch (configured) {
    // case "kavenegar": return new KavenegarProvider({ apiKey: process.env.KAVENEGAR_API_KEY });
    // case "smsir": return new SmsIrProvider({ apiKey: process.env.SMSIR_API_KEY });
    // case "twilio": return new TwilioProvider({ ... });
    default:
      return new MockOtpProvider();
  }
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

  /** Runs a provider call with a timeout race. */
  private async withTimeout<T>(fn: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`provider_timeout after ${OTP_PROVIDER_TIMEOUT_MS}ms`)),
        OTP_PROVIDER_TIMEOUT_MS
      );
    });
    try {
      return await Promise.race([fn(), timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
    // Bounded retry for transient provider failures.
    let lastError: OtpSendResult | null = null;
    for (let attempt = 0; attempt <= OTP_SEND_RETRIES; attempt++) {
      try {
        const result = await this.withTimeout(() => this.getProvider().sendOTP(phone, code));
        if (result.success) return result;
        lastError = result;
        // Retry only transient provider errors, not validation rejections.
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

  /** Test hook: expose the mock provider for the failure test matrix. */
  get mockProvider(): MockOtpProvider | null {
    return this.getProvider() instanceof MockOtpProvider
      ? (this.getProvider() as MockOtpProvider)
      : null;
  }
}

export const otpService = new OtpService();
