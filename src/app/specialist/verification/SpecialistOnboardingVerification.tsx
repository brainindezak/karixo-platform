"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { authHeaders } from "@/components/auth/session";
import { IdentityBillingPanel } from "@/app/identity-verification/billing-panel";

type IdentityProgress = {
  level: 0 | 1;
  status: string;
  freshOtp: boolean;
  billing?: boolean;
  canVerify: boolean;
  steps: { step: string; status: string }[];
};
type OnboardingState = { step: string | null; completedSteps: string[] };
type PersonnelPhoto = {
  id: string;
  status: "pending" | "approved" | "rejected";
  rejectionReason: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  fileUrl: string;
} | null;

const acceptedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const identityLabels: Record<string, string> = {
  NOT_STARTED: "هنوز شروع نشده",
  PENDING: "در حال استعلام",
  VERIFIED: "تطبیق شاهکار و مشخصات هویتی تأیید شد",
  MISMATCH: "اطلاعات با نتیجهٔ استعلام تطبیق نداشت",
  PROVIDER_UNAVAILABLE: "سرویس استعلام موقتاً در دسترس نیست یا نتیجه قطعی نشده است",
  PROVIDER_REJECTED: "سرویس استعلام درخواست را نپذیرفت؛ این به‌تنهایی به معنی عدم تطابق نیست",
  MANUAL_REVIEW: "پرونده نیازمند بررسی پشتیبانی است",
  EXPIRED: "تأیید هویت منقضی شده است",
  CANCELLED: "پرونده لغو شده است",
  INCOMPLETE: "مراحل استعلام کامل نشده است",
};
const photoLabels: Record<string, string> = {
  pending: "عکس به‌صورت خصوصی ارسال شده و در صف بررسی ادمین است",
  approved: "عکس پرسنلی تأیید شده است",
  rejected: "عکس پرسنلی رد شده است؛ دلیل بررسی را بخوانید و عکس تازه بفرستید",
};

/**
 * Real Basic identity is executed by the existing paid, isolated API.ir worker.
 * This component never posts identity claims to an untrusted direct provider
 * route, and never exposes a photo until it is registered as a private file.
 */
export function SpecialistOnboardingVerification() {
  const [identity, setIdentity] = useState<IdentityProgress | null>(null);
  const [identityUnavailable, setIdentityUnavailable] = useState(false);
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null);
  const [photo, setPhoto] = useState<PersonnelPhoto>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const identityVerified = Boolean(onboarding?.completedSteps.includes("identity"));
  const canUploadPhoto = identityVerified && photo?.status !== "pending" && photo?.status !== "approved";
  const photoStatus = useMemo(() => photo?.status ? photoLabels[photo.status] : "عکسی ثبت نشده است", [photo?.status]);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setRefreshing(true);
    try {
      const [onboardingResponse, photoResponse, identityResponse] = await Promise.all([
        fetch("/api/specialists/me/onboarding", { cache: "no-store", headers: authHeaders(), signal }),
        fetch("/api/specialists/me/personnel-photo", { cache: "no-store", headers: authHeaders(), signal }),
        fetch("/api/identity/me", { cache: "no-store", headers: authHeaders(), signal }),
      ]);
      const [onboardingBody, photoBody, identityBody] = await Promise.all([
        onboardingResponse.json().catch(() => null),
        photoResponse.json().catch(() => null),
        identityResponse.json().catch(() => null),
      ]);
      if (!onboardingResponse.ok || !onboardingBody?.success || !photoResponse.ok || !photoBody?.success) {
        throw new Error("onboarding-read-failed");
      }
      setOnboarding(onboardingBody.data as OnboardingState);
      setPhoto((photoBody.data ?? null) as PersonnelPhoto);
      if (identityResponse.ok && identityBody && typeof identityBody.status === "string") {
        setIdentity(identityBody as IdentityProgress);
        setIdentityUnavailable(false);
      } else {
        // The API hides this pilot-only surface unless the isolated staging
        // target and the account have explicitly been enrolled.
        setIdentity(null);
        setIdentityUnavailable(true);
      }
    } catch {
      if (!signal?.aborted) setMessage("وضعیت احراز یا عکس دریافت نشد؛ قبل از بارگذاری دوباره، وضعیت را تازه کنید.");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const start = setTimeout(() => void refresh(controller.signal), 0);
    return () => { clearTimeout(start); controller.abort(); };
  }, [refresh]);

  useEffect(() => {
    if (identity?.status !== "PENDING") return;
    const timer = setTimeout(() => void refresh(), 4000);
    return () => clearTimeout(timer);
  }, [identity?.status, refresh]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const chooseFile = (file: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
    setSelectedFile(file);
    setUploadedUrl(null);
    setMessage("");
  };

  const submitUploadedPhoto = async (fileUrl: string) => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/specialists/me/personnel-photo", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ fileUrl }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(body.message || "ثبت عکس تأیید نشد؛ وضعیت را تازه کنید و از بارگذاری دوباره خودداری کنید.");
        if (response.status === 409) {
          await refresh();
          if (body.error === "PHOTO_REVIEW_PENDING" || body.error === "PHOTO_ALREADY_APPROVED") {
            setUploadedUrl(null);
            setSelectedFile(null);
          }
        }
        return;
      }
      setMessage(body.message || "عکس برای بررسی خصوصی ثبت شد.");
      setUploadedUrl(null);
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      await refresh();
    } catch {
      // The database might have committed even if the response was lost. Keep
      // the upload handle so a deliberate retry is idempotently reconciled.
      setMessage("پاسخ ثبت دریافت نشد؛ ابتدا وضعیت عکس را تازه کنید و از بارگذاری فایل تازه خودداری کنید.");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const uploadAndSubmit = async () => {
    if (uploadedUrl) return submitUploadedPhoto(uploadedUrl);
    if (!selectedFile || busy || !canUploadPhoto) return;
    if (!acceptedTypes.has(selectedFile.type)) {
      setMessage("فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود.");
      return;
    }
    if (selectedFile.size < 1 || selectedFile.size > 5 * 1024 * 1024) {
      setMessage("حجم عکس باید بیشتر از صفر و حداکثر ۵ مگابایت باشد.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      form.append("file", selectedFile, "personnel-photo");
      form.append("folder", "personnel-photo");
      const response = await fetch("/api/files/upload", {
        method: "POST",
        headers: authHeaders(),
        body: form,
        cache: "no-store",
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body?.success || typeof body?.data?.url !== "string") {
        const errorMessage: Record<string, string> = {
          UPLOAD_SCAN_UNAVAILABLE: "سامانهٔ اسکن امنیتی فایل در دسترس نیست؛ عکس ارسال نشد.",
          INVALID_FILE: "محتوای تصویر معتبر نیست یا با قالب آن سازگار نیست.",
          FILE_TOO_LARGE: "حجم عکس از ۵ مگابایت بیشتر است.",
          PHOTO_REVIEW_PENDING: "عکس قبلی هنوز در صف بررسی است.",
        };
        setMessage(errorMessage[body?.error] || "بارگذاری امن عکس انجام نشد.");
        return;
      }
      const fileUrl = body.data.url as string;
      setUploadedUrl(fileUrl);
      await submitUploadedPhoto(fileUrl);
    } catch {
      setMessage("نتیجهٔ بارگذاری مشخص نیست؛ وضعیت را تازه کنید و تا روشن شدن نتیجه دوباره بارگذاری نکنید.");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <section className="surface-card p-5" aria-live="polite">در حال دریافت وضعیت احراز هویت…</section>;

  return (
    <div className="space-y-5">
      <section className="surface-card space-y-3 p-5" aria-labelledby="live-identity-title">
        <h2 id="live-identity-title" className="text-base font-bold text-text">احراز هویت زنده با شاهکار و PersonInfo</h2>
        <p className="text-sm leading-7 text-text-secondary">
          برای فعال‌سازی، مالکیت شمارهٔ موبایل حساب با شاهکار و سپس مشخصات هویتی با PersonInfo باید از مسیر تأییدشدهٔ API.ir بررسی شوند. این بررسی به معنی تضمین قبولی نیست و عکس یا مدارک قدیمی جایگزین آن نمی‌شوند.
        </p>
        {identityUnavailable ? (
          <Alert tone="warning" title="مسیر استعلام برای این حساب فعال نیست">
            این حساب در محیط مجاز استعلام زنده ثبت نشده یا سرویس در دسترس نیست. نتیجه‌ای از روی فرم مرورگر ساخته نمی‌شود؛ تا ثبت نتیجهٔ معتبر، ارسال عکس و دسترسی به پنل تخصصی قفل می‌ماند. برای فعال‌سازی محیط با پشتیبانی تماس بگیرید.
          </Alert>
        ) : identity ? (
          <>
            <p className="text-sm" role="status">وضعیت سرویس استعلام: {identityLabels[identity.status] ?? "وضعیت نامشخص"}</p>
            <ul className="space-y-1 text-xs text-text-secondary">
              <li>مالکیت موبایل شاهکار: {identityLabels[identity.steps?.find((item) => item.step === "shahkar")?.status ?? "NOT_STARTED"]}</li>
              <li>تطبیق مشخصات PersonInfo: {identityLabels[identity.steps?.find((item) => item.step === "person")?.status ?? "NOT_STARTED"]}</li>
            </ul>
            {identity.billing && (
              <IdentityBillingPanel
                canQuote={identity.freshOtp && identity.level === 0 && identity.status !== "MANUAL_REVIEW"}
                onUpdate={() => void refresh()}
              />
            )}
            {!identity.billing && identity.level === 0 && identity.status !== "PENDING" && (
              <Alert tone="info" title="ورود تازه با کد پیامکی لازم است">
                استعلام فقط از مسیر امن و مجاز اجرا می‌شود. اگر فرم پرداخت/استعلام در دسترس نیست، دوباره با کد پیامکی وارد شوید یا با پشتیبانی تماس بگیرید.
              </Alert>
            )}
            {identity.status === "VERIFIED" && !identityVerified && (
              <Alert tone="warning" title="نتیجهٔ سرویس هنوز در facts فعال‌سازی ثبت نشده است">
                نتیجهٔ هویتی به‌تنهایی مجوز پنل نیست. وضعیت را تازه کنید؛ اگر مرحلهٔ احراز همچنان باز بود، با پشتیبانی تماس بگیرید.
              </Alert>
            )}
          </>
        ) : null}
        <Button type="button" variant="outline" size="sm" loading={refreshing} onClick={() => void refresh()}>
          تازه‌کردن وضعیت احراز
        </Button>
      </section>

      <section className="surface-card space-y-3 p-5" aria-labelledby="personnel-photo-title">
        <h2 id="personnel-photo-title" className="text-base font-bold text-text">عکس پرسنلی خصوصی و بررسی ادمین</h2>
        <p className="text-sm leading-7 text-text-secondary">
          عکس فقط پس از تکمیل خدمت و استعلام هویت پذیرفته می‌شود، خصوصی ذخیره می‌شود و تا تأیید ادمین هیچ مجوزی برای پنل ایجاد نمی‌کند. قالب‌های مجاز JPEG، PNG و WebP و سقف حجم ۵ مگابایت است.
        </p>
        {!identityVerified ? (
          <Alert tone="info" title="ابتدا احراز هویت زنده را کامل کنید">
            پس از ثبت موفق شاهکار و PersonInfo، گزینهٔ ارسال عکس در همین صفحه فعال می‌شود.
          </Alert>
        ) : (
          <>
            <p className="text-sm" role="status">{photoStatus}</p>
            {photo?.fileUrl && (
              <div className="max-w-sm rounded-xl border border-border p-2">
                {/* Authenticated owner-scoped private preview. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.fileUrl} alt="عکس پرسنلی خصوصی ثبت‌شده" className="max-h-64 w-full rounded-lg object-contain" loading="lazy" />
              </div>
            )}
            {photo?.status === "rejected" && photo.rejectionReason && (
              <Alert tone="danger" title="دلیل رد عکس">{photo.rejectionReason}</Alert>
            )}
            {canUploadPhoto && (
              <div className="space-y-3">
                <label htmlFor="personnel-photo-file" className="block max-w-xl text-sm">
                  انتخاب عکس چهرهٔ خود (تا ۵ مگابایت)
                </label>
                <input
                  id="personnel-photo-file"
                  aria-label="انتخاب عکس چهرهٔ خود (تا ۵ مگابایت)"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="user"
                  disabled={busy}
                  onChange={(event) => chooseFile(event.currentTarget.files?.[0] ?? null)}
                  className="max-w-xl rounded-lg border border-border p-2"
                />
                {previewUrl && (
                  <div className="max-w-sm rounded-xl border border-border p-2">
                    {/* Local-only preview remains on this device until upload is submitted. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={previewUrl} alt="پیش‌نمایش محلی عکس انتخاب‌شده" className="max-h-64 w-full rounded-lg object-contain" />
                  </div>
                )}
                <Button type="button" loading={busy} disabled={!selectedFile && !uploadedUrl} onClick={() => void uploadAndSubmit()}>
                  {uploadedUrl ? "ثبت فایل خصوصی برای بررسی" : "بارگذاری خصوصی و ارسال برای بررسی"}
                </Button>
              </div>
            )}
          </>
        )}
      </section>
      {message && <p role="status" aria-live="polite" className="text-sm text-text-secondary">{message}</p>}
    </div>
  );
}
