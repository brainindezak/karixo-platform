// ─── KARIXO FARAZSMS (IPPanel) OTP PROVIDER — LEGACY / DEPRECATED ─────────
// DEPRECATED: the platform now sends OTP through Melipayamak (ملی‌پیامک) —
// see ./melipayamak-provider.ts. This provider is only used when explicitly
// requested with OTP_PROVIDER=farazsms (or when FARAZSMS_API_KEY is the only
// SMS credential configured) and is kept for backward compatibility.
// Uses https://api2.ippanel.com/api/v1/sms/pattern/normal/send with the
// apikey header and a verified pattern code.
// Env vars: FARAZSMS_API_KEY, FARAZSMS_PATTERN_CODE, FARAZSMS_SENDER_NUMBER
// and optionally FARAZSMS_PATTERN_VARIABLE (pattern variable name holding
// the 6-digit code, default "OTP").
//
// The API key must ONLY ever come from the environment — never hardcode it.

import type { OtpProvider, OtpSendResult, OtpVerifyResult } from "./otp-provider";

// Allowlist for development test accounts — ONLY 5 numbers, ONLY in dev/preview
const DEV_TEST_PHONES_ALLOWLIST = [
  "09137347258",
  "09012346778",
  "09137343504",
  "09135901481",
  "09939538941",
];

const DEV_TEST_OTP = "603770";

function isDevToolsEnabled(): boolean {
  // Local development is always allowed. On Netlify, NEXT_PUBLIC_USE_MOCK_API
  // may enable dev accounts ONLY outside the production context (deploy
  // previews / branch deploys set CONTEXT accordingly). The real production
  // site (CONTEXT === "production") NEVER accepts the fixed test OTP, even
  // when the env var is misconfigured.
  if (process.env.NODE_ENV !== "production") return true;
  const isNetlifyProduction = process.env.CONTEXT === "production";
  return process.env.NEXT_PUBLIC_USE_MOCK_API === "true" && !isNetlifyProduction;
}

function isTestPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-()]+/g, "");
  return DEV_TEST_PHONES_ALLOWLIST.includes(cleaned);
}

/** Normalizes "09XXXXXXXXX" to the "98XXXXXXXXX" form IPPanel expects. */
function toIppanelRecipient(phone: string): string {
  const cleaned = phone.replace(/[\s\-()]+/g, "");
  if (cleaned.startsWith("+98")) return cleaned.slice(1);
  if (cleaned.startsWith("98")) return cleaned;
  if (cleaned.startsWith("0")) return `98${cleaned.slice(1)}`;
  return cleaned;
}

export class FarazSmsProvider implements OtpProvider {
  readonly name = "farazsms";
  private apiKey: string;
  private patternCode: string;
  private senderNumber: string;
  private patternVariable: string;
  private issuedCodes = new Map<string, { code: string; expiresAt: number }>();

  constructor(opts?: { apiKey?: string; patternCode?: string; senderNumber?: string; patternVariable?: string }) {
    // SECURITY: the API key comes ONLY from the environment — never hardcode
    // credentials in source.
    this.apiKey = opts?.apiKey || process.env.FARAZSMS_API_KEY || "";
    this.patternCode = opts?.patternCode || process.env.FARAZSMS_PATTERN_CODE || "";
    this.senderNumber = opts?.senderNumber || process.env.FARAZSMS_SENDER_NUMBER || "";
    this.patternVariable = opts?.patternVariable || process.env.FARAZSMS_PATTERN_VARIABLE || "OTP";
    if (!this.apiKey && process.env.NODE_ENV === "production") {
      console.warn("[farazsms] FARAZSMS_API_KEY is missing — real SMS delivery is disabled");
    }
  }

  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
    const cleaned = phone.replace(/[\s\-()]+/g, "");
    // Store code with 2 min expiry for verification (FarazSMS/IPPanel does not
    // verify codes itself — verification happens server-side).
    this.issuedCodes.set(cleaned, { code, expiresAt: Date.now() + 2 * 60 * 1000 });

    const isDev = process.env.NODE_ENV !== "production";

    // In development/preview without an API key, simulate success
    if (isDev && !this.apiKey) {
      console.info(`[farazsms dev mock] code for ${cleaned}: ${code}`);
      return {
        success: true,
        message: "کد تایید به شماره شما ارسال شد",
        referenceId: `farazsms_mock_${Date.now()}`,
        errorCode: "none",
      };
    }

    // Production without a key: fail fast
    if (!this.apiKey) {
      console.error("[farazsms] FARAZSMS_API_KEY is not configured in this environment");
      return {
        success: false,
        message: "سرویس پیامک پیکربندی نشده است",
        errorCode: "provider_unavailable",
      };
    }

    try {
      const res = await fetch("https://api2.ippanel.com/api/v1/sms/pattern/normal/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          apikey: this.apiKey,
        },
        body: JSON.stringify({
          code: this.patternCode,
          sender: this.senderNumber,
          recipient: toIppanelRecipient(cleaned),
          variable: {
            [this.patternVariable]: code,
          },
        }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        console.error(`[farazsms] send failed: ${res.status} ${text}`);
        if (isDev) {
          console.info(`[farazsms dev fallback] code for ${cleaned}: ${code}`);
          return {
            success: true,
            message: "کد تایید به شماره شما ارسال شد",
            referenceId: `farazsms_dev_${Date.now()}`,
            errorCode: "none",
          };
        }
        if (res.status >= 400 && res.status < 500) {
          return {
            success: false,
            message: "شماره موبایل نامعتبر است یا سرویس پیامک خطا داد",
            errorCode: "invalid_phone",
          };
        }
        return {
          success: false,
          message: "سرویس پیامک در دسترس نیست",
          errorCode: "provider_unavailable",
        };
      }

      // IPPanel responds as JSON: { status: "OK", code: 200, data: { message_id } }
      const payload = await res.text();
      let data: { status?: string; code?: number; message?: string; error_message?: string; data?: { message_id?: string | number } } = {};
      try {
        data = payload ? JSON.parse(payload) : {};
      } catch {
        console.warn("[farazsms] successful response was not JSON:", payload.slice(0, 200));
      }
      if (data.status && data.status.toUpperCase() !== "OK") {
        if (isDev) {
          console.info(`[farazsms dev fallback] code for ${cleaned}: ${code}`);
          return {
            success: true,
            message: "کد تایید به شماره شما ارسال شد",
            referenceId: `farazsms_dev_${Date.now()}`,
            errorCode: "none",
          };
        }
        return {
          success: false,
          message: data.error_message || data.message || "خطا در ارسال پیامک از طریق فراز اس‌ام‌اس",
          errorCode: "provider_unavailable",
        };
      }
      return {
        success: true,
        message: "کد تایید به شماره شما ارسال شد",
        referenceId: String(data.data?.message_id || `farazsms_${Date.now()}`),
        errorCode: "none",
      };
    } catch (err) {
      console.error("[farazsms] network error:", err);
      if (isDev) {
        console.info(`[farazsms dev fallback] code for ${cleaned}: ${code}`);
        return {
          success: true,
          message: "کد تایید به شماره شما ارسال شد",
          referenceId: `farazsms_dev_${Date.now()}`,
          errorCode: "none",
        };
      }
      return {
        success: false,
        message: "سرویس پیامک در دسترس نیست",
        errorCode: "provider_unavailable",
      };
    }
  }

  async verifyOTP(phone: string, code: string): Promise<OtpVerifyResult> {
    const cleaned = phone.replace(/[\s\-()]+/g, "");

    // SECURITY: Development test OTP 603770 — ONLY for allowlisted phones AND only in dev/preview
    if (code === DEV_TEST_OTP) {
      if (!isDevToolsEnabled()) {
        return {
          success: false,
          message: "کد تایید نامعتبر یا منقضی شده است",
          errorCode: "invalid_code",
        };
      }
      if (!isTestPhone(cleaned)) {
        return {
          success: false,
          message: "کد تایید نامعتبر یا منقضی شده است",
          errorCode: "invalid_code",
        };
      }
      this.issuedCodes.delete(cleaned);
      return { success: true, message: "کد تایید معتبر است (تست)", errorCode: "none" };
    }

    // Real OTP flow: check issued code
    const issued = this.issuedCodes.get(cleaned);
    if (issued) {
      if (issued.expiresAt < Date.now()) {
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
