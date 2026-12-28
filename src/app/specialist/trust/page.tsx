"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authHeaders } from "@/components/auth/session";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { CardSkeleton } from "@/components/ui/Skeleton";
import {
  ShieldCheck, Award, Star, CheckCircle, Clock, XCircle,
  Camera, Image as ImageIcon, FileText, User, Sparkles, ArrowLeft,
  BadgeCheck, AlertTriangle, Scale, Briefcase,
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

interface EvidenceTarget {
  href: string;
  labelFa: string;
  descriptionFa: string;
  statusSurfaceOnly: boolean;
}

function evidenceTarget(evidence: VerificationPolicyRequirement): EvidenceTarget {
  if (evidence.kind === "history") {
    return {
      href: "/specialist/profile",
      labelFa: "تکمیل سابقه در پروفایل",
      descriptionFa: "سابقهٔ کاری و سال‌های تجربه در بخش پروفایل ثبت می‌شود.",
      statusSurfaceOnly: false,
    };
  }
  if (evidence.key.startsWith("portfolio:")) {
    return {
      href: "/specialist/profile",
      labelFa: "افزودن نمونه‌کار در پروفایل",
      descriptionFa: "نمونه‌کارها در بخش پروفایل افزوده می‌شوند.",
      statusSurfaceOnly: false,
    };
  }
  return {
    href: "#competency",
    labelFa: "بررسی وضعیت تاییدیه",
    descriptionFa: "این مورد اختیاری است و در صورت وجود، در بررسی کارشناسی ثبت می‌شود.",
    statusSurfaceOnly: true,
  };
}

function competencyBadgeVariant(svc: QualService): "success" | "warning" | "danger" | "info" | "default" {
  if (svc.qualified) return "success";
  if (svc.eligibilityCode === "LICENSE_REQUIRED" || svc.eligibilityCode === "LICENSE_EXPIRED") return "danger";
  if (svc.status === "rejected" || svc.status === "suspended") return "danger";
  if (svc.status === "pending" || svc.status === "review_required") return "warning";
  return "default";
}

export default function SpecialistIdentityPage() {
  const [data, setData] = useState<TrustData | null>(null);
  const [loading, setLoading] = useState(true);
  const [quals, setQuals] = useState<QualData | null>(null);
  const [evidenceRequirements, setEvidenceRequirements] = useState<VerificationPolicy["evidenceRequirements"] | null>(null);
  const [qualsLoading, setQualsLoading] = useState(true);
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
    } catch { /* competency section shows its own fallback */ }
    finally { setQualsLoading(false); }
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
  const profilePhoto = data?.photos.profile ?? null;
  const licensedServices = (quals?.services ?? []).filter((s) => s.requiresLicense);
  const latestLicenseDoc = (data?.documents ?? []).find((d) => d.documentType === "license") ?? null;
  const approvedPortfolio = (data?.portfolio ?? []).filter((p) => p.reviewStatus === "approved").length;
  const approvedDocuments = (data?.documents ?? []).filter((d) => d.status === "approved").length;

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
              <LicenseRequiredBox
                services={licensedServices}
                licenseDoc={latestLicenseDoc ? { status: latestLicenseDoc.status, rejectionReason: latestLicenseDoc.rejectionReason } : null}
                licenseApproved={quals?.identity.licenseApproved ?? false}
                busy={busy}
                onUpload={(t, f) => void uploadServiceDocument(t, f)}
              />
            }
          />
        </section>

        {/* Service competency — merged from the former qualifications page */}
        <section id="competency" className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4 scroll-mt-24">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2"><BadgeCheck size={17} className="text-emerald-400" /> صلاحیت خدمات</h2>
              <p className="text-[11px] leading-relaxed text-zinc-500 mt-1">
                وضعیت تأییدیهٔ هر خدمت انتخاب‌شده و اقدام بعدی لازم — همه از سمت سرور محاسبه می‌شود.
              </p>
            </div>
            {quals && quals.summary.totalServices > 0 && (
              <Badge variant={quals.summary.actionRequired === 0 ? "success" : "warning"} size="sm">
                {quals.summary.approved.toLocaleString("fa-IR")} از {quals.summary.totalServices.toLocaleString("fa-IR")} تایید‌شده
              </Badge>
            )}
          </div>
          {qualsLoading ? (
            <div className="space-y-2"><CardSkeleton /><CardSkeleton /></div>
          ) : !quals ? (
            <Alert tone="warning" title="وضعیت صلاحیت خدمات دریافت نشد">
              برای مشاهدهٔ وضعیت صلاحیت هر خدمت دوباره تلاش کنید.
              <Button size="sm" variant="outline" className="mt-3" onClick={() => void loadQuals()}>تلاش دوباره</Button>
            </Alert>
          ) : quals.services.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-700 bg-zinc-950/70 px-4 py-6 text-center space-y-3">
              <p className="text-xs text-zinc-400 leading-relaxed">هنوز خدمتی انتخاب نکرده‌اید. پس از انتخاب خدمت و نحوهٔ ارائه، صلاحیت و مجوز لازم آن همین‌جا مشخص می‌شود.</p>
              <Link href="/specialist/services" className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300 hover:underline">
                انتخاب خدمت و نحوهٔ ارائه <ArrowLeft size={13} />
              </Link>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {quals.services.map((svc) => {
                const licensePending = svc.requiresLicense && !svc.qualified &&
                  (svc.eligibilityCode === "LICENSE_REQUIRED" || svc.eligibilityCode === "LICENSE_EXPIRED" || svc.status !== "approved");
                return (
                  <li
                    key={svc.serviceId}
                    className={`rounded-2xl border px-4 py-3 space-y-1.5 ${
                      licensePending
                        ? "border-amber-500/40 bg-amber-500/5"
                        : "border-zinc-800 bg-zinc-950/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold">{svc.serviceName}</span>
                        {svc.categoryName && <span className="text-[10px] text-zinc-500">{svc.categoryName}</span>}
                        {svc.riskLabelFa && <Badge variant="info" size="sm">{svc.riskLabelFa}</Badge>}
                        {svc.requiresLicense && (
                          <Badge variant={svc.qualified ? "success" : "danger"} size="sm">
                            {svc.qualified ? "مجوز الزامی: تایید شده" : "مجوز الزامی"}
                          </Badge>
                        )}
                      </span>
                      <Badge variant={competencyBadgeVariant(svc)} size="sm">{svc.statusLabelFa}</Badge>
                    </div>
                    <p className="text-[11px] leading-relaxed text-zinc-400 flex items-start gap-1.5">
                      {licensePending ? <AlertTriangle size={12} className="text-amber-300 shrink-0 mt-0.5" /> : null}
                      <span>{svc.nextActionFa}</span>
                    </p>
                    {svc.reviewNote && (
                      <p className="text-[11px] leading-relaxed text-zinc-500">یادداشت بررسی: {svc.reviewNote}</p>
                    )}
                    {svc.expiresAt && (
                      <p className="text-[10px] text-zinc-500">اعتبار تأییدیه تا: {formatJalaliDate(svc.expiresAt)}</p>
                    )}
                    {licensePending && (
                      <a href="#identity" className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300 hover:underline">
                        بارگذاری مجوز قانونی در بخش احراز هویت <ArrowLeft size={12} />
                      </a>
                    )}
                    {svc.serviceRegistration && !svc.serviceRegistration.configured && (
                      <Link href="/specialist/services" className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 hover:underline">
                        تکمیل نحوهٔ ارائهٔ این خدمت <ArrowLeft size={12} />
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {quals && quals.services.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3.5 text-center">
                <div className="text-emerald-400 mb-1 flex justify-center"><CheckCircle size={16} /></div>
                <div className="text-base font-black">{quals.summary.approved.toLocaleString("fa-IR")}</div>
                <div className="text-[10px] text-zinc-500 mt-0.5">خدمت تایید‌شده</div>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3.5 text-center">
                <div className="text-amber-400 mb-1 flex justify-center"><Clock size={16} /></div>
                <div className="text-base font-black">{(quals.summary.pending + quals.summary.reviewRequired).toLocaleString("fa-IR")}</div>
                <div className="text-[10px] text-zinc-500 mt-0.5">در انتظار / بازبینی</div>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3.5 text-center">
                <div className="text-red-400 mb-1 flex justify-center"><Scale size={16} /></div>
                <div className="text-base font-black">{quals.summary.needsLicense.toLocaleString("fa-IR")}</div>
                <div className="text-[10px] text-zinc-500 mt-0.5">نیازمند مجوز</div>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3.5 text-center">
                <div className="text-cyan-300 mb-1 flex justify-center"><AlertTriangle size={16} /></div>
                <div className="text-base font-black">{quals.summary.actionRequired.toLocaleString("fa-IR")}</div>
                <div className="text-[10px] text-zinc-500 mt-0.5">نیازمند اقدام</div>
              </div>
            </div>
          )}

          {/* Per-service specialty evidence (merged from the former
              qualifications page): history/portfolio complete in the
              profile; optional items are status-only. */}
          {evidenceRequirements && evidenceRequirements.length > 0 && (
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-bold">شواهد تخصصی خدمات</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
                  سابقه و نمونه‌کار از پروفایل تکمیل می‌شوند؛ موارد اختیاری یا معرف فقط طبق سیاست بازبینی نمایش داده می‌شوند.
                </p>
              </div>
              {evidenceRequirements.map((evidence) => {
                const target = evidenceTarget(evidence);
                return (
                  <article key={evidence.key} className="rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <h4 className="text-xs font-bold">{evidence.labelFa}</h4>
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
                        {target.descriptionFa && <p className="mt-1 text-[11px] text-zinc-500">{target.descriptionFa}</p>}
                        {evidence.evidenceHintFa && <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{evidence.evidenceHintFa}</p>}
                      </div>
                      <Link href={target.href} className="shrink-0">
                        <Button size="sm" variant="outline">{target.labelFa}</Button>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {quals && quals.services.length > 0 && (
            <Link href="/specialist/services" className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-300 hover:text-white">
              مدیریت خدمات و نحوهٔ ارائه <ArrowLeft size={12} />
            </Link>
          )}
        </section>

        {/* Profile photo */}
        <section id="photos" className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4 scroll-mt-24">
          <h2 className="text-base font-bold flex items-center gap-2"><Camera size={17} className="text-emerald-400" /> عکس پروفایل</h2>
          <p className="text-xs leading-relaxed text-zinc-400">
            عکس پروفایل پس از تأیید محتوایی در سایت نمایش داده می‌شود و ۵ امتیاز دارد؛ ارسال و مدیریت آن از <Link href="/specialist/profile" className="font-bold text-emerald-300 hover:underline">پروفایل متخصص</Link> هم انجام می‌شود.
          </p>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-bold">عکس پروفایل:</span>
            {profilePhoto ? <ReviewBadge status={profilePhoto.status} /> : <Badge variant="default" size="sm">ارسال نشده</Badge>}
            {profilePhoto?.status === "rejected" && profilePhoto.rejectionReason && (
              <span className="text-[11px] text-red-300">دلیل: {profilePhoto.rejectionReason}</span>
            )}
            {profilePhoto?.fileUrl && profilePhoto.status === "approved" && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profilePhoto.fileUrl} alt="عکس پروفایل تاییدشده" className="h-14 w-14 rounded-xl object-cover border border-zinc-700" loading="lazy" />
            )}
          </div>
          {profilePhoto?.status !== "pending" && (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-blue-600 hover:bg-blue-500 px-4 py-2.5 text-xs font-bold">
              <Camera size={14} />
              {busy === "profile-photo" ? "در حال ثبت…" : profilePhoto ? "ارسال عکس پروفایل تازه" : "ارسال عکس پروفایل"}
              <input type="file" aria-label="بارگذاری عکس پروفایل" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={busy === "profile-photo"}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadProfilePhoto(f); e.target.value = ""; }} />
            </label>
          )}
          {profilePhoto?.status === "pending" && <p className="text-[11px] text-zinc-500">عکس در صف بررسی است؛ پس از اعلام نتیجه می‌توانید عکس تازه بفرستید.</p>}
        </section>

        {/* Resume summary — editing lives on the single profile page */}
        <section className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2"><Briefcase size={17} className="text-emerald-400" /> رزومه، معرفی و نمونه‌کارها</h2>
          <p className="text-[11px] leading-relaxed text-zinc-500">
            معرفی حرفه‌ای، سابقه کاری، نمونه‌کارها و مدارک شما در یک صفحه مدیریت می‌شوند:
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {[
              ["معرفی حرفه‌ای", components.introduction?.done ? "تکمیل شده" : "ناقص"],
              ["نمونه‌کار تاییدشده", approvedPortfolio.toLocaleString("fa-IR")],
              ["مدرک تاییدشده", approvedDocuments.toLocaleString("fa-IR")],
              ["سابقه کاری", components.experience?.done ? "ثبت شده" : "ثبت نشده"],
            ].map(([label, value]) => (
              <div key={label as string} className="rounded-2xl border border-zinc-800 bg-zinc-950/70 px-2 py-3">
                <p className="text-sm font-black">{value}</p>
                <p className="text-[10px] text-zinc-500 mt-1">{label}</p>
              </div>
            ))}
          </div>
          <Link
            href="/specialist/profile"
            className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 hover:bg-blue-500 px-4 py-2.5 text-xs font-bold"
          >
            <ImageIcon size={14} /> مشاهده و تکمیل پروفایل و رزومه
          </Link>
        </section>

        {/* Performance — separate from professional trust */}
        {data && (
        <section className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2"><Star size={17} className="text-amber-400" /> عملکرد شما در کاریکسو</h2>
          <p className="text-[11px] leading-relaxed text-zinc-500">
            این بخش جدا از امتیاز حرفه‌ای است و فقط از سفارش‌ها و نظرهای واقعی داخل کاریکسو ساخته می‌شود؛ نداشتن سابقه در کاریکسو هیچ امتیاز منفی‌ای ندارد.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            {[
              ["امتیاز عملکرد", data.trustScore],
              ["سفارش تکمیل‌شده", data.stats.completedJobs],
              ["نظر مشتریان", data.stats.totalReviews],
              ["میانگین امتیاز", data.stats.rating],
              ["لغو توسط شما", data.stats.cancelledJobs],
            ].map(([label, value]) => (
              <div key={label as string} className="rounded-2xl border border-zinc-800 bg-zinc-950/70 px-2 py-3">
                <p className="text-lg font-black">{value}</p>
                <p className="text-[10px] text-zinc-500 mt-1">{label}</p>
              </div>
            ))}
          </div>
        </section>
        )}
      </div>
    </div>
  );
}
