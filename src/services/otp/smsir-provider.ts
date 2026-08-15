// ─── KARIXO SMS.IR OTP PROVIDER — PRODUCTION SMS DELIVERY ─────────────────
// Uses https://api.sms.ir/v1/send/verify with API Key and Template ID
// Env vars: SMSIR_API_KEY, SMSIR_TEMPLATE_ID
// Parameter name in template: OTP (6-digit code)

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

export class SmsIrProvider implements OtpProvider {
  readonly name = "smsir";
  private apiKey: string;
  private templateId: number;
  private issuedCodes = new Map<string, { code: string; expiresAt: number }>();

  constructor(opts?: { apiKey?: string; templateId?: number }) {
    // SECURITY: the API key comes ONLY from the environment — never hardcode
    // credentials in source (the previous hardcoded fallback key was exposed
    // in Git history and must be rotated in the SMS.ir panel).
    this.apiKey = opts?.apiKey || process.env.SMSIR_API_KEY || "";
    this.templateId = opts?.templateId || Number(process.env.SMSIR_TEMPLATE_ID || "619781");
    if (!this.apiKey) {
      console.warn("[sms.ir] SMSIR_API_KEY is missing — real SMS delivery is disabled");
    }
  }

  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
    const cleaned = phone.replace(/[\s\-()]+/g, "");
    // Store code with 2 min expiry for verification (real SMS.ir does not verify, we do server-side)
    this.issuedCodes.set(cleaned, { code, expiresAt: Date.now() + 2 * 60 * 1000 });

    // In development/preview without API key, simulate success to allow testing without consuming SMS credits
    const isDev = process.env.NODE_ENV !== "production";

    // If in dev and no real API key configured, simulate
    if (isDev && !this.apiKey) {
      console.info(`[sms.ir mock] would send code ${code} to ${cleaned} via template ${this.templateId}`);
      return {
        success: true,
        message: "کد تایید به شماره شما ارسال شد",
        referenceId: `smsir_mock_${Date.now()}`,
        errorCode: "none",
      };
    }

    // Production without a key: fail fast with a clear provider error
    // instead of calling SMS.ir with an empty Authorization header.
    if (!this.apiKey) {
      console.error("[sms.ir] SMSIR_API_KEY is not configured in this environment");
      return {
        success: false,
        message: "سرویس پیامک پیکربندی نشده است",
        errorCode: "provider_unavailable",
      };
    }

    try {
      const res = await fetch("https://api.sms.ir/v1/send/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "text/plain",
          "x-api-key": this.apiKey,
        },
        body: JSON.stringify({
          mobile: cleaned,
          templateId: this.templateId,
          parameters: [
            {
              name: "OTP",
              value: code,
            },
          ],
        }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        console.error(`[sms.ir] send failed: ${res.status} ${text}`);
        // Fallback: still consider issued code valid for 2min so user can test even if SMS fails
        // In production, you might want to return failure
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

      // SMS.ir may respond as JSON or text/plain. Never let parsing throw after a successful HTTP response.
      const payload = await res.text();
      let data: { status?: number | boolean; message?: string; data?: { messageId?: string | number } } = {};
      try {
        data = payload ? JSON.parse(payload) : {};
      } catch {
        console.warn("[sms.ir] successful response was not JSON:", payload.slice(0, 200));
      }
      if (data.status === false || data.status === 0) {
        return { success: false, message: data.message || "خطا در ارسال پیامک از طریق SMS.ir", errorCode: "provider_unavailable" };
      }
      return {
        success: true,
        message: data.message || "کد تایید به شماره شما ارسال شد",
        referenceId: String(data.data?.messageId || `smsir_${Date.now()}`),
        errorCode: "none",
      };
    } catch (err) {
      console.error("[sms.ir] network error:", err);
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
