export interface OtpSendResult {
  success: boolean;
  message?: string;
  errorCode?: OtpErrorCode;
}

export interface OtpVerifyResult {
  success: boolean;
  message?: string;
  errorCode?: OtpErrorCode;
}

export type OtpErrorCode = "provider_unavailable" | "provider_timeout" | "unknown";

export interface OtpProvider {
  sendOTP(phone: string, code: string): Promise<OtpSendResult>;
  verifyOTP(phone: string, code: string): Promise<OtpVerifyResult>;
}

export class MockOtpProvider implements OtpProvider {
  async sendOTP(phone: string, code: string): Promise<OtpSendResult> {
    console.log(`[DEV MOCK OTP] Sending ${code} to ${phone}`);
    return { success: true, message: "کد تست ارسال شد" };
  }

  async verifyOTP(_phone: string, _code: string): Promise<OtpVerifyResult> {
    return { success: true, message: "کد تست تایید شد" };
  }
}