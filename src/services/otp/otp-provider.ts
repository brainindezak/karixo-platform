// ─── KARIXO OTP PROVIDER INTERFACE ─────────────────────────────────────────
// Integration seam for the SMS/OTP provider. Auth code must NEVER call a
// provider directly — it goes through the OTP service, which delegates to
// Melipayamak (the single configured provider).
//
// Security: Fixed test OTP 603770 is ONLY valid for allowlisted test phones
// in Development / Preview, NEVER in Production, NEVER for normal numbers.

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
  message: string;
  referenceId?: string;
  errorCode?: OtpErrorCode;
}

export interface OtpVerifyResult {
  success: boolean;
  message: string;
  errorCode?: OtpErrorCode;
}

export interface OtpProvider {
  readonly name: string;
  sendOTP(phone: string, code: string): Promise<OtpSendResult>;
  verifyOTP(phone: string, code: string): Promise<OtpVerifyResult>;
}

// Allowlist for development test accounts — ONLY 5 numbers
const DEV_TEST_PHONES_ALLOWLIST = [
  "09137347258", // Super Admin
  "09012346778", // Verified Specialist
  "09137343504", // Unverified Specialist
  "09135901481", // Customer
  "09939538941", // Support
];

const DEV_TEST_OTP = "603770";

function isDevToolsEnabled(): boolean {
  // Local development is always allowed. On Netlify, NEXT_PUBLIC_USE_MOCK_API
  // may enable dev accounts ONLY outside the production context. The real
  // production site (CONTEXT === "production") NEVER accepts the fixed test
  // OTP, even when the env var is misconfigured.
  if (process.env.NODE_ENV !== "production") return true;
  const isNetlifyProduction = process.env.CONTEXT === "production";
  return process.env.NEXT_PUBLIC_USE_MOCK_API === "true" && !isNetlifyProduction;
}

function isTestPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-()]+/g, "");
  return DEV_TEST_PHONES_ALLOWLIST.includes(cleaned);
}

/**
 * Mock provider — TEST DOUBLE ONLY.
 *
 * It is never selected from the environment (Melipayamak is the single real
 * provider); tests inject it explicitly via otpService.setProviderForTesting().
 * Behaviour mirrors the real provider with a strict allowlist:
 * - In Development/Preview: 603770 accepted ONLY for allowlisted 5 phones
 * - In Production: 603770 ALWAYS rejected
 * - For normal users: only issued code accepted (real OTP flow)
 * - No global bypass like code === "123456"
 */
export class MockOtpProvider implements OtpProvider {
  readonly name = "mock";

  private issuedCodes = new Map<string, { code: string; expiresAt: number }>();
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
    // Persist issued code with 2 minute expiry
    this.issuedCodes.set(phone, { code, expiresAt: Date.now() + 2 * 60 * 1000 });
    // Only log in development, never in production
    if (process.env.NODE_ENV !== "production") {
      console.info(`[mock-otp] code for ${phone}: ${code}`);
    }
    return {
      success: true,
      message: "کد تایید به شماره شما ارسال شد",
      referenceId: `mock_${Date.now()}`,
      errorCode: "none",
    };
  }

  async verifyOTP(phone: string, code: string): Promise<OtpVerifyResult> {
    const cleaned = phone.replace(/[\s\-()]+/g, "");
    const now = Date.now();

    // SECURITY: Development test OTP 603770 — ONLY for allowlisted phones AND only in dev/preview
    if (code === DEV_TEST_OTP) {
      if (!isDevToolsEnabled()) {
        // Production: ALWAYS reject 603770
        return {
          success: false,
          message: "کد تایید نامعتبر یا منقضی شده است",
          errorCode: "invalid_code",
        };
      }
      if (!isTestPhone(cleaned)) {
        // Not allowlisted
        return {
          success: false,
          message: "کد تایید نامعتبر یا منقضی شده است",
          errorCode: "invalid_code",
        };
      }
      // Valid: dev/preview + allowlisted + 603770
      this.issuedCodes.delete(cleaned);
      return { success: true, message: "کد تایید معتبر است (تست)", errorCode: "none" };
    }

    // Real OTP flow: check issued code
    const issued = this.issuedCodes.get(cleaned);
    if (issued) {
      if (issued.expiresAt < now) {
        this.issuedCodes.delete(cleaned);
        return {
          success: false,
          message: "کد تایید منقضی شده است",
          errorCode: "expired_code",
        };
      }
      if (issued.code === code) {
        this.issuedCodes.delete(cleaned);
        return { success: true, message: "کد تایید معتبر است", errorCode: "none" };
      }
    }

    return {
      success: false,
      message: "کد تایید نامعتبر یا منقضی شده است",
      errorCode: "invalid_code",
    };
  }
}
