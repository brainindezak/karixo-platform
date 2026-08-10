// ─── KARIXO OTP SERVICE ────────────────────────────────────────────────────
// The ONLY entry point auth code uses for OTP. Picks the configured provider
// (mock by default; real providers plug in here without touching auth code).

import type { OtpProvider, OtpSendResult, OtpVerifyResult } from "./otp-provider";
import { MockOtpProvider } from "./otp-provider";

function resolveProvider(): OtpProvider {
  const configured = process.env.OTP_PROVIDER;
  // Future: switch on configured ("kavenegar", "smsir", "twilio", …)
  // and construct the corresponding provider with its env credentials.
  void configured;
  return new MockOtpProvider();
}

class OtpService {
  private provider: OtpProvider | null = null;

  private getProvider(): OtpProvider {
    if (!this.provider) this.provider = resolveProvider();
    return this.provider;
  }

  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
    return this.getProvider().sendOTP(phone, code);
  }

  async verifyOTP(phone: string, code: string): Promise<OtpVerifyResult> {
    return this.getProvider().verifyOTP(phone, code);
  }
}

export const otpService = new OtpService();
