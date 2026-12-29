import { canUploadDirect, uploadDirect } from "./direct-upload";
import { isAllowedUploadMime, MAX_UPLOAD_BYTES, MIN_UPLOAD_BYTES, validateUploadFile } from "@/services/storage/file-limits";
// ─── KARIXO IMAGE UTILITIES (client) ───────────────────────────────────────
// Client-side image processing pipeline: original → validate → compress →
// convert WebP → optimize quality. Keeps payloads small before they reach
// the global upload endpoint (which re-validates server-side by magic bytes).

export interface ProcessedImage {
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

/** Originals larger than the 5MB storage cap are fine — they are resized
 * and re-encoded before upload, and the RESULT is capped again. Only
 * decode-stage bombs are refused here. */
export const MAX_IMAGE_DECODE_BYTES = 30 * 1024 * 1024;

/**
 * Pre-decode validation for user-picked images. Applying the 5MB storage
 * cap to the ORIGINAL file (the previous behavior) rejected virtually
 * every real phone photo before compression could shrink it.
 */
export function validateImageFileForProcessing(file: Pick<File, "size" | "type">): string | null {
  if (!Number.isSafeInteger(file.size) || file.size < MIN_UPLOAD_BYTES) {
    return "فایل خالی یا نامعتبر است";
  }
  if (file.size > MAX_IMAGE_DECODE_BYTES) {
    return "حجم فایل بیش از حد مجاز است (حداکثر ۳۰ مگابایت)";
  }
  if (!file.type.startsWith("image/") || !isAllowedUploadMime(file.type)) {
    return "فقط تصویر JPEG، PNG، WebP یا GIF مجاز است؛ اگر فایل عکس آیفون (HEIC) است، ابتدا آن را به JPEG تبدیل کنید";
  }
  return null;
}

/**
 * Loads an image file, validates it, resizes to fit maxDimension and
 * converts to WebP (falls back to the original type when WebP is
 * unsupported). Returns a Blob + object URL for preview.
 */
export function processImage(
  file: File,
  opts: { maxDimension?: number; quality?: number } = {}
): Promise<ProcessedImage> {
  const { maxDimension = 1024, quality = 0.82 } = opts;

  return new Promise((resolve, reject) => {
    const validationError = validateImageFileForProcessing(file);
    if (validationError) {
      reject(new Error(validationError));
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      const scale = Math.min(1, maxDimension / Math.max(width, height));
      if (scale < 1) {
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("پردازش تصویر ممکن نیست"));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      const supportsWebP = canvas.toDataURL("image/webp").startsWith("data:image/webp");
      const mime = supportsWebP ? "image/webp" : file.type;
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          if (!blob) {
            reject(new Error("پردازش تصویر ناموفق بود"));
            return;
          }
          if (blob.size > MAX_UPLOAD_BYTES) {
            reject(new Error("حجم تصویر پس از پردازش بیش از حد مجاز است (حداکثر ۵ مگابایت)"));
            return;
          }
          resolve({ blob, url: URL.createObjectURL(blob), width, height });
        },
        mime,
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("خواندن تصویر ناموفق بود؛ فایل ممکن است خراب باشد یا فرمت آن (مانند HEIC آیفون) در مرورگر پشتیبانی نشود"));
    };
    img.src = url;
  });
}

export interface UploadImageResult {
  url: string | null;
  /** Persian, user-facing reason when url is null (server message when the API answered, friendly fallback otherwise). */
  message: string | null;
}

/**
 * Uploads a processed file through the global upload endpoint, keeping the
 * server's Persian explanation for failures. Non-JSON responses come from
 * the platform edge (proxy/gateway error pages), never from this API —
 * they are mapped to a friendly Persian message and never shown raw.
 */
export async function uploadImageDetailed(
  blob: Blob,
  folder: string,
  authHeaders: () => Record<string, string>
): Promise<UploadImageResult> {
  const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : blob.type === "image/gif" ? "gif" : "jpg";
  const file = new File([blob], `image.${ext}`, { type: blob.type });
  const validationError = validateUploadFile(file);
  if (validationError) return { url: null, message: validationError };
  if (canUploadDirect(blob, folder)) {
    const direct = await uploadDirect(blob, folder, authHeaders);
    if (direct) return { url: direct, message: null };
    // Direct staging is only an optimization: when it cannot complete
    // (presign refused, storage CORS, timeout), fall through to the
    // authoritative server upload instead of failing the user's flow.
  }
  const form = new FormData();
  form.append("file", file);
  form.append("folder", folder);

  try {
    const res = await fetch("/api/files/upload", {
      method: "POST",
      headers: authHeaders(),
      body: form,
    });
    const data = await res.json().catch(() => null) as { success?: boolean; error?: string; message?: string; data?: { url?: string } } | null;
    if (res.ok && data?.success && typeof data.data?.url === "string") {
      return { url: data.data.url, message: null };
    }
    if (typeof data?.message === "string" && data.message.trim()) {
      return { url: null, message: data.message };
    }
    // No server message (non-JSON edge/platform response): name the actual
    // failure class from the status instead of a misleading generic error.
    if (res.status === 401) {
      return { url: null, message: "نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید" };
    }
    if (data?.error === "ORIGIN_FORBIDDEN" || res.status === 403) {
      return { url: null, message: "درخواست بارگذاری از این صفحه مجاز نیست؛ صفحه را تازه‌سازی و دوباره تلاش کنید" };
    }
    if (res.status === 413) {
      return { url: null, message: "حجم فایل بیش از حد مجاز است (حداکثر ۵ مگابایت)" };
    }
    if (res.status === 429) {
      return { url: null, message: "تعداد درخواست‌های شما بیش از حد مجاز است؛ چند لحظه دیگر دوباره تلاش کنید" };
    }
    if (res.status === 503) {
      return { url: null, message: "سرویس بارگذاری موقتاً در دسترس نیست؛ چند لحظه دیگر دوباره تلاش کنید" };
    }
    return { url: null, message: "سرور در دسترس نیست؛ لطفاً چند لحظه دیگر دوباره تلاش کنید" };
  } catch {
    return { url: null, message: "اتصال به سرور برقرار نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید" };
  }
}

/** Uploads a processed file through the global upload endpoint. */
export async function uploadImage(
  blob: Blob,
  folder: string,
  authHeaders: () => Record<string, string>
): Promise<string | null> {
  return (await uploadImageDetailed(blob, folder, authHeaders)).url;
}
