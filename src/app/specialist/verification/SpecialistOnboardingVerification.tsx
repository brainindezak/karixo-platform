"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, CloudUpload, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ShamsiDatePicker } from "@/components/ui/ShamsiDatePicker";
import { authHeaders } from "@/components/auth/session";
import { canonicalBirthDate, canonicalNationalCode } from "@/core/identity/domain";
import {
  formatJalaliForApiIr,
  type JalaliDateParts,
} from "@/core/utils/jalali-calendar";
import { toEnglishNumber } from "@/core/utils/validation";
import { queryKeys } from "@/core/hooks/queries/keys";

type IdentityState = {
  mobile: string | null;
  nationalCodeMasked: string | null;
  nationalCodeLast4: string | null;
  birthDate: string | null;
  status: string;
  shahkarStatus: string;
  personInfoStatus: string;
  reasonCode: string | null;
  identityVerified: boolean;
  identityEverVerified: boolean;
  namesLocked: boolean;
  firstName: string | null;
  lastName: string | null;
  verifiedAt: string | null;
  expiresAt: string | null;
  // False only when the signed locked-identity read was unavailable and the
  // masked code / birth-date display fields degraded to null (see GET).
  lockedIdentityReadable?: boolean;
  providerConfigured: { shahkar: boolean; personInfo: boolean };
};
type OnboardingFacts = {
  hasServiceConfiguration: boolean;
  identityVerified: boolean;
  complete: boolean;
};
type PersonnelPhoto = {
  id: string;
  status: "pending" | "approved" | "rejected";
  rejectionReason: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  fileUrl: string;
} | null;

const acceptedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const photoLabels: Record<string, string> = {
  pending: "عکس به‌صورت خصوصی ارسال شده و در صف بررسی ادمین است",
  approved: "عکس پرسنلی تأیید شده است",
  rejected: "عکس پرسنلی رد شده است؛ دلیل بررسی را بخوانید و عکس تازه بفرستید",
};

// Distinct provider-failure messages (server error codes). A timeout or a
// credential failure must never read like an identity mismatch.
const providerErrorMessages: Record<string, string> = {
  PROVIDER_TIMEOUT: "پاسخ سرویس استعلام بیش از حد طول کشید؛ کمی بعد دوباره تلاش کنید.",
  PROVIDER_AUTH_FAILED: "احراز هویت سرویس استعلام ناموفق بوده است؛ با پشتیبانی تماس بگیرید.",
  PROVIDER_REJECTED: "سرویس استعلام درخواست را نپذیرفت؛ کمی بعد دوباره تلاش کنید.",
  PROVIDER_INVALID_RESPONSE: "پاسخ نامعتبر از سرویس استعلام دریافت شد؛ کمی بعد دوباره تلاش کنید.",
  PROVIDER_UNAVAILABLE: "سرویس استعلام در دسترس نیست؛ کمی بعد دوباره تلاش کنید.",
};

/**
 * Integrated specialist onboarding verification, in the exact order of the
 * registration flow:
 *   1. Shahkar — the registration mobile (read-only) matched against the
 *      national code the specialist enters here, via api.ir.
 *   2. PersonInfo — official identity inquiry via api.ir using the LOCKED
 *      national code / birth date from step 1. The returned official name
 *      becomes the account's permanent, non-editable legal name.
 *   3. Personnel photo — private upload reviewed by an admin. Deliberately
 *      NOT an activation prerequisite: steps 1 + 2 alone activate the panel.
 */
export function SpecialistOnboardingVerification({
  beforePersonnelPhoto,
}: {
  /**
   * Optional block rendered between the identity inquiries (Shahkar +
   * PersonInfo) and the personnel-photo upload — the merged
   * «احراز هویت و صلاحیت خدمت» page places the mandatory service-license
   * box there, at the end of the identity steps and before the photo.
   */
  beforePersonnelPhoto?: ReactNode;
} = {}) {
  const [identityState, setIdentityState] = useState<IdentityState | null>(null);
  const [onboardingFacts, setOnboardingFacts] = useState<OnboardingFacts | null>(null);
  const [photo, setPhoto] = useState<PersonnelPhoto>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // Per-resource read failures, tracked independently so one failing request
  // never blanks the others ( previously Promise.all discarded everything).
  const [identityReadFailed, setIdentityReadFailed] = useState(false);
  const [factsReadFailed, setFactsReadFailed] = useState(false);

  const [nationalCode, setNationalCode] = useState("");
  // Jalali {year, month, day} picked from the calendar — never free text.
  // The wire value is `formatJalaliForApiIr(birthDate)`, byte-identical to
  // what the server's canonicalBirthDate accepts and returns.
  const [birthDate, setBirthDate] = useState<JalaliDateParts | null>(null);
  const navigatedRef = useRef(false);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [shahkarBusy, setShahkarBusy] = useState(false);
  const [shahkarError, setShahkarError] = useState("");
  const [personBusy, setPersonBusy] = useState(false);
  const [personError, setPersonError] = useState("");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [photoDragOver, setPhotoDragOver] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMessage, setPhotoMessage] = useState("");

  const identityVerified = Boolean(identityState?.identityVerified);
  const shahkarVerified = identityState?.shahkarStatus === "verified";
  const serviceConfigured = Boolean(onboardingFacts?.hasServiceConfiguration);
  const activationComplete = Boolean(onboardingFacts?.complete);
  // Mission 9: the personal photo is optional trust evidence — submittable
  // after the service setup, with or without the identity inquiries.
  const canUploadPhoto = serviceConfigured && photo?.status !== "pending" && photo?.status !== "approved";
  const photoStatus = useMemo(() => (photo?.status ? photoLabels[photo.status] : "عکسی ثبت نشده است"), [photo?.status]);

  // Client validation mirrors the server canonicalizers exactly: the values
  // sent are the canonical forms (`canonicalNationalCode` /
  // `canonicalBirthDate`), so what the specialist selected is what arrives.
  const canonicalNational = canonicalNationalCode(nationalCode);
  const birthDateString = birthDate ? formatJalaliForApiIr(birthDate) : "";
  const canonicalBirth = birthDate ? canonicalBirthDate(birthDateString) : null;

  // A completed step must unlock the dashboard/nav immediately, not after
  // the 60s cache window: drop the server-derived surfaces so their next
  // read re-resolves from DB truth.
  const invalidateOnboardingSurfaces = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.specialistCapabilities.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.specialistOnboarding.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.specialistQualifications.all });
  }, [queryClient]);

  const fetchOnboardingFactsOnce = useCallback(async (): Promise<OnboardingFacts | null> => {
    try {
      const response = await fetch("/api/specialists/me/onboarding", {
        cache: "no-store",
        headers: authHeaders(),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.success) return null;
      return (body.data?.facts as OnboardingFacts | undefined) ?? null;
    } catch {
      return null;
    }
  }, []);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setRefreshing(true);
    try {
      // Each read settles independently: a failing photo/facts request must
      // never blank the identity state (registered mobile, provider flags),
      // and a failing identity read must never hide the photo state.
      const [identityResult, onboardingResult, photoResult] = await Promise.allSettled([
        fetch("/api/specialists/me/onboarding-identity", { cache: "no-store", headers: authHeaders(), signal }),
        fetch("/api/specialists/me/onboarding", { cache: "no-store", headers: authHeaders(), signal }),
        fetch("/api/specialists/me/personnel-photo", { cache: "no-store", headers: authHeaders(), signal }),
      ]);
      const parse = async (result: PromiseSettledResult<Response>) => {
        if (result.status !== "fulfilled") return null;
        const body = await result.value.json().catch(() => null);
        return result.value.ok && body?.success ? body : null;
      };
      const [identityBody, onboardingBody, photoBody] = await Promise.all([
        parse(identityResult), parse(onboardingResult), parse(photoResult),
      ]);
      if (signal?.aborted) return;

      if (identityBody) {
        setIdentityState(identityBody.data as IdentityState);
        setIdentityReadFailed(false);
      } else {
        setIdentityReadFailed(true);
      }

      if (onboardingBody) {
        setFactsReadFailed(false);
        const facts = onboardingBody.data?.facts as OnboardingFacts | undefined;
        if (facts) {
          setOnboardingFacts(facts);
        } else {
          const completed: string[] = onboardingBody.data?.completedSteps ?? [];
          setOnboardingFacts({
            hasServiceConfiguration: completed.includes("services"),
            identityVerified: completed.includes("identity"),
            complete: completed.includes("complete"),
          });
        }
      } else {
        setFactsReadFailed(true);
      }

      if (photoBody) {
        // New per-kind shape; `personal` is this section's photo.
        setPhoto(((photoBody.data?.personal ?? photoBody.data?.photo ?? null) as PersonnelPhoto | null));
        setPhotoMessage("");
      } else {
        setPhotoMessage("وضعیت عکس دریافت نشد؛ برای بارگذاری ابتدا صفحه را تازه کنید.");
      }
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

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const runShahkar = async () => {
    // Client-side completeness guard only — the server re-validates everything
    // and always reads the mobile from the registered account, never the client.
    if (!identityState?.mobile) {
      setShahkarError("شماره موبایل در حساب ثبت نشده است؛ با پشتیبانی تماس بگیرید.");
      return;
    }
    if (!nationalCode) {
      setShahkarError("کد ملی را وارد کنید.");
      return;
    }
    if (!canonicalNational) {
      setShahkarError("کد ملی باید دقیقاً ۱۰ رقم باشد و رقم‌هایش معتبر باشند؛ لطفاً دوباره بررسی کنید.");
      return;
    }
    if (!birthDate) {
      setShahkarError("تاریخ تولد را از تقویم شمسی انتخاب کنید.");
      return;
    }
    if (!canonicalBirth) {
      setShahkarError("تاریخ تولد انتخاب‌شده معتبر نیست؛ آن را دوباره از تقویم انتخاب کنید.");
      return;
    }
    setShahkarBusy(true);
    setShahkarError("");
    try {
      const response = await fetch("/api/specialists/me/onboarding-identity", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ action: "shahkar", nationalCode: canonicalNational, birthDate: canonicalBirth }),
      });
      const body = await response.json().catch(() => ({}));
      if (body?.data) setIdentityState(body.data as IdentityState);
      if (!response.ok) {
        setShahkarError(providerErrorMessages[String(body?.error ?? "")] || body.message || "نتیجهٔ استعلام دریافت نشد؛ دوباره تلاش کنید.");
        return;
      }
      await refresh();
      invalidateOnboardingSurfaces();
    } catch {
      setShahkarError("پاسخ استعلام دریافت نشد؛ وضعیت را تازه کنید و دوباره تلاش کنید.");
      await refresh();
    } finally {
      setShahkarBusy(false);
    }
  };

  const runPersonInfo = async () => {
    setPersonBusy(true);
    setPersonError("");
    try {
      const response = await fetch("/api/specialists/me/onboarding-identity", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ action: "personinfo" }),
      });
      const body = await response.json().catch(() => ({}));
      if (body?.data) setIdentityState(body.data as IdentityState);
      if (!response.ok) {
        setPersonError(providerErrorMessages[String(body?.error ?? "")] || body.message || "نتیجهٔ استعلام دریافت نشد؛ دوباره تلاش کنید.");
        await refresh();
        return;
      }
      await refresh();
      invalidateOnboardingSurfaces();
      // Mission 9: identity is an OPTIONAL trust step — stay on the trust
      // center and show the earned tag/points in place; never redirect.
    } catch {
      setPersonError("پاسخ استعلام دریافت نشد؛ وضعیت را تازه کنید و دوباره تلاش کنید.");
      await refresh();
    } finally {
      setPersonBusy(false);
    }
  };

  const chooseFile = (file: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
    setSelectedFile(file);
    setUploadedUrl(null);
    setPhotoMessage("");
  };

  const submitUploadedPhoto = async (fileUrl: string) => {
    setPhotoBusy(true);
    setPhotoMessage("");
    try {
      const response = await fetch("/api/specialists/me/personnel-photo", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ fileUrl }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setPhotoMessage(body.message || "ثبت عکس تأیید نشد؛ وضعیت را تازه کنید و از بارگذاری دوباره خودداری کنید.");
        if (response.status === 409) {
          await refresh();
          if (body.error === "PHOTO_REVIEW_PENDING" || body.error === "PHOTO_ALREADY_APPROVED") {
            setUploadedUrl(null);
            setSelectedFile(null);
          }
        }
        return;
      }
      setPhotoMessage(body.message || "عکس برای بررسی خصوصی ثبت شد.");
      setUploadedUrl(null);
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      await refresh();
    } catch {
      setPhotoMessage("پاسخ ثبت دریافت نشد؛ ابتدا وضعیت عکس را تازه کنید و از بارگذاری فایل تازه خودداری کنید.");
      await refresh();
    } finally {
      setPhotoBusy(false);
    }
  };

  const uploadAndSubmit = async () => {
    if (uploadedUrl) return submitUploadedPhoto(uploadedUrl);
    if (!selectedFile || photoBusy || !canUploadPhoto) return;
    if (!acceptedTypes.has(selectedFile.type)) {
      setPhotoMessage("فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود.");
      return;
    }
    if (selectedFile.size < 1 || selectedFile.size > 5 * 1024 * 1024) {
      setPhotoMessage("حجم عکس باید بیشتر از صفر و حداکثر ۵ مگابایت باشد.");
      return;
    }
    setPhotoBusy(true);
    setPhotoMessage("");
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
        setPhotoMessage(errorMessage[body?.error] || "بارگذاری امن عکس انجام نشد.");
        return;
      }
      const fileUrl = body.data.url as string;
      setUploadedUrl(fileUrl);
      await submitUploadedPhoto(fileUrl);
    } catch {
      setPhotoMessage("نتیجهٔ بارگذاری مشخص نیست؛ وضعیت را تازه کنید و تا روشن شدن نتیجه دوباره بارگذاری نکنید.");
      await refresh();
    } finally {
      setPhotoBusy(false);
    }
  };

  if (loading) return <section className="surface-card p-5" aria-live="polite">در حال دریافت وضعیت احراز هویت…</section>;

  const shahkarReady = Boolean(identityState?.providerConfigured.shahkar);
  const personInfoReady = Boolean(identityState?.providerConfigured.shahkar && identityState?.providerConfigured.personInfo);
  const lockedDisplayDegraded = identityState?.lockedIdentityReadable === false;
  const mobileMissing = Boolean(identityState) && !identityState?.mobile;
  // The exact reason the Shahkar inquiry cannot run yet, shown next to the
  // button instead of a silently disabled control. The server re-validates
  // the mobile (always from the registered account) and every input anyway.
  const shahkarBlockReason = shahkarBusy
    ? null
    : !identityState
      ? "وضعیت حساب هنوز دریافت نشده است؛ «تازه‌کردن وضعیت احراز» را بزنید."
      : !identityState.mobile
        ? "شماره موبایل در حساب ثبت نشده است؛ با پشتیبانی تماس بگیرید."
        : !shahkarReady
          ? "اتصال سرویس استعلام در این محیط فعال نیست."
          : !nationalCode || !birthDate
            ? "برای بررسی تطابق، کد ملی را وارد و تاریخ تولد را از تقویم انتخاب کنید."
            : !canonicalNational
              ? "کد ملی باید دقیقاً ۱۰ رقم و معتبر باشد."
              : !canonicalBirth
                ? "تاریخ تولد معتبر نیست؛ آن را از تقویم انتخاب کنید."
                : null;
  const canRunShahkar = !shahkarBlockReason;

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <Button type="button" variant="outline" size="sm" loading={refreshing} onClick={() => void refresh()}>
          تازه‌کردن وضعیت احراز
        </Button>
      </div>

      {/* ─── Step 1: Shahkar ─────────────────────────────────────────── */}
      <section className="surface-card space-y-3 p-5" aria-labelledby="shahkar-title">
        <h2 id="shahkar-title" className="text-base font-bold text-text">گام ۱ — تطبیق موبایل و کد ملی (شاهکار)</h2>
        <p className="text-sm leading-7 text-text-secondary">
          مالکیت شمارهٔ موبایل حساب شما با کد ملی از طریق سرویس شاهکار (API.ir) بررسی می‌شود. شماره موبایل از هنگام ثبت‌نام آمده و قابل تغییر نیست.
        </p>
        {shahkarError && <Alert tone="danger" title="نتیجهٔ گام اول">{shahkarError}</Alert>}
        {identityReadFailed && (
          <Alert tone="danger" title="وضعیت حساب دریافت نشد">
            اطلاعات حساب و وضعیت احراز از سرور خوانده نشد. اتصال اینترنت را بررسی کنید و با دکمهٔ «تازه‌کردن وضعیت احراز» بالای همین بخش دوباره تلاش کنید.
          </Alert>
        )}
        {lockedDisplayDegraded && (
          <Alert tone="warning" title="نمایش اطلاعات ثبت‌شده موقتاً ناقص است">
            خواندن مقادیر قفل‌شدهٔ هویتی (کد ملی و تاریخ تولد ثبت‌شده) در حال حاضر ممکن نیست و به‌جای آن‌ها «—» نمایش داده می‌شود. شمارهٔ موبایل حساب همچنان از اطلاعات حساب خوانده می‌شود.
          </Alert>
        )}
        {mobileMissing && (
          <Alert tone="warning" title="شماره موبایل در حساب ثبت نشده است">
            شمارهٔ موبایل هنگام ثبت‌نام در حساب ذخیره نشده است؛ برای تکمیل احراز هویت با پشتیبانی تماس بگیرید.
          </Alert>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="شماره موبایل (از ثبت‌نام)"
            value={identityState?.mobile ?? "—"}
            readOnly
            disabled
            dir="ltr"
            hint="این شماره ثابت است و از حساب شما خوانده می‌شود."
          />
          {shahkarVerified ? (
            <>
              <Input
                label="کد ملی ثبت‌شده"
                value={identityState?.nationalCodeMasked ?? "—"}
                readOnly
                disabled
                dir="ltr"
                hint="کد ملی پس از تطبیق موفق قفل می‌شود و در گام بعد بدون تغییر استفاده می‌شود."
              />
              <Input
                label="تاریخ تولد ثبت‌شده (شمسی)"
                value={identityState?.birthDate ?? "—"}
                readOnly
                disabled
                dir="ltr"
              />
            </>
          ) : (
            <>
              <Input
                label="کد ملی"
                value={nationalCode}
                onChange={(event) => {
                  // Persian/Arabic digits are accepted and normalized to
                  // Latin digits as typed; anything else is dropped, and
                  // the value is capped at exactly 10 digits.
                  setNationalCode(toEnglishNumber(event.target.value).replace(/[^\d]/g, "").slice(0, 10));
                  setShahkarError("");
                }}
                inputMode="numeric"
                autoComplete="off"
                dir="ltr"
                placeholder="0000000000"
                error={
                  nationalCode.length === 10 && !canonicalNational
                    ? "این کد ملی معتبر نیست."
                    : undefined
                }
                hint="کد ملی ۱۰ رقمی متعلق به صاحب همین شماره موبایل؛ ارقام فارسی هم پذیرفته می‌شوند."
                disabled={shahkarBusy}
              />
              <ShamsiDatePicker
                label="تاریخ تولد (شمسی)"
                value={birthDate}
                onChange={(next) => {
                  setBirthDate(next);
                  setShahkarError("");
                }}
                disabled={shahkarBusy}
                hint="از تقویم شمسی انتخاب کنید؛ همان تاریخی که انتخاب کرده‌اید ارسال می‌شود."
              />
            </>
          )}
        </div>
        {shahkarVerified ? (
          <Alert tone="success" title="گام اول کامل شد">تطبیق موبایل و کد ملی با شاهکار تأیید شده است.</Alert>
        ) : (
          <>
            {identityState && !shahkarReady && (
              <Alert tone="warning" title="سرویس استعلام در دسترس نیست">
                در حال حاضر اتصال به سرویس استعلام هویتی برقرار نیست و نتیجه‌ای ساخته نمی‌شود. کمی بعد دوباره تلاش کنید یا با پشتیبانی تماس بگیرید.
              </Alert>
            )}
            <Button
              type="button"
              loading={shahkarBusy}
              disabled={shahkarBusy || !canRunShahkar}
              onClick={() => void runShahkar()}
            >
              بررسی تطابق با شاهکار
            </Button>
            {shahkarBlockReason && (
              <p className="text-sm text-text-secondary" role="status">{shahkarBlockReason}</p>
            )}
          </>
        )}
      </section>

      {/* ─── Step 2: PersonInfo ──────────────────────────────────────── */}
      <section className="surface-card space-y-3 p-5" aria-labelledby="personinfo-title">
        <h2 id="personinfo-title" className="text-base font-bold text-text">گام ۲ — استعلام اطلاعات هویتی (PersonInfo)</h2>
        <p className="text-sm leading-7 text-text-secondary">
          مشخصات هویتی شما با کد ملی‌ای که در گام اول ثبت شد (بدون تغییر) از ثبت احوال استعلام می‌شود. نام و نام خانوادگی رسمی شما همان نتیجهٔ این استعلام است و پس از آن قابل تغییر نیست.
        </p>
        {personError && <Alert tone="danger" title="نتیجهٔ گام دوم">{personError}</Alert>}
        {identityVerified ? (
          <div className="space-y-3">
            <Alert tone="success" title="هویت شما تأیید شد">
              نام و نام خانوادگی رسمی (از استعلام ثبت احوال):{" "}
              <strong>{identityState?.firstName ?? ""} {identityState?.lastName ?? ""}</strong>
              {" "}— این نام‌ها در همهٔ پروفایل شما ثابت و غیرقابل تغییرند و شمارهٔ موبایل حساب نیز همان {identityState?.mobile ?? ""} است.
            </Alert>
            {activationComplete ? (
              <Link
                href="/specialist/dashboard"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-accent/20 transition-colors hover:bg-accent-hover"
              >
                ورود به میز کار
              </Link>
            ) : (
              <Alert tone="success" title="هویت شما تایید شد">
                استعلام هویت کامل شد و برچسب «هویت تایید شده» گرفتید. فعالیت شما از قبل آزاد بود و هست. برای فعال‌سازی کامل، انتخاب خدمت و تنظیمات نحوهٔ ارائه را در{" "}
                <Link href="/specialist/services" className="font-bold text-accent hover:underline">صفحهٔ خدمات</Link>{" "}
                تکمیل کنید.
              </Alert>
            )}
          </div>
        ) : shahkarVerified ? (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="کد ملی (ثبت‌شده در گام ۱)" value={identityState?.nationalCodeMasked ?? "—"} readOnly disabled dir="ltr" />
              <Input label="تاریخ تولد (ثبت‌شده در گام ۱)" value={identityState?.birthDate ?? "—"} readOnly disabled dir="ltr" />
            </div>
            <Button
              type="button"
              loading={personBusy}
              disabled={personBusy || !personInfoReady}
              onClick={() => void runPersonInfo()}
            >
              استعلام اطلاعات هویتی
            </Button>
            {!personInfoReady && (
              <Alert tone="warning" title="سرویس استعلام در دسترس نیست">
                در حال حاضر اتصال به سرویس استعلام هویتی برقرار نیست. کمی بعد دوباره تلاش کنید یا با پشتیبانی تماس بگیرید.
              </Alert>
            )}
          </div>
        ) : (
          <Alert tone="info" title="ابتدا گام اول را کامل کنید">
            پس از تأیید شاهکار، استعلام PersonInfo با همان کد ملی ثبت‌شده انجام می‌شود.
          </Alert>
        )}
      </section>

      {/* Mandatory per-service license box (only for regulated services) —
          rendered by the merged identity page at the end of the identity
          steps, BEFORE the personnel-photo upload. */}
      {beforePersonnelPhoto}

      {/* ─── Step 3: Personnel photo ────────── */}
      <section className="surface-card space-y-3 p-5" aria-labelledby="personnel-photo-title">
        <h2 id="personnel-photo-title" className="text-base font-bold text-text">عکس پرسنلی و تایید چهره</h2>
        <p className="text-sm leading-7 text-text-secondary">
          عکس پرسنلی شما کاملاً خصوصی می‌ماند و هرگز به‌صورت عمومی نمایش داده نمی‌شود؛ پس از بررسی کارشناس، برچسب «عکس پرسنلی بررسی‌شده» می‌گیرید و امتیاز اعتماد این بخش کامل می‌شود. قالب‌های مجاز JPEG، PNG و WebP و سقف حجم ۵ مگابایت است.
        </p>
        {factsReadFailed ? (
          <Alert tone="warning" title="وضعیت خدمات دریافت نشد">
            اطلاعات تنظیمات خدمت از سرور خوانده نشد؛ با دکمهٔ «تازه‌کردن وضعیت احراز» بالای همین بخش دوباره تلاش کنید. احراز هویت دو گام بالا مستقل از این تنظیم انجام می‌شود.
          </Alert>
        ) : !serviceConfigured ? (
          <Alert tone="info" title="ابتدا تنظیمات خدمت را ذخیره کنید">
            ارسال عکس پس از ثبت خدمت اصلی و نحوهٔ ارائه در{" "}
            <Link href="/specialist/services" className="font-bold text-accent hover:underline">صفحهٔ خدمات</Link>{" "}
            فعال می‌شود. (احراز هویت دو گام بالا مستقل از این تنظیم انجام می‌شود.)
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
                {/* Drag-and-drop target: the label itself is the native file-picker trigger (htmlFor) */}
                {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
                <label
                  htmlFor="personnel-photo-file"
                  onDragOver={(event) => { event.preventDefault(); if (!photoBusy) setPhotoDragOver(true); }}
                  onDragLeave={() => setPhotoDragOver(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setPhotoDragOver(false);
                    if (photoBusy) return;
                    chooseFile(event.dataTransfer.files?.[0] ?? null);
                  }}
                  className={`block w-full max-w-xl cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-colors focus-within:outline-none focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 ${
                    photoDragOver
                      ? "border-primary bg-primary/10"
                      : "border-border bg-surface hover:border-primary/60 hover:bg-primary/5"
                  } ${photoBusy ? "pointer-events-none opacity-60" : ""}`}
                >
                  <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Camera className="h-7 w-7" aria-hidden />
                  </span>
                  <span className="block text-base font-semibold text-foreground">
                    {selectedFile ? selectedFile.name : "عکس پرسنلی خود را انتخاب کنید"}
                  </span>
                  <span className="mt-1 block text-sm text-text-secondary">
                    عکس چهرهٔ خودتان، تا ۵ مگابایت — JPG، PNG یا WebP
                  </span>
                  <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-primary/90">
                    <CloudUpload className="h-4 w-4" aria-hidden />
                    {photoBusy ? "در حال پردازش…" : photo?.fileUrl ? "انتخاب عکس جدید" : "انتخاب عکس از دستگاه"}
                  </span>
                </label>
                <p className="max-w-xl text-xs text-text-secondary">
                  همچنین می‌توانید عکس را با کشیدن و رها کردن در همین بخش بیاورید، یا روی موبایل از دوربین سلفی استفاده کنید.
                </p>
                <input
                  id="personnel-photo-file"
                  aria-label="انتخاب عکس چهرهٔ خود (تا ۵ مگابایت)"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="user"
                  disabled={photoBusy}
                  onChange={(event) => chooseFile(event.currentTarget.files?.[0] ?? null)}
                  className="sr-only"
                />
                {previewUrl && (
                  <div className="max-w-sm rounded-xl border border-border p-2">
                    {/* Local-only preview remains on this device until upload is submitted. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={previewUrl} alt="پیش‌نمایش محلی عکس انتخاب‌شده" className="max-h-64 w-full rounded-lg object-contain" />
                    <div className="mt-2 flex items-center justify-between gap-2 px-1 pb-1">
                      <span className="truncate text-xs text-text-secondary">{selectedFile?.name}</span>
                      <button
                        type="button"
                        disabled={photoBusy}
                        onClick={() => chooseFile(null)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-3 py-1 text-xs font-medium text-text-secondary transition hover:border-danger/50 hover:text-danger disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        حذف و انتخاب دوباره
                      </button>
                    </div>
                  </div>
                )}
                <Button type="button" loading={photoBusy} disabled={photoBusy || (!selectedFile && !uploadedUrl)} onClick={() => void uploadAndSubmit()}>
                  {uploadedUrl ? "ثبت فایل خصوصی برای بررسی" : "بارگذاری خصوصی و ارسال برای بررسی"}
                </Button>
              </div>
            )}
          </>
        )}
        {photoMessage && <p role="status" aria-live="polite" className="text-sm text-text-secondary">{photoMessage}</p>}
      </section>

    </div>
  );
}
