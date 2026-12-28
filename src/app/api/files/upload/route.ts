import { isProductionRuntime } from "@/core/dev/devMode";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { specialistPersonnelPhotos, specialistProfiles } from "@/db/schema";
import { readSpecialistOnboardingFacts } from "@/core/specialist/onboarding-facts";
import { isS3WriteProvider } from "@/services/storage/arvan-s3";
import { sniffMime, extFromMime, validateFileFormat } from "@/services/storage/file-signature";
import { NextRequest, NextResponse } from "next/server";
import { registerReservedChatUpload, releaseRejectedChatUpload, reserveChatUpload } from "../../_lib/chat-upload-quota";
import { withChatCaller } from "../../_lib/chat-access";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";
import { hasConfiguredScanner, scanUpload, uploadScanPolicy } from "@/services/storage/upload-scan";
import { MINIO_CHAT_PREFIX } from "@/services/storage/minio-chat";
import { safeServiceErrorCode } from "@/core/observability/error-code";
import { storageService } from "@/services/storage/storage-service";
import { MAX_UPLOAD_BYTES } from "@/services/storage/file-limits";
import {
  accessUrlForFile,
  isPrivateFolder,
  PRIVATE_FOLDERS,
  randomObjectKey,
  recordStoredFile,
  bucketForFolder,
} from "../../_lib/files";

// Keep logical folders aligned with the canonical bucket mapping and database
// RLS allowlist. Unknown client values fall back to the ordinary public folder.
const UPLOAD_FOLDERS = new Set([
  "general", "avatar", "avatars", "profile", "portfolio", "portfolios",
  "request", "requests", "attachment", "attachments", "chat",
  "verification", "personnel-photo", "documents", "document", "files",
]);

const MAX_MULTIPART_SIZE = MAX_UPLOAD_BYTES + 128 * 1024;
const MAX_ACTIVE_UPLOADS = 4;
let activeUploads = 0;

class UploadTooLarge extends Error {}

async function readBoundedForm(req: NextRequest): Promise<FormData> {
  const contentType = req.headers.get("content-type") ?? "";
  if (!req.body || !/^multipart\/form-data;/i.test(contentType)) throw new Error("invalid_upload");
  const source = req.body.getReader();
  let size = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await source.read();
      if (done) { controller.close(); return; }
      size += value.byteLength;
      if (size > MAX_MULTIPART_SIZE) {
        controller.error(new UploadTooLarge());
        // Do not wait on an upstream client to finish a rejected request.
        void source.cancel().catch(() => {});
        return;
      }
      controller.enqueue(value);
    },
    cancel: (reason) => source.cancel(reason),
  });
  return new Response(body, { headers: { "Content-Type": contentType } }).formData();
}

export async function POST(req: NextRequest) {
  // Always-JSON contract: failures in the caller wrapper (session/DB/ALS)
  // happen before the route body runs; without this catch they surface to
  // clients as an HTML 500, which upload callers can only render as a
  // generic "server unavailable" error.
  try {
    return await withChatCaller(req, async (auth) => {

  const rateLimitResponse = await enforceRateLimit(
    req,
    "file:upload",
    RATE_LIMITS.fileUpload,
    auth.callerUser.user.id
  );
  if (rateLimitResponse) return rateLimitResponse;

  const length = Number(req.headers.get("content-length"));
  if (length > MAX_MULTIPART_SIZE) {
    return NextResponse.json({ error: "FILE_TOO_LARGE", message: "حجم درخواست بیش از حد مجاز است" }, { status: 413 });
  }
  if (activeUploads >= MAX_ACTIVE_UPLOADS) {
    return NextResponse.json({ error: "UPLOAD_BUSY", message: "بارگذاری را دوباره امتحان کنید" }, { status: 503, headers: { "Retry-After": "5" } });
  }
  activeUploads++;
  let requestParsed = false;
  try {
    const formData = await readBoundedForm(req);
    requestParsed = true;
    const file = formData.get("file");
    const field = formData.get("folder");
    const rawFolder = typeof field === "string" ? field.trim().toLowerCase() : "general";
    const folder = /^[a-z0-9_-]{1,40}$/i.test(rawFolder) && UPLOAD_FOLDERS.has(rawFolder) ? rawFolder : "general";

    if (auth.callerUser.user.role === "specialist") {
      try {
        const [profile] = await db.select({ id: specialistProfiles.id }).from(specialistProfiles)
          .where(eq(specialistProfiles.userId, auth.callerUser.user.id)).limit(1);
        if (!profile) return NextResponse.json({ error: "ONBOARDING_REQUIRED", message: "ابتدا خدمت و تنظیمات ارائهٔ خدمت خود را در بخش خدمات تکمیل کنید", nextAction: "/specialist/services" }, { status: 403 });
        const facts = await readSpecialistOnboardingFacts(db, profile.id);
        // Mission 9: activation = service + delivery configuration alone.
        // Identity verification is OPTIONAL trust evidence and never gates
        // anything — private proof folders (personnel-photo, verification)
        // stay uploadable once the service setup exists, matching the DB
        // photo insert policy (0126) which no longer requires identity.
        const serviceReady = facts.hasClaimedService && facts.hasServiceConfiguration;
        if (!serviceReady && folder !== "verification" && folder !== "personnel-photo") {
          return NextResponse.json({ error: "ONBOARDING_REQUIRED", message: "ابتدا خدمت و تنظیمات ارائهٔ خدمت خود را در بخش خدمات تکمیل کنید", nextAction: "/specialist/services" }, { status: 403 });
        }
        if (folder === "personnel-photo" && !serviceReady) {
          return NextResponse.json({ error: "ONBOARDING_REQUIRED", message: "ابتدا خدمت و تنظیمات ارائهٔ خدمت خود را در بخش خدمات تکمیل کنید", nextAction: "/specialist/services" }, { status: 403 });
        }
        if (folder === "personnel-photo") {
          // This folder stages PERSONAL photos only — scope the duplicate
          // guard to that kind (an approved profile photo is independent).
          const [latest] = await db.select({ status: specialistPersonnelPhotos.status })
            .from(specialistPersonnelPhotos).where(and(eq(specialistPersonnelPhotos.specialistId, profile.id), eq(specialistPersonnelPhotos.photoKind, "personal")))
            .orderBy(desc(specialistPersonnelPhotos.submittedAt), desc(specialistPersonnelPhotos.createdAt), desc(specialistPersonnelPhotos.id))
            .limit(1);
          if (latest?.status === "pending") return NextResponse.json({ error: "PHOTO_REVIEW_PENDING", message: "عکس قبلی هنوز در انتظار بررسی است" }, { status: 409 });
          if (latest?.status === "approved") return NextResponse.json({ error: "PHOTO_ALREADY_APPROVED", message: "عکس پرسنلی این حساب قبلاً تایید شده است" }, { status: 409 });
        }
      } catch {
        console.warn("Specialist upload onboarding check unavailable");
        return NextResponse.json({ error: "ONBOARDING_STATUS_UNAVAILABLE", message: "وضعیت حساب شما موقتاً قابل بررسی نیست؛ لحظاتی دیگر دوباره تلاش کنید" }, { status: 503 });
      }
    }

    // Mission 9: avatars-bucket uploads for specialists are the PRIVATE
    // profile-photo review staging area — the file stays invisible (private)
    // until an admin approves the profile photo and promotes it. Direct
    // public-avatar writes remain impossible (users/profile 403; the only
    // promotion path is the admin personnel-photo review).
    const specialistProfilePhotoStaging =
      auth.callerUser.user.role === "specialist" &&
      bucketForFolder(folder) === "avatars" &&
      ["avatar", "avatars", "profile"].includes(folder);
    if (bucketForFolder(folder) === "avatars" && auth.callerUser.user.role === "specialist" && !specialistProfilePhotoStaging) {
      return NextResponse.json({
        error: "PHOTO_REVIEW_REQUIRED",
        message: "تصویر هویتی باید از مسیر خصوصی مدارک احراز ارسال و بررسی شود",
      }, { status: 403 });
    }

    if (!(file instanceof File) || formData.getAll("file").length !== 1 || formData.getAll("folder").length > 1 || (field !== null && typeof field !== "string")) {
      return NextResponse.json(
        { error: "NO_FILE", message: "فایلی ارسال نشده است" },
        { status: 400 }
      );
    }

    if (PRIVATE_FOLDERS.has(folder) && auth.callerUser.user.role !== "specialist") {
      return NextResponse.json({ error: "FORBIDDEN", message: "دسترسی به این بخش برای حساب شما مجاز نیست" }, { status: 403 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "FILE_TOO_LARGE", message: "حجم فایل بیش از حد مجاز است (حداکثر ۵ مگابایت)" },
        { status: 413 }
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
    if (folder === "personnel-photo" && !["image/jpeg", "image/png", "image/webp"].includes(mime)) {
      return NextResponse.json({ error: "INVALID_FILE", message: "عکس پرسنلی فقط با فرمت JPEG، PNG یا WebP پذیرفته می‌شود" }, { status: 400 });
    }
    const isPdf = mime === "application/pdf";
    if (!isSafeImage && !isPdf) {
      return NextResponse.json(
        { error: "INVALID_FILE", message: "فقط تصویر یا PDF مجاز است" },
        { status: 400 }
      );
    }


    const ext = extFromMime(mime);
    const bucket = bucketForFolder(folder);
    const provider = storageService.activeProviderName;
    const signedS3 = isS3WriteProvider(provider);
    // Verification uploads are evidence, not generic user media: always parse
    // the actual image/PDF structure regardless of the selected storage backend.
    // Public-media checks retain their existing provider-specific behavior.
    const verificationEvidence = folder === "verification" || folder === "personnel-photo";
    if (signedS3 || provider === "disk" || verificationEvidence) {
      if ((bucket === "avatars" || bucket === "portfolios") && !isSafeImage) return NextResponse.json({ error: "INVALID_FILE", message: "برای این بخش فقط تصویر مجاز است" }, { status: 400 });
      if (!await validateFileFormat(buf, mime)) return NextResponse.json({ error: "INVALID_FILE", message: "ساختار فایل با نوع اعلام‌شده مطابقت ندارد" }, { status: 400 });
    }
    // The malware scan is not an S3-only concern: legacy and local providers
    // persist bytes through the same storage service and were previously
    // stored unscanned. An infected verdict is always rejected; an
    // unavailable scanner fails closed in production and whenever a scanner
    // is configured, and is warned about (not silently allowed) elsewhere.
    const scan = await scanUpload(buf);
    const scanPolicy = uploadScanPolicy();
    if (scan === "infected") {
      return NextResponse.json({ error: "INVALID_FILE", message: "فایل آلوده تشخیص داده شد و بارگذاری انجام نشد" }, { status: 400 });
    }
    if (scan === "unavailable" && (isProductionRuntime() || hasConfiguredScanner() || scanPolicy !== "allow-unscanned")) {
      // Fail-closed by design: without an enrolled malware scanner uploads
      // are refused. The operator must either run a private ClamAV service
      // (KARIXO_CLAMD_HOST/PORT) reachable from the app, or explicitly opt
      // out with KARIXO_UPLOAD_SCAN_POLICY=allow-unscanned.
      return NextResponse.json({ error: "UPLOAD_SCAN_UNAVAILABLE", message: "بررسی امنیتی فایل در دسترس نیست؛ بارگذاری برای امنیت شما متوقف شد. لطفاً بعداً دوباره تلاش کنید" }, { status: 503 });
    }
    if (scan !== "clean") {
      console.warn(
        scan === "unavailable" && scanPolicy === "allow-unscanned"
          ? "[upload] malware scan skipped — KARIXO_UPLOAD_SCAN_POLICY=allow-unscanned"
          : "[upload] malware scan unavailable — no scanner enrolled (KARIXO_CLAMD_HOST unset); allowing in non-production runtime"
      );
    }
    // Request attachments and KYC/chat files are private. On a local disk
    // there is no public bucket, so the attachment namespace is never exposed
    // without an owner/staff authorization check.
    const privateObject = isPrivateFolder(folder) || specialistProfilePhotoStaging ||
      ((signedS3 || provider === "disk") && bucket === "attachments");
    const prefix = signedS3 ? `${folder}/${provider}/v1` : folder === "chat" && provider !== "disk" && process.env.CHAT_MINIO_UPLOADS === "true" ? MINIO_CHAT_PREFIX.slice(0, -1) : folder;
    const key = randomObjectKey(prefix, ext);

    const reservation = folder === "chat" && process.env.CHAT_UPLOAD_QUOTA_ENABLED === "true"
      ? { userId: auth.callerUser.user.id, key, byteSize: file.size } : null;
    if (reservation) {
      try {
        if (!(await reserveChatUpload(reservation))) {
          return NextResponse.json({ error: "CHAT_UPLOAD_QUOTA_EXCEEDED", message: "سهمیهٔ پیوست‌های گفتگو پر شده است" }, { status: 413 });
        }
      } catch (error) {
        console.warn("Chat upload admission unavailable", { code: safeServiceErrorCode(error) });
        return NextResponse.json({ error: "UPLOAD_UNAVAILABLE", message: "بارگذاری فعلاً در دسترس نیست" }, { status: 503 });
      }
    }

    const result = await storageService.upload({
      key,
      bucket,
      data: buf,
      contentType: mime,
      public: !privateObject,
    });

    if (!result.success) {
      if (reservation && (result.errorCode === "permission_denied" || result.errorCode === "invalid_file" || result.errorCode === "not_found")) {
        await releaseRejectedChatUpload(reservation).catch((error) => {
          console.warn("Chat upload release unconfirmed", { code: safeServiceErrorCode(error) });
        });
      }
      if (result.errorCode === "provider_timeout" || (reservation && (!result.errorCode || result.errorCode === "unknown"))) {
        // An upload may have committed remotely even when the response was
        // lost. Do not record metadata, retry, or try to delete it blindly.
        return NextResponse.json({ error: "UPLOAD_OUTCOME_UNCONFIRMED",
          message: "نتیجهٔ بارگذاری تأیید نشد و فایل به پرونده اضافه نشد" }, { status: 504 });
      }
      return NextResponse.json(
        { error: "UPLOAD_FAILED", message: "خطا در بارگذاری فایل" },
        { status: 500 }
      );
    }

    let recorded: { id: string };
    try {
      recorded = reservation ? await registerReservedChatUpload(reservation, mime) : await recordStoredFile({
        ownerUserId: auth.callerUser.user.id, bucket, objectKey: key, folder,
        contentType: mime, byteSize: file.size, visibility: privateObject ? "private" : "public",
      });
    } catch (error) {
      // A database connection may have dropped after commit. Do not delete
      // the object, retry the INSERT, or tell clients the input was invalid.
      console.warn("Stored file registration unconfirmed", { code: safeServiceErrorCode(error) });
      return NextResponse.json({ error: "UPLOAD_OUTCOME_UNCONFIRMED",
        message: "ثبت فایل تأیید نشد؛ فایل را در گفتگو یا پرونده بررسی کنید" }, { status: 503 });
    }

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
  } catch (error) {
    if (error instanceof UploadTooLarge) {
      return NextResponse.json({ error: "FILE_TOO_LARGE", message: "حجم درخواست بیش از حد مجاز است" }, { status: 413 });
    }
    if (!requestParsed) {
      return NextResponse.json(
        { error: "INVALID_UPLOAD", message: "درخواست بارگذاری معتبر نیست" },
        { status: 400 }
      );
    }
    console.warn("[upload] processing failed", { code: safeServiceErrorCode(error) });
    return NextResponse.json(
      { error: "UPLOAD_FAILED", message: "بارگذاری فایل ناموفق بود؛ کد خطا برای پیگیری ثبت شد" },
      { status: 500 }
    );
  } finally {
    activeUploads--;
  }
    });
  } catch (error) {
    console.warn("[upload] pre-processing failed", { code: safeServiceErrorCode(error) });
    return NextResponse.json(
      { error: "UPLOAD_FAILED", message: "بارگذاری فایل ناموفق بود؛ کد خطا برای پیگیری ثبت شد" },
      { status: 500 },
    );
  }
}
