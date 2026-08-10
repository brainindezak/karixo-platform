// ─── KARIXO OTP PROVIDER INTERFACE ─────────────────────────────────────────
// Integration seam for SMS/OTP providers. Auth code must NEVER call a
// provider directly — it goes through the OTP service, which delegates to
// whichever provider is configured.
//
//   OTP Service
//      |
//   Provider Interface
//      |
//   --------------------
//   |                  |
// Mock Provider    Future Providers
//                    (SMS.ir, Kavenegar, Twilio, …)
//
// The interface normalizes provider failures so business code never sees
// provider-specific errors: every method returns a result object with a
// stable `errorCode` vocabulary instead of throwing raw exceptions.

export type OtpErrorCode =
  | "none"
  | "provider_unavailable"
  | "provider_timeout"
  | "invalid_phone"
  | "rate_limited"
  | "invalid_code"
  | "expired_code"
  | "unknown";

export interface OtpSendResult {
  success: boolean;
  /** Provider message (Persian, user-facing). */
  message: string;
  /** Provider correlation id when available. */
  referenceId?: string;
  /** Normalized error classification (success → "none"). */
  errorCode?: OtpErrorCode;
}

export interface OtpVerifyResult {
  success: boolean;
  message: string;
  errorCode?: OtpErrorCode;
}

export interface OtpProvider {
  readonly name: string;
  /** Sends an OTP code to a phone number (E.164 / Iranian 09…). */
  sendOTP(phone: string, code: string): Promise<OtpSendResult>;
  /** Verifies a submitted code against the one sent for this phone. */
  verifyOTP(phone: string, code: string): Promise<OtpVerifyResult>;
}

/**
 * Mock provider — the current development/demo behavior.
 * - accepts the fixed demo code "123456"
 * - in non-production, any 6-digit code is accepted (dev convenience)
 * Kept as the default until a real provider is configured.
 * Supports a test hook: `failNextSend` / `timeoutNextSend` let integration
 * tests exercise the service's failure handling without a real provider.
 */
export class MockOtpProvider implements OtpProvider {
  readonly name = "mock";

  private issuedCodes = new Map<string, string>();
  /** Test hooks (used only by the failure test matrix). */
  failNextSend = false;
  timeoutNextSend = false;

  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
    if (this.timeoutNextSend) {
      this.timeoutNextSend = false;
      throw new Error("mock-otp: simulated provider timeout");
    }
    if (this.failNextSend) {
      this.failNextSend = false;
      return {
        success: false,
        message: "سرویس پیامک در دسترس نیست",
        errorCode: "provider_unavailable",
      };
    }
    // Persist the issued code in-memory (dev seam; real providers store it).
    this.issuedCodes.set(phone, code);
    console.info(`[mock-otp] code for ${phone}: ${code}`);
    return {
      success: true,
      message: "کد تایید به شماره شما ارسال شد",
      referenceId: `mock_${Date.now()}`,
      errorCode: "none",
    };
  }

  async verifyOTP(phone: string, code: string): Promise<OtpVerifyResult> {
    const issued = this.issuedCodes.get(phone);
    const isDevAnyCode = process.env.NODE_ENV !== "production";
    const valid =
      code === "123456" || // demo account code (production mock)
      (isDevAnyCode && /^\d{6}$/.test(code)) || // dev: any 6-digit code
      (issued !== undefined && issued === code); // issued-code match

    if (valid) {
      this.issuedCodes.delete(phone);
      return { success: true, message: "کد تایید معتبر است", errorCode: "none" };
    }
    return {
      success: false,
      message: "کد تایید نامعتبر یا منقضی شده است",
      errorCode: "invalid_code",
    };
  }
}
