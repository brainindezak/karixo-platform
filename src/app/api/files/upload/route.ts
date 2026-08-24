import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";
import { storageService } from "@/services/storage/storage-service";
import {
  accessUrlForFile,
  isPrivateFolder,
  randomObjectKey,
  recordStoredFile,
  bucketForFolder,
} from "../../_lib/files";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

function sniffMime(buf: Uint8Array): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) return "image/webp";
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return "image/gif";
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return "application/pdf";
  return null;
}

function extFromMime(mime: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "application/pdf": "pdf",
  };
  return map[mime] ?? "bin";
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const rateLimitResponse = await enforceRateLimit(
    req,
    "file:upload",
    RATE_LIMITS.fileUpload,
    auth.callerUser.user.id
  );
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const rawFolder = ((formData.get("folder") as string) || "general").trim();
    const folder = /^[a-z0-9_-]{1,40}$/i.test(rawFolder) ? rawFolder : "general";

    if (!file) {
      return NextResponse.json(
        { error: "NO_FILE", message: "فایلی ارسال نشده است" },
        { status: 400 }
      );
    }

    const isImage = file.type.startsWith("image/");
    const limit = isImage ? MAX_IMAGE_SIZE : MAX_FILE_SIZE;
    if (file.size > limit) {
      return NextResponse.json(
        { error: "FILE_TOO_LARGE", message: `حجم فایل بیش از حد مجاز است (حداکثر ${Math.floor(limit / 1024 / 1024)} مگابایت)` },
        { status: 400 }
      );
    }

    const buf = new Uint8Array(await file.arrayBuffer());
    const mime = sniffMime(buf);
    if (!mime) {
      return NextResponse.json(
        { error: "INVALID_FILE", message: "نوع فایل مجاز نیست" },
        { status: 400 }
      );
    }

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
    const privateObject = isPrivateFolder(folder);
    const key = randomObjectKey(folder, ext);

    const result = await storageService.upload({
      key,
      bucket,
      data: buf,
      contentType: mime,
      public: !privateObject,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: "UPLOAD_FAILED", message: "خطا در بارگذاری فایل" },
        { status: 500 }
      );
    }

    const recorded = await recordStoredFile({
      ownerUserId: auth.callerUser.user.id,
      bucket,
      objectKey: key,
      folder,
      contentType: mime,
      byteSize: file.size,
      visibility: privateObject ? "private" : "public",
    });

    const url = privateObject
      ? accessUrlForFile(recorded.id)
      : result.publicUrl ?? storageService.getPublicUrl(key, bucket) ?? accessUrlForFile(recorded.id);

    return NextResponse.json({
      success: true,
      message: "فایل با موفقیت بارگذاری شد",
      data: {
        id: recorded.id,
        url,
        key: privateObject ? undefined : key,
        bucket,
        contentType: mime,
        size: file.size,
        private: privateObject,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "UPLOAD_ERROR", message: "خطا در بارگذاری فایل" },
      { status: 400 }
    );
  }
}
