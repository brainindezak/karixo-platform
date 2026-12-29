/**
 * Client-facing upload error copy.
 *
 * Gateway/proxy failures (405/502/503/504) arrive as HTML or empty bodies, not
 * the JSON API envelope. Callers must parse defensively and use these Persian
 * messages instead of leaking raw status text, error codes, or parser errors.
 */

const UPLOAD_CODE_MESSAGES: Record<string, string> = {
  UPLOAD_SCAN_UNAVAILABLE: "بررسی امنیتی فایل در دسترس نیست؛ بارگذاری برای امنیت شما متوقف شد. لطفاً بعداً دوباره تلاش کنید",
  INVALID_FILE: "این فایل مجاز نیست؛ فقط تصویر JPEG، PNG، WebP، GIF یا PDF پذیرفته می‌شود",
  INVALID_UPLOAD: "درخواست بارگذاری معتبر نیست؛ فایل را دوباره انتخاب کنید",
  FILE_TOO_LARGE: "حجم فایل بیش از حد مجاز است (حداکثر ۵ مگابایت)",
  UPLOAD_BUSY: "سرور در حال حاضر شلوغ است؛ چند ثانیه دیگر دوباره تلاش کنید",
  UPLOAD_FAILED: "بارگذاری فایل ناموفق بود؛ لطفاً دوباره تلاش کنید",
  UPLOAD_OUTCOME_UNCONFIRMED: "نتیجهٔ بارگذاری تأیید نشد؛ فایل را در گفتگو یا پرونده بررسی کنید",
  UPLOAD_UNAVAILABLE: "بارگذاری فعلاً در دسترس نیست؛ لطفاً چند لحظه دیگر دوباره تلاش کنید",
  CHAT_UPLOAD_QUOTA_EXCEEDED: "سهمیهٔ پیوست‌های گفتگو پر شده است",
  PHOTO_REVIEW_PENDING: "عکس قبلی هنوز در انتظار بررسی است",
  PHOTO_ALREADY_APPROVED: "عکس پرسنلی این حساب قبلاً تایید شده است",
  PHOTO_REVIEW_REQUIRED: "تصویر پروفایل ابتدا باید برای بررسی ارسال شود",
  PRIVATE_PHOTO_FILE_REQUIRED: "فایل باید تصویر خصوصی متعلق به حساب شما باشد",
  ONBOARDING_REQUIRED: "ابتدا خدمت و تنظیمات ارائهٔ خدمت خود را در بخش خدمات تکمیل کنید",
  ORIGIN_FORBIDDEN: "درخواست بارگذاری از این صفحه مجاز نیست؛ صفحه را تازه‌سازی و دوباره تلاش کنید",
};

export function friendlyUploadCode(code: unknown): string | null {
  return typeof code === "string" && Object.hasOwn(UPLOAD_CODE_MESSAGES, code)
    ? UPLOAD_CODE_MESSAGES[code]
    : null;
}

export function friendlyUploadFailure(
  status: number,
  serverMessage?: unknown,
  code?: unknown,
): string {
  if (typeof serverMessage === "string" && serverMessage.trim()) return serverMessage.trim();
  const byCode = friendlyUploadCode(code);
  if (byCode) return byCode;
  if (status === 401) return "نشست شما منقضی شده است؛ دوباره وارد حساب خود شوید";
  if (status === 403) return "دسترسی به این عملیات برای حساب شما مجاز نیست";
  if (status === 404) return "سرویس بارگذاری در دسترس نیست؛ لطفاً دوباره تلاش کنید";
  if (status === 405) return "این مسیر بارگذاری پشتیبانی نمی‌شود؛ صفحه را تازه کنید و دوباره تلاش کنید";
  if (status === 408 || status === 504) return "زمان پاسخ سرور به پایان رسید؛ نتیجهٔ بارگذاری نامشخص است. پیش از تلاش دوباره، پرونده یا گفتگو را بررسی کنید";
  if (status === 413) return "حجم فایل بیش از حد مجاز است (حداکثر ۵ مگابایت)";
  if (status === 429) return "تعداد درخواست‌ها زیاد است؛ چند لحظه دیگر دوباره تلاش کنید";
  if (status === 502 || status === 503) return "سرور موقتاً در دسترس نیست؛ لطفاً چند لحظه دیگر دوباره تلاش کنید";
  if (status >= 500) return "خطای سرور در بارگذاری فایل؛ لطفاً دوباره تلاش کنید";
  if (status >= 200 && status < 300) return "پاسخ نامعتبر از سرور دریافت شد؛ وضعیت بارگذاری را بررسی کنید";
  return "بارگذاری فایل انجام نشد؛ دوباره تلاش کنید";
}

export const UPLOAD_NETWORK_ERROR = "اتصال به سرور برقرار نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید";
