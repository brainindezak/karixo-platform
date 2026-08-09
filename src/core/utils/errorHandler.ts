// ─── KARIXO ERROR HANDLER ─────────────────────────────────────────────────

import { loggerService } from "../services/loggerService";

export interface AppError {
  code: string;
  message: string;
  details?: unknown;
}

export class ErrorHandler {
  static handle(error: unknown, context?: string): AppError {
    const err = ErrorHandler.normalize(error);

    loggerService.error(`[${context || "unknown"}] ${err.message}`, {
      code: err.code,
      details: err.details,
    });

    return err;
  }

  static normalize(error: unknown): AppError {
    if (error && typeof error === "object" && "code" in error && "message" in error) {
      return error as AppError;
    }

    if (error instanceof Error) {
      return {
        code: "UNKNOWN_ERROR",
        message: error.message || "خطایی رخ داده است. دوباره تلاش کنید.",
        details: error.stack,
      };
    }

    if (typeof error === "string") {
      return { code: "ERROR", message: error };
    }

    return {
      code: "UNKNOWN_ERROR",
      message: "خطایی رخ داده است. دوباره تلاش کنید.",
      details: error,
    };
  }

  static create(code: string, message: string, details?: unknown): AppError {
    return { code, message, details };
  }

  // Common error creators
  static notFound(entity: string): AppError {
    return {
      code: "NOT_FOUND",
      message: `${entity} یافت نشد`,
    };
  }

  static unauthorized(): AppError {
    return {
      code: "UNAUTHORIZED",
      message: "لطفا ابتدا وارد حساب کاربری خود شوید",
    };
  }

  static forbidden(): AppError {
    return {
      code: "FORBIDDEN",
      message: "شما دسترسی به این بخش را ندارید",
    };
  }

  static validation(errors: string[]): AppError {
    return {
      code: "VALIDATION_ERROR",
      message: errors.join("، "),
      details: errors,
    };
  }

  static payment(message?: string): AppError {
    return {
      code: "PAYMENT_ERROR",
      message: message || "خطا در پرداخت. لطفا دوباره تلاش کنید.",
    };
  }

  // Persian error messages for common scenarios
  static readonly MESSAGES = {
    loading: "در حال پردازش...",
    success: "عملیات با موفقیت انجام شد",
    error: "خطایی رخ داده است. دوباره تلاش کنید.",
    networkError: "خطا در ارتباط با سرور. اتصال اینترنت خود را بررسی کنید.",
    timeout: "زمان درخواست به پایان رسید. لطفا دوباره تلاش کنید.",
    serverError: "خطای سرور. لطفا بعدا تلاش کنید.",
    invalidInput: "اطلاعات وارد شده معتبر نیست",
    duplicatePhone: "این شماره موبایل قبلا ثبت شده است",
    invalidOtp: "کد تایید نامعتبر یا منقضی شده است",
    contactLocked:
      "🔒 اطلاعات تماس پس از رزرو و پرداخت نمایش داده می‌شود",
    paymentRequired: "برای مشاهده اطلاعات تماس، ابتدا باید پرداخت را انجام دهید",
    serviceInProgress: "سرویس در حال انجام است",
    specialistUnavailable: "متخصص در حال حاضر در دسترس نیست",
  } as const;
}
