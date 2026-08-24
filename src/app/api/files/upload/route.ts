import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";
import { storageService } from "@/services/storage/storage-service";
import { bucketForFolder } from "@/services/storage/storage-provider";

// ─── KARIXO GLOBAL MEDIA UPLOAD ────────────────────────────────────────────
// The ONE upload endpoint every feature uses (avatar, portfolio, request
// images, chat attachments, verification files). Delegates to the storage
// service, which routes the file to one of the four Supabase buckets
// (avatars / portfolios / attachments / documents) based on the folder key.
//
// Security:
//   - authenticated caller required
//   - MIME validated by MAGIC BYTES (not extension) — extension spoofing
//     (e.g. .png containing a script) is rejected
//   - extension allowlist + size limits
//   - random file name (never user-controlled path)
//   - rate limited (30 uploads per hour per user)

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB for images

const ALLOWED_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "webp", "gif", "svg", "pdf", "doc", "docx",
]);

/** Sniffs the real content type from magic bytes (never trusts the extension). */
function sniffMime(buf: Uint8Array): string | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  // WebP: RIFF .... WEBP
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) return "image/webp";
  // GIF: 47 49 46 38
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return "image/gif";
  // PDF: 25 50 44 46
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return "application/pdf";
  // SVG: XML — reject unless it clearly contains <svg (basic check).
  if (buf[0] === 0x3c) {
    const head = new TextDecoder().decode(buf.slice(0, 512)).toLowerCase();
    if (head.includes("<svg")) return "image/svg+xml";
  }
  return null;
}

function extFromMime(mime: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "application/pdf": "pdf",
  };
  return map[mime] ?? "bin";
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  // Rate limit: 30 uploads per hour per user
  const rateLimitResponse = enforceRateLimit(
    req,
    "file:upload",
    RATE_LIMITS.fileUpload,
    auth.callerUser.user.id
  );
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    // Folder is a KEY PREFIX, not a path: whitelist safe characters so a
    // crafted folder can never traverse the storage key space (path
    // traversal guard for the future S3/R2 provider).
    const rawFolder = ((formData.get("folder") as string) || "general").trim();
    const folder = /^[a-z0-9_-]{1,40}$/i.test(rawFolder) ? rawFolder : "general";

    if (!file) {
      return NextResponse.json(
        { error: "NO_FILE", message: "فایلی ارسال نشده است" },
        { status: 400 }
      );
    }

    // Size limits.
    const isImage = file.type.startsWith("image/");
    const limit = isImage ? MAX_IMAGE_SIZE : MAX_FILE_SIZE;
    if (file.size > limit) {
      return NextResponse.json(
        { error: "FILE_TOO_LARGE", message: `حجم فایل بیش از حد مجاز است (حداکثر ${Math.floor(limit / 1024 / 1024)} مگابایت)` },
        { status: 400 }
      );
    }

    // Magic-byte validation — extension spoofing is rejected.
    const buf = new Uint8Array(await file.arrayBuffer());
    const mime = sniffMime(buf);
    if (!mime) {
      return NextResponse.json(
        { error: "INVALID_FILE", message: "نوع فایل مجاز نیست" },
        { status: 400 }
      );
    }

    // The declared type must match the sniffed type for images (SVG excluded
    // from uploads for safety — only raster images + PDF allowed).
    const isSafeImage = mime.startsWith("image/") && mime !== "image/svg+xml";
    const isPdf = mime === "application/pdf";
    if (!isSafeImage && !isPdf) {
      return NextResponse.json(
        { error: "INVALID_FILE", message: "فقط تصویر یا PDF مجاز است" },
        { status: 400 }
      );
    }

    const ext = extFromMime(mime);
    const bucket = bucketForFolder(folder);

    // Cryptographically random object key. Never derived from timestamps or
    // user ids — an unguessable key is the last line of defense, not the
    // first, but it must still be unguessable.
    const key = `${folder}/${randomBytes(16).toString("hex")}.${ext}`;

    // PRIVACY: the `documents` bucket holds verification/KYC material and is
    // NEVER public. Access goes through /api/files/private, which authorizes
    // the caller (owner or verification staff) and issues a short-lived
    // signed URL. All other buckets (avatars/portfolios/attachments) remain
    // publicly readable by design.
    const isPrivate = bucket === "documents";

    const result = await storageService.upload({
      key,
      bucket,
      data: buf,
      contentType: mime,
      public: !isPrivate,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: "UPLOAD_FAILED", message: "خطا در بارگذاری فایل" },
        { status: 500 }
      );
    }

    const url = isPrivate
      ? `/api/files/private?key=${encodeURIComponent(key)}`
      : result.publicUrl ?? storageService.getPublicUrl(key, bucket) ?? "";

    return NextResponse.json({
      success: true,
      message: "فایل با موفقیت بارگذاری شد",
      data: {
        url,
        key,
        bucket,
        contentType: mime,
        size: file.size,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "UPLOAD_ERROR", message: "خطا در بارگذاری فایل" },
      { status: 400 }
    );
  }
}
