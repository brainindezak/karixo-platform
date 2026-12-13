"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, FileText, Trash2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { showToast } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { processImage } from "@/core/utils/image";
import { validateUploadFile } from "@/services/storage/file-limits";
import { formatJalaliDate } from "@/core/utils/jalali";
import type { VerificationPolicyDocumentRequirement } from "@/core/trust/verificationPolicy";

export interface VerificationDoc {
  id: string;
  documentType: string;
  fileUrl: string;
  contentType?: string | null;
  status: string;
  reviewNote: string | null;
  createdAt: string;
}

type PendingFile = {
  key: string;
  file: File;
  previewUrl: string;
  uploadedUrl?: string;
};

const MAX_FILES_PER_TYPE = 3;
const statusMeta: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  approved: { label: "تأیید شده", variant: "success" },
  pending: { label: "در حال بررسی", variant: "warning" },
  rejected: { label: "رد شده", variant: "danger" },
  suspended: { label: "معلق", variant: "danger" },
  expired: { label: "منقضی", variant: "danger" },
};

const genericUploadError = "بارگذاری انجام نشد. فایل خصوصی به پرونده اضافه نشده است.";

async function uploadOne(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("folder", "verification");
  const response = await fetch("/api/files/upload", {
    method: "POST",
    headers: authHeaders(),
    body: form,
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload?.success || typeof payload?.data?.url !== "string") {
    if (payload?.error === "UPLOAD_SCAN_UNAVAILABLE") throw new Error("سامانهٔ اسکن امنیتی فایل در دسترس نیست؛ مدرک ارسال نشد.");
    if (payload?.error === "INVALID_FILE") throw new Error("محتوای فایل معتبر نیست یا با پسوند آن سازگار نیست.");
    if (payload?.error === "FILE_TOO_LARGE") throw new Error("حجم فایل از ۵ مگابایت بیشتر است.");
    throw new Error(genericUploadError);
  }
  return payload.data.url;
}

export function DocumentSubmissionCard({
  requirement,
  documents,
  onSubmitted,
}: {
  requirement: VerificationPolicyDocumentRequirement;
  documents: VerificationDoc[];
  onSubmitted: () => Promise<VerificationDoc[]>;
}) {
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const pendingRef = useRef(pending);
  useEffect(() => { pendingRef.current = pending; }, [pending]);
  useEffect(() => () => pendingRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl)), []);

  const currentDocs = documents.filter((doc) => doc.documentType === requirement.documentType);
  const hasPendingReview = currentDocs.some((doc) => doc.status === "pending");

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const next = [...pending];
    for (const file of Array.from(list)) {
      const invalid = validateUploadFile(file);
      if (invalid) {
        showToast("error", invalid);
        continue;
      }
      if (next.length >= MAX_FILES_PER_TYPE) {
        showToast("error", `برای هر نوع مدرک حداکثر ${MAX_FILES_PER_TYPE} فایل انتخاب کنید`);
        break;
      }
      const duplicate = next.some((item) => item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified);
      if (duplicate) continue;
      next.push({ key: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file) });
    }
    setPending(next);
  };

  const remove = (key: string) => {
    const entry = pending.find((item) => item.key === key);
    if (entry) URL.revokeObjectURL(entry.previewUrl);
    setPending((current) => current.filter((item) => item.key !== key));
  };

  const submit = async () => {
    if (!pending.length || busy || hasPendingReview) return;
    setBusy(true);
    setProgress("");
    let files = [...pending];
    try {
      for (let index = 0; index < files.length; index++) {
        const entry = files[index];
        if (entry.uploadedUrl) continue;
        setProgress(`بارگذاری امن فایل ${index + 1} از ${files.length}…`);
        let uploadFile = entry.file;
        let processedUrl: string | null = null;
        if (entry.file.type.startsWith("image/")) {
          const processed = await processImage(entry.file, { maxDimension: 1800, quality: 0.9 });
          processedUrl = processed.url;
          const extension = processed.blob.type === "image/webp" ? "webp" : processed.blob.type === "image/png" ? "png" : processed.blob.type === "image/gif" ? "gif" : "jpg";
          uploadFile = new File([processed.blob], `verification.${extension}`, { type: processed.blob.type });
          const invalid = validateUploadFile(uploadFile);
          if (invalid) throw new Error(invalid);
        }
        try {
          const uploadedUrl = await uploadOne(uploadFile);
          files[index] = { ...entry, uploadedUrl };
          setPending([...files]);
        } finally {
          if (processedUrl) URL.revokeObjectURL(processedUrl);
        }
      }

      if (files.some((item) => !item.uploadedUrl)) throw new Error(genericUploadError);
      setProgress("ثبت یکجای مدارک در پرونده…");
      const response = await fetch("/api/specialists/me/documents/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ documents: files.map((item) => ({ documentType: requirement.documentType, fileUrl: item.uploadedUrl! })) }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload?.error === "DOCUMENT_REVIEW_PENDING") {
          await onSubmitted();
          throw new Error("برای این نوع مدرک، پرونده‌ای در انتظار بررسی است. وضعیت تازه شد؛ پس از پاسخ بازبین دوباره اقدام کنید.");
        }
        throw new Error(payload?.message || genericUploadError);
      }

      const refreshed = await onSubmitted();
      const submittedUrls = new Set(files.map((item) => item.uploadedUrl));
      const persisted = refreshed.filter((doc) => submittedUrls.has(doc.fileUrl)).length === files.length;
      if (!persisted) {
        throw new Error("پاسخ ثبت مدارک تأیید نشد. فایل‌های بارگذاری‌شده نگه داشته شده‌اند؛ وضعیت را بررسی کنید و از بارگذاری دوباره خودداری کنید.");
      }

      pendingRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      setPending([]);
      setProgress("");
      showToast("success", "مدارک به‌صورت یکجا ثبت شد و در انتظار بررسی است");
    } catch (error) {
      setProgress("");
      showToast("error", error instanceof Error ? error.message : genericUploadError);
    } finally {
      setBusy(false);
    }
  };

  const label = requirement.labelFa;
  return (
    <section className="surface-card surface-card-hover space-y-4 p-5" aria-labelledby={`doc-${requirement.documentType}`}>
      <div className="flex items-start gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-border bg-surface-muted text-accent">
          {requirement.documentType === "selfie" ? <Camera size={20} /> : requirement.documentType === "license" || requirement.documentType === "certificate" ? <FileText size={20} /> : <FileText size={20} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <h4 id={`doc-${requirement.documentType}`} className="text-sm font-bold text-text">{label}</h4>
            <Badge variant={requirement.required ? "danger" : "default"} size="sm">{requirement.required ? "الزامی" : "اختیاری"}</Badge>
            {currentDocs[0] && <Badge variant={statusMeta[currentDocs[0].status]?.variant ?? "default"} size="sm">{statusMeta[currentDocs[0].status]?.label ?? currentDocs[0].status}</Badge>}
          </div>
          <p className="text-xs text-text-muted">{requirement.descriptionFa}</p>
          <p className="mt-1 text-[11px] text-text-faint">حداکثر ۳ فایل برای این نوع مدرک؛ هر فایل حداکثر ۵ مگابایت. فایل‌ها فقط پس از زدن «ارسال نهایی» بارگذاری می‌شوند.</p>
        </div>
      </div>

      {currentDocs.length > 0 && <div className="grid gap-3 sm:grid-cols-2">
        {currentDocs.map((doc) => (
          <article key={doc.id} className="rounded-xl border border-border bg-surface-muted/40 p-3">
            {doc.contentType?.startsWith("image/") && <a href={doc.fileUrl} target="_blank" rel="noreferrer" className="mb-2 block">
              {/* Private owner-scoped image preview; the file API enforces the current session. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={doc.fileUrl} alt={`تصویر مدرک ${label}`} className="max-h-48 w-full rounded-lg object-contain" loading="lazy" />
            </a>}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span>{formatJalaliDate(doc.createdAt)} — {statusMeta[doc.status]?.label ?? doc.status}</span>
              <a href={doc.fileUrl} target="_blank" rel="noreferrer" className="font-bold text-accent hover:underline">مشاهدهٔ فایل خصوصی</a>
            </div>
            {doc.reviewNote && <p className="mt-2 rounded-lg border border-danger/20 bg-danger/10 p-2 text-xs text-danger">علت بررسی: {doc.reviewNote}</p>}
          </article>
        ))}
      </div>}

      <div className="flex flex-wrap gap-2">
        <label className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-bold ${busy ? "pointer-events-none opacity-50" : "hover:border-accent"}`}>
          <Upload size={14} /> انتخاب چند فایل
          <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" multiple disabled={busy} aria-label={`انتخاب چند فایل برای ${label}`} onChange={(event) => { addFiles(event.currentTarget.files); event.currentTarget.value = ""; }} />
        </label>
        <label className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-bold ${busy ? "pointer-events-none opacity-50" : "hover:border-accent"}`}>
          <Camera size={14} /> عکس با دوربین
          <input className="sr-only" type="file" accept="image/*" capture="environment" disabled={busy} aria-label={`عکس دوربین برای ${label}`} onChange={(event) => { addFiles(event.currentTarget.files); event.currentTarget.value = ""; }} />
        </label>
      </div>

      {pending.length > 0 && <div className="space-y-3" aria-label={`پیش‌نمایش مدارک انتخاب‌شده برای ${label}`}>
        {pending.map((item, index) => (
          <article key={item.key} className="flex items-start gap-3 rounded-xl border border-accent/30 bg-accent/5 p-3">
            {item.file.type.startsWith("image/") ? <>
              {/* Local object URL: the preview remains on this device until final submit. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.previewUrl} alt={`پیش‌نمایش ${label} ${index + 1}`} className="h-20 w-24 shrink-0 rounded-lg bg-black/10 object-contain" />
            </> : <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded-lg bg-surface-muted"><FileText size={24} /></div>}
            <div className="min-w-0 flex-1 text-xs">
              <p className="truncate font-bold">{item.file.name}</p>
              <p className="mt-1 text-text-muted">{(item.file.size / 1024 / 1024).toFixed(2)} مگابایت{item.uploadedUrl ? " — بارگذاری خصوصی انجام شده؛ هنوز به پرونده ثبت نشده" : " — فقط پیش‌نمایش محلی"}</p>
              <button type="button" onClick={() => remove(item.key)} disabled={busy} className="mt-2 inline-flex items-center gap-1 text-danger hover:underline"><Trash2 size={13} /> حذف از صف</button>
            </div>
          </article>
        ))}
        <Button type="button" onClick={() => void submit()} loading={busy} disabled={busy || hasPendingReview} className="w-full">
          <Upload size={15} /> ارسال نهایی {pending.length} فایل
        </Button>
        {hasPendingReview && <p className="text-xs text-warning">تا زمان تصمیم بازبین، ارسال مدرک جایگزین برای این نوع غیرفعال است.</p>}
        {progress && <p role="status" aria-live="polite" className="text-xs text-text-muted">{progress}</p>}
      </div>}

      {!pending.length && hasPendingReview && <p className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs text-warning">مدرک این بخش در صف بررسی است؛ پس از تصمیم بازبین، در صورت نیاز امکان اصلاح و ارسال مجدد فعال می‌شود.</p>}
    </section>
  );
}
