"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authHeaders } from "@/components/auth/session";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import {
  ShieldCheck, Award, CheckCircle, Clock, XCircle,
  FileText, User, Sparkles, ArrowLeft,
  BadgeCheck, Scale, Briefcase,
} from "lucide-react";
import { formatJalaliDate } from "@/core/utils/jalali";
import { uploadImageDetailed } from "@/core/utils/image";
import { SpecialistOnboardingVerification } from "../verification/SpecialistOnboardingVerification";
import type { VerificationPolicy, VerificationPolicyRequirement } from "@/core/trust/verificationPolicy";

interface TrustComponent { points: number; max: number; done: boolean; detailFa: string; source: string }
type PhotoState = { id: string; photoKind: string; status: string; rejectionReason: string | null; submittedAt: string; reviewedAt: string | null; fileUrl: string } | null;
interface TrustData {
  professionalTrust: {
    score: number;
    breakdown: { components: Record<string, TrustComponent>; computedAt: string } | null;
    tags: { key: string; labelFa: string }[];
    updatedAt: string | null;
  };
  suggestions: { key: string; titleFa: string; bodyFa: string; href: string; pointsAvailable: number }[];
  identityInquiries: {
    status: string; verified: boolean; lastSuccessfulCheckAt: string | null;
    shahkar: { status: string; lastCheckedAt: string | null };
    personInfo: { status: string; lastCheckedAt: string | null };
  };
  photos: { personal: PhotoState; profile: PhotoState };
  portfolio: { id: string; title: string; description: string | null; imageUrl: string | null; reviewStatus: string; rejectionReason: string | null; submittedAt: string }[];
  documents: { id: string; documentType: string; status: string; fileUrl: string; expiresAt: string | null; rejectionReason: string | null; reviewedAt: string | null; submittedAt: string }[];
  stats: { completedJobs: number; totalReviews: number; rating: number; cancelledJobs: number; noShowCount: number };
  trustScore: number;
}

interface QualService {
  serviceId: string;
  serviceSlug: string;
  serviceName: string;
  categoryName: string | null;
  claimActive: boolean;
  serviceRegistration?: { configured: boolean; deliveryModes: string[] };
  risk: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | null;
  riskLabelFa: string | null;
  requiresLicense: boolean;
  evidenceHints: string[];
  status: string;
  statusLabelFa: string;
  qualified: boolean;
  eligibilityCode: string;
  nextActionFa: string;
  expiresAt: string | null;
  reviewNote: string | null;
}

interface QualData {
  identity: { approved: boolean; licenseApproved: boolean };
  summary: {
    totalServices: number; approved: number; pending: number; reviewRequired: number;
    rejected: number; suspended: number; needsLicense: number; unconfiguredServices: number; actionRequired: number;
  };
  services: QualService[];
}

const COMPONENT_LABELS: Record<string, string> = {
  identity: "استعلام هویت (شاهکار + اطلاعات هویتی)",
  profilePhoto: "عکس پروفایل تاییدشده",
  personalPhoto: "عکس پرسنلی تاییدشده (خصوصی)",
  introduction: "معرفی حرفه‌ای",
  portfolio: "نمونه‌کارهای تاییدشده",
  documents: "مدارک و گواهینامه‌های تاییدشده",
  experience: "سابقه کاری",
  activitySettings: "تنظیمات فعالیت (خدمت + حالت ارائه)",
};

/**
 * امتیاز اعتماد طبق ساختار جدید صفحه طبقه‌بندی می‌شود — همان کلیدها و وزن‌های
 * سرور، فقط در چهار گروه خوانا: هویت / صلاحیت خدمت و مدارک / رزومه و
 * نمونه‌کار / پروفایل و فعالیت.
 */
const SCORE_GROUPS: { titleFa: string; keys: string[] }[] = [
  { titleFa: "احراز هویت", keys: ["identity", "personalPhoto"] },
  { titleFa: "صلاحیت خدمت، مدارک و سابقه", keys: ["documents", "experience"] },
  { titleFa: "رزومه و نمونه‌کار", keys: ["introduction", "portfolio"] },
  { titleFa: "پروفایل و تنظیمات فعالیت", keys: ["profilePhoto", "activitySettings"] },
];

function ReviewBadge({ status }: { status: string }) {
  if (status === "approved") return <Badge variant="success" size="sm"><CheckCircle size={11} /> تایید شده</Badge>;
  if (status === "rejected") return <Badge variant="danger" size="sm"><XCircle size={11} /> رد شده</Badge>;
  return <Badge variant="warning" size="sm"><Clock size={11} /> در انتظار بررسی</Badge>;
}

type LicenseDocState = { status: string; rejectionReason: string | null } | null;

/**
 * کادر «مجوز الزامی خدمت» — فقط وقتی خدمت انتخاب‌شده طبق طبقه‌بندی/سطح‌بندی
 * نیازمند مجوز قانونی است نمایش داده می‌شود و در پایان مراحل هویت، قبل از
 * بارگذاری عکس پرسنلی قرار می‌گیرد.
 */
function LicenseRequiredBox({
  services, licenseDoc, licenseApproved, busy, onUpload,
}: {
  services: QualService[];
  licenseDoc: LicenseDocState;
  licenseApproved: boolean;
  busy: string | null;
  onUpload: (documentType: "license" | "certificate", file: File) => void;
}) {
  const licensed = services.filter((s) => s.requiresLicense);
  if (licensed.length === 0) return null;

  const names = [...new Set(licensed.map((s) => s.serviceName))].join("، ");
  const approved = licenseApproved || licenseDoc?.status === "approved";
  const pending = !approved && licenseDoc?.status === "pending";
  const rejected = !approved && !pending && licenseDoc?.status === "rejected";

  return (
    <section
      aria-labelledby="service-license-title"
      className={`rounded-3xl border-2 p-6 space-y-4 ${
        approved
          ? "border-emerald-500/40 bg-emerald-500/10"
          : "border-amber-500/50 bg-amber-500/10"
      }`}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 id="service-license-title" className="text-base font-black flex items-center gap-2">
          <Scale size={18} className={approved ? "text-emerald-300" : "text-amber-300"} />
          مجوز قانونی خدمت
        </h2>
        {approved ? (
          <Badge variant="success" size="sm"><CheckCircle size={11} /> مجوز تایید شده</Badge>
        ) : (
          <Badge variant="danger" size="sm">الزامی</Badge>
        )}
      </div>
      <p className={`text-xs leading-7 ${approved ? "text-emerald-100" : "text-amber-100"}`}>
        خدمت انتخاب‌شدهٔ شما «{names}» طبق طبقه‌بندی و سطح‌بندی کاریکسو در ردهٔ
        فعالیت‌های دارای مجوز قانونی قرار می‌گیرد. برای ثبت صلاحیت این خدمت،
        تصویر پروانه کسب یا مجوز قانونی معتبر خود را بارگذاری کنید؛ پس از بررسی
        و تأیید کارشناس، صلاحیت خدمت شما فعال می‌شود و می‌توانید آن را در بخش
        «صلاحیت خدمات» همین صفحه پیگیری کنید.
      </p>
      {approved && (
        <p className="text-xs font-bold text-emerald-200 flex items-center gap-1.5">
          <CheckCircle size={14} /> مجوز قانونی شما تایید شده است؛ صلاحیت خدمت در بخش پایین همین صفحه قابل مشاهده است.
        </p>
      )}
      {pending && (
        <p className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
          <Clock size={14} /> مجوز ارسالی شما در صف بررسی کارشناس است؛ نتیجه پس از بررسی در همین بخش نمایش داده می‌شود.
        </p>
      )}
      {rejected && licenseDoc?.rejectionReason && (
        <Alert tone="danger" title="مجوز قبلی تایید نشد">
          دلیل: {licenseDoc.rejectionReason} — تصویر اصلاح‌شدهٔ پروانه یا مجوز معتبر را دوباره بارگذاری کنید.
        </Alert>
      )}
      {!approved && !pending && (
        <div className="flex gap-2 flex-wrap items-center">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-zinc-950 px-4 py-2.5 text-xs font-black">
            <FileText size={14} />
            {busy === "doc:license" ? "در حال ثبت…" : rejected ? "بارگذاری دوبارهٔ مجوز قانونی" : "بارگذاری پروانه / مجوز قانونی"}
            <input
              type="file"
              aria-label="بارگذاری پروانه یا مجوز قانونی خدمت (الزامی)"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              disabled={busy === "doc:license"}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload("license", f); e.target.value = ""; }}
            />
          </label>
          <span className="text-[11px] text-amber-200/80">تصویر واضح پروانه کسب یا مجوز معتبر — JPEG، PNG، WebP یا PDF تا ۵ مگابایت</span>
        </div>
      )}
      {!approved && (
        <div className="flex gap-2 flex-wrap items-center border-t border-amber-500/20 pt-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-2xl border border-amber-500/40 px-3.5 py-2 text-[11px] font-bold text-amber-100 hover:bg-amber-500/10">
            <BadgeCheck size={13} />
            {busy === "doc:certificate" ? "در حال ثبت…" : "افزودن گواهینامه تخصصی (اختیاری)"}
            <input
              type="file"
              aria-label="بارگذاری گواهینامه تخصصی (اختیاری)"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              disabled={busy === "doc:certificate"}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload("certificate", f); e.target.value = ""; }}
            />
          </label>
          <span className="text-[11px] text-amber-200/70">گواهینامهٔ تخصصی مرتبط، امتیاز اعتماد بیشتری می‌سازد.</span>
        </div>
      )}
    </section>
  );
}

/**
 * کادر «مدارک و مجوزها و سوابق کاری مستند» — تنها بخش شواهدی باقی‌ماندهٔ
 * صفحهٔ هویت؛ بعد از گام دوم احراز هویت و درست قبل از آپلود عکس پرسنلی
 * قرار می‌گیرد و پایان صفحه همان آپلود عکس پرسنلی است. مدارک تکمیلی از
 * پروفایل مدیریت می‌شوند و سابقهٔ کاری مستند هر خدمت با وضعیت سمت سرور
 * همین‌جا نمایش داده می‌شود؛ تأیید هر دو امتیاز اعتماد می‌سازد.
 */
function DocumentsAndHistoryBox({
  historyRequirements,
}: {
  historyRequirements: VerificationPolicyRequirement[];
}) {
  return (
    <section
      aria-labelledby="documents-history-title"
      className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4"
    >
      <div>
        <h2 id="documents-history-title" className="text-base font-black flex items-center gap-2">
          <Briefcase size={18} className="text-emerald-300" />
          مدارک و مجوزها و سوابق کاری مستند
        </h2>
        <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-500">
          مدارک تکمیلی و سابقهٔ کاری مستند، شواهد اعتماد حرفه‌ای شما هستند؛
          بارگذاری و تأیید آن‌ها امتیاز اعتماد را افزایش می‌دهد و به مشتریان
          در انتخاب متخصص کمک می‌کند.
        </p>
      </div>

      {historyRequirements.map((evidence) => (
        <article key={evidence.key} className="rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-bold">{evidence.labelFa}</h3>
                <Badge variant={evidence.required ? "danger" : "default"} size="sm">
                  {evidence.required ? "الزامی" : "اختیاری"}
                </Badge>
                {evidence.done ? (
                  <Badge variant="success" size="sm">تکمیل شده</Badge>
                ) : evidence.required ? (
                  <Badge variant="warning" size="sm">لازم است</Badge>
                ) : (
                  <Badge variant="default" size="sm">اختیاری / در صورت وجود</Badge>
                )}
              </div>
              {evidence.serviceName && <p className="text-[11px] text-zinc-500">خدمت: {evidence.serviceName}</p>}
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                سابقهٔ کاری و سال‌های تجربه در بخش پروفایل ثبت می‌شود.
              </p>
              {evidence.evidenceHintFa && evidence.evidenceHintFa !== evidence.labelFa && (
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{evidence.evidenceHintFa}</p>
              )}
            </div>
            <Link href="/specialist/profile#about" className="shrink-0">
              <Button size="sm" variant="outline">تکمیل سابقه در پروفایل</Button>
            </Link>
          </div>
        </article>
      ))}

      <article className="rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-bold flex items-center gap-1.5">
                <FileText size={13} className="text-emerald-300" />
                مدارک و مجوزهای تکمیلی (اختیاری)
              </h3>
              <Badge variant="default" size="sm">اختیاری</Badge>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
              کارت ملی هوشمند، پروانه کسب یا مجوز صنفی و گواهینامه‌های تخصصی در
              پروفایل بارگذاری می‌شوند؛ پس از تأیید امتیاز اعتماد می‌گیرند و
              برای فعال‌سازی خدمت لازم نیستند.
            </p>
          </div>
          <Link href="/specialist/profile#documents" className="shrink-0">
            <Button size="sm" variant="outline">مدیریت مدارک در پروفایل</Button>
          </Link>
        </div>
      </article>
    </section>
  );
}

export default function SpecialistIdentityPage() {
  const [data, setData] = useState<TrustData | null>(null);
  const [loading, setLoading] = useState(true);
  const [quals, setQuals] = useState<QualData | null>(null);
  const [evidenceRequirements, setEvidenceRequirements] = useState<VerificationPolicy["evidenceRequirements"] | null>(null);
  const [loadError, setLoadError] = useState<{ messageFa: string; nextAction: string | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/specialists/me/trust", { headers: authHeaders(), cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setData(json.data as TrustData);
        setLoadError(null);
        return;
      }
      // A failed trust payload must never blank the identity page: the
      // score card degrades to an inline error while identity inquiries,
      // the license box and the competency section keep working.
      const code = typeof json?.error === "string" ? json.error : "";
      const nextAction =
        typeof json?.nextAction === "string" && json.nextAction.startsWith("/")
          ? json.nextAction
          : null;
      setLoadError({
        messageFa:
          code === "ONBOARDING_REQUIRED"
            ? "برای مشاهدهٔ امتیاز اعتماد و وضعیت مدارک، ابتدا انتخاب خدمت و نحوهٔ ارائه را تکمیل کنید. بقیهٔ بخش‌های همین صفحه (هویت و صلاحیت خدمات) فعال‌اند."
            : (typeof json?.message === "string" && json.message) ||
              "دریافت اطلاعات اعتماد انجام نشد؛ بخش‌های هویت و صلاحیت خدمات همچنان قابل استفاده‌اند.",
        nextAction,
      });
    } catch {
      setLoadError({
        messageFa: "ارتباط با سرور برقرار نشد؛ بخش‌های هویت و صلاحیت خدمات همچنان قابل استفاده‌اند.",
        nextAction: null,
      });
    } finally { setLoading(false); }
  }, []);

  const loadQuals = useCallback(async () => {
    try {
      const res = await fetch("/api/specialists/me/qualifications", { headers: authHeaders(), cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (json?.success) setQuals(json.data as QualData);
    } catch { /* license box stays hidden until qualifications load */ }
    // Per-service evidence requirements (history / portfolio / references)
    // come from the same server-derived policy the documents use.
    try {
      const res = await fetch("/api/specialists/me", { headers: authHeaders(), cache: "no-store" });
      const json = await res.json().catch(() => null);
      const evidence = json?.data?.verificationPolicy?.evidenceRequirements;
      if (Array.isArray(evidence)) setEvidenceRequirements(evidence as VerificationPolicy["evidenceRequirements"]);
    } catch { /* evidence block stays hidden on failure */ }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial server fetch on mount
  useEffect(() => { void load(); void loadQuals(); }, [load, loadQuals]);

  const uploadProfilePhoto = async (file: File) => {
    setBusy("profile-photo"); setMessage(null);
    try {
      const { url, message: uploadMessage } = await uploadImageDetailed(file, "avatar", authHeaders);
      if (!url) { setMessage(uploadMessage || "بارگذاری عکس پروفایل انجام نشد؛ دوباره تلاش کنید."); return; }
      const res = await fetch("/api/specialists/me/personnel-photo", {
        method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ fileUrl: url, photoKind: "profile" }),
      });
      const body = await res.json().catch(() => ({}));
      setMessage(res.ok ? "عکس پروفایل ثبت شد و پس از بررسی نمایش داده می‌شود." : body.message || "ثبت عکس پروفایل انجام نشد.");
      await load();
    } catch { setMessage("خطا در ثبت عکس پروفایل؛ دوباره تلاش کنید."); }
    finally { setBusy(null); }
  };

  const uploadServiceDocument = async (documentType: "license" | "certificate", file: File) => {
    setBusy(`doc:${documentType}`); setMessage(null);
    try {
      const { url, message: uploadMessage } = await uploadImageDetailed(file, "verification", authHeaders);
      if (!url) { setMessage(uploadMessage || "بارگذاری مدرک انجام نشد؛ دوباره تلاش کنید."); return; }
      const res = await fetch("/api/specialists/me/documents", {
        method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ documentType, fileUrl: url }),
      });
      const body = await res.json().catch(() => ({}));
      setMessage(res.ok
        ? documentType === "license"
          ? "مجوز قانونی ثبت شد و برای بررسی کارشناس در صف قرار گرفت؛ نتیجه در همین بخش نمایش داده می‌شود."
          : "گواهینامه ثبت شد و در صف بررسی قرار گرفت."
        : body.message || "ثبت مدرک انجام نشد.");
      await Promise.all([load(), loadQuals()]);
    } catch { setMessage("خطا در ثبت مدرک؛ دوباره تلاش کنید."); }
    finally { setBusy(null); }
  };

  if (loading) {
    return <div className="min-h-screen bg-[#050507] text-white flex items-center justify-center text-xs text-zinc-400">در حال دریافت اطلاعات احراز هویت…</div>;
  }
  const score = data?.professionalTrust.score ?? 0;
  const components = data?.professionalTrust.breakdown?.components ?? {};
  const licensedServices = (quals?.services ?? []).filter((s) => s.requiresLicense);
  const latestLicenseDoc = (data?.documents ?? []).find((d) => d.documentType === "license") ?? null;
  // Documented-work-history evidence (per claimed service) for the box
  // rendered between identity step 2 and the personnel-photo upload.
  const historyRequirements = (evidenceRequirements ?? []).filter((e) => e.kind === "history");

  return (
    <div className="min-h-screen bg-[#050507] text-white" dir="rtl">
      <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        <header className="space-y-2">
          <h1 className="text-xl font-black flex items-center gap-2">
            <ShieldCheck className="text-emerald-400" size={22} />
            احراز هویت و صلاحیت خدمت
          </h1>
          <p className="text-sm leading-7 text-zinc-400">
            این صفحه مرحلهٔ بعد از انتخاب خدمت و نحوهٔ ارائه است: هویت شما با استعلام
            شاهکار و اطلاعات هویتی تأیید می‌شود، صلاحیت هر خدمت و مجوز قانونی لازم
            برای آن مشخص می‌گردد و امتیاز اعتماد حرفه‌ای‌تان ساخته می‌شود. رزومه،
            معرفی و نمونه‌کارها در{" "}
            <Link href="/specialist/profile" className="font-bold text-emerald-300 hover:underline">پروفایل متخصص</Link>{" "}
            تکمیل می‌شوند.
          </p>
        </header>

        {message && <Alert tone="info" title={message} />}

        {/* Score + grouped breakdown — degrades inline, never blanks the page */}
        {data ? (
        <section className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-zinc-400">امتیاز اعتماد حرفه‌ای</p>
              <p className="text-4xl font-black mt-1">{score}<span className="text-base text-zinc-500"> / ۱۰۰</span></p>
            </div>
            <Award className="text-amber-400" size={36} />
          </div>
          <div className="h-2.5 rounded-full bg-zinc-800 overflow-hidden" role="progressbar" aria-label="امتیاز اعتماد حرفه‌ای" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-gradient-to-l from-emerald-400 to-cyan-400 transition-all" style={{ width: `${score}%` }} />
          </div>
          <div className="space-y-4">
            {SCORE_GROUPS.map((group) => {
              const members = group.keys.map((key) => ({ key, c: components[key] })).filter((m) => m.c);
              if (members.length === 0) return null;
              const subtotal = members.reduce((sum, m) => sum + (m.c?.points ?? 0), 0);
              const max = members.reduce((sum, m) => sum + (m.c?.max ?? 0), 0);
              return (
                <div key={group.titleFa} className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-xs font-black text-zinc-200">{group.titleFa}</h3>
                    <span className="text-[11px] font-bold text-zinc-400">{subtotal} از {max}</span>
                  </div>
                  <ul className="space-y-2.5">
                    {members.map(({ key, c }) => (
                      <li key={key} className="flex items-start justify-between gap-3 text-xs">
                        <span className="flex items-center gap-2">
                          {c!.done ? <CheckCircle size={14} className="text-emerald-400 shrink-0" /> : <Clock size={14} className="text-zinc-500 shrink-0" />}
                          <span>
                            <span className="font-bold text-zinc-200">{COMPONENT_LABELS[key] ?? key}</span>
                            <span className="block text-zinc-500 mt-0.5 leading-relaxed">{c!.detailFa}</span>
                          </span>
                        </span>
                        <span className="shrink-0 font-bold text-zinc-300">{c!.points} از {c!.max}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          {data.professionalTrust.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {data.professionalTrust.tags.map((t) => (
                <Badge key={t.key} variant="success" size="sm">{t.labelFa}</Badge>
              ))}
            </div>
          )}
        </section>
        ) : (
          <section className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-3" aria-label="امتیاز اعتماد">
            <Alert tone="warning" title="امتیاز اعتماد دریافت نشد">
              {loadError?.messageFa ?? "دریافت اطلاعات اعتماد انجام نشد."}
              <div className="mt-3 flex gap-2 flex-wrap">
                <Button size="sm" variant="outline" onClick={() => void load()}>تلاش دوباره</Button>
                {loadError?.nextAction && (
                  <Link href={loadError.nextAction}>
                    <Button size="sm">تکمیل انتخاب خدمت و نحوهٔ ارائه</Button>
                  </Link>
                )}
              </div>
            </Alert>
          </section>
        )}

        {/* Actionable suggestions */}
        {data && data.suggestions.length > 0 && (
          <section className="rounded-3xl border border-cyan-500/25 bg-cyan-500/5 p-6 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2"><Sparkles size={16} className="text-cyan-300" /> پیشنهادهای افزایش اعتماد</h2>
            <ul className="space-y-2">
              {data.suggestions.map((s) => (
                <li key={s.key}>
                  <Link href={s.href} className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3 hover:border-cyan-500/40 transition-colors">
                    <span>
                      <span className="block text-xs font-bold">{s.titleFa}</span>
                      <span className="block text-[11px] text-zinc-500 mt-0.5 leading-relaxed">{s.bodyFa}</span>
                    </span>
                    <ArrowLeft size={15} className="text-cyan-300 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Identity inquiries + mandatory license box + personnel photo */}
        <section id="identity" className="space-y-3 scroll-mt-24">
          <h2 className="text-base font-bold flex items-center gap-2"><User size={17} className="text-emerald-400" /> احراز هویت (خودکار — بدون نیاز به بررسی ادمین)</h2>
          <p className="text-[11px] leading-relaxed text-zinc-500">
            نتیجهٔ موفق شاهکار و اطلاعات هویتی مستقیم و خودکار از api.ir ثبت می‌شود و برچسب «هویت تایید شده» می‌گیرید؛ خطای فنی فقط یعنی «بعداً دوباره تلاش کنید» و هرگز رد هویت نیست.
            {data?.identityInquiries.lastSuccessfulCheckAt && (
              <> آخرین بررسی موفق: {formatJalaliDate(data!.identityInquiries.lastSuccessfulCheckAt ?? "")}.</>
            )}
          </p>
          <SpecialistOnboardingVerification
            beforePersonnelPhoto={
              <>
                <LicenseRequiredBox
                  services={licensedServices}
                  licenseDoc={latestLicenseDoc ? { status: latestLicenseDoc.status, rejectionReason: latestLicenseDoc.rejectionReason } : null}
                  licenseApproved={quals?.identity.licenseApproved ?? false}
                  busy={busy}
                  onUpload={(t, f) => void uploadServiceDocument(t, f)}
                />
                <DocumentsAndHistoryBox historyRequirements={historyRequirements} />
              </>
            }
          />
        </section>

      </div>
    </div>
  );
}
