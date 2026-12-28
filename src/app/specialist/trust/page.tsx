"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authHeaders } from "@/components/auth/session";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import {
  ShieldCheck, Award, Star, Briefcase, CheckCircle, Clock, XCircle,
  Camera, Image as ImageIcon, FileText, User, Sparkles, ArrowLeft,
} from "lucide-react";
import { formatJalaliDate } from "@/core/utils/jalali";
import { uploadImageDetailed } from "@/core/utils/image";
import { SpecialistOnboardingVerification } from "../verification/SpecialistOnboardingVerification";
import { DOCUMENT_LABEL_FA } from "@/db/service-requirements";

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

const DOC_LABELS_FA: Record<string, string> = {
  ...(DOCUMENT_LABEL_FA as Record<string, string>),
  education: "مدرک تحصیلی",
  experience: "مدرک سابقه",
  business: "پروانه کسب",
};

function ReviewBadge({ status }: { status: string }) {
  if (status === "approved") return <Badge variant="success" size="sm"><CheckCircle size={11} /> تایید شده</Badge>;
  if (status === "rejected") return <Badge variant="danger" size="sm"><XCircle size={11} /> رد شده</Badge>;
  return <Badge variant="warning" size="sm"><Clock size={11} /> در انتظار بررسی</Badge>;
}

export default function SpecialistTrustCenter() {
  const [data, setData] = useState<TrustData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Portfolio form
  const [pfTitle, setPfTitle] = useState("");
  const [pfDesc, setPfDesc] = useState("");
  const [pfFile, setPfFile] = useState<File | null>(null);
  // Introduction form
  const [bio, setBio] = useState("");
  const [expYears, setExpYears] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/specialists/me/trust", { headers: authHeaders(), cache: "no-store" });
      const json = await res.json();
      if (json.success) setData(json.data as TrustData);
    } catch { /* keep previous state */ }
    finally { setLoading(false); }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial server fetch on mount
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/specialists/me", { headers: authHeaders(), cache: "no-store" });
        const json = await res.json();
        const p = json?.data?.profile ?? json?.data;
        if (p) {
          if (typeof p.bio === "string") setBio(p.bio);
          if (p.experienceYears != null) setExpYears(String(p.experienceYears));
        }
      } catch { /* optional prefill */ }
    })();
  }, []);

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

  const submitPortfolio = async () => {
    setBusy("portfolio"); setMessage(null);
    try {
      let imageUrl: string | null = null;
      if (pfFile) {
        const uploaded = await uploadImageDetailed(pfFile, "portfolio", authHeaders);
        imageUrl = uploaded.url;
        if (!imageUrl) { setMessage(uploaded.message || "بارگذاری تصویر نمونه‌کار انجام نشد."); return; }
      }
      const res = await fetch("/api/specialists/me/portfolio", {
        method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ title: pfTitle.trim(), description: pfDesc.trim() || null, imageUrl }),
      });
      const body = await res.json().catch(() => ({}));
      setMessage(res.ok ? "نمونه‌کار ثبت شد و پس از بررسی منتشر می‌شود." : body.message || "ثبت نمونه‌کار انجام نشد.");
      if (res.ok) { setPfTitle(""); setPfDesc(""); setPfFile(null); }
      await load();
    } catch { setMessage("خطا در ثبت نمونه‌کار؛ دوباره تلاش کنید."); }
    finally { setBusy(null); }
  };

  const uploadDocument = async (documentType: string, file: File) => {
    setBusy(`doc:${documentType}`); setMessage(null);
    try {
      const { url, message: uploadMessage } = await uploadImageDetailed(file, "verification", authHeaders);
      if (!url) { setMessage(uploadMessage || "بارگذاری مدرک انجام نشد؛ دوباره تلاش کنید."); return; }
      const res = await fetch("/api/specialists/me/documents", {
        method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ documentType, fileUrl: url }),
      });
      const body = await res.json().catch(() => ({}));
      setMessage(res.ok ? "مدرک ثبت شد و در صف بررسی قرار گرفت." : body.message || "ثبت مدرک انجام نشد.");
      await load();
    } catch { setMessage("خطا در ثبت مدرک؛ دوباره تلاش کنید."); }
    finally { setBusy(null); }
  };

  const saveIntroduction = async () => {
    setBusy("intro"); setMessage(null);
    try {
      const res = await fetch("/api/specialists/me", {
        method: "PATCH", headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ bio: bio.trim(), experienceYears: expYears.trim() ? Number(expYears) : undefined }),
      });
      const body = await res.json().catch(() => ({}));
      setMessage(res.ok ? "معرفی حرفه‌ای ذخیره شد." : body.message || "ذخیره انجام نشد.");
      await load();
    } catch { setMessage("خطا در ذخیره معرفی؛ دوباره تلاش کنید."); }
    finally { setBusy(null); }
  };

  if (loading) {
    return <div className="min-h-screen bg-[#050507] text-white flex items-center justify-center text-xs text-zinc-400">در حال دریافت مرکز اعتماد…</div>;
  }
  if (!data) {
    return (
      <div className="min-h-screen bg-[#050507] text-white flex items-center justify-center flex-col gap-4">
        <p className="text-zinc-400">داده‌ای یافت نشد</p>
        <Button onClick={() => void load()}>تلاش دوباره</Button>
      </div>
    );
  }

  const score = data.professionalTrust.score;
  const components = data.professionalTrust.breakdown?.components ?? {};
  const profilePhoto = data.photos.profile;

  return (
    <div className="min-h-screen bg-[#050507] text-white" dir="rtl">
      <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        <header className="space-y-2">
          <h1 className="text-xl font-black flex items-center gap-2">
            <ShieldCheck className="text-emerald-400" size={22} />
            مرکز اعتماد و اعتبار حرفه‌ای
          </h1>
          <p className="text-sm leading-7 text-zinc-400">
            فعالیت شما همین حالا آزاد است و هیچ‌یک از مراحل پایین مانع کارتان نیست؛ هر مرحله‌ای که تکمیل کنید فقط امتیاز و برچسب اعتماد بیشتری می‌سازد.
          </p>
        </header>

        {message && <Alert tone="info" title={message} />}

        {/* Score + breakdown */}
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
          <ul className="space-y-2.5">
            {Object.entries(COMPONENT_LABELS).map(([key, label]) => {
              const c = components[key];
              if (!c) return null;
              return (
                <li key={key} className="flex items-start justify-between gap-3 text-xs">
                  <span className="flex items-center gap-2">
                    {c.done ? <CheckCircle size={14} className="text-emerald-400 shrink-0" /> : <Clock size={14} className="text-zinc-500 shrink-0" />}
                    <span>
                      <span className="font-bold text-zinc-200">{label}</span>
                      <span className="block text-zinc-500 mt-0.5 leading-relaxed">{c.detailFa}</span>
                    </span>
                  </span>
                  <span className="shrink-0 font-bold text-zinc-300">{c.points} از {c.max}</span>
                </li>
              );
            })}
          </ul>
          {data.professionalTrust.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {data.professionalTrust.tags.map((t) => (
                <Badge key={t.key} variant="success" size="sm">{t.labelFa}</Badge>
              ))}
            </div>
          )}
        </section>

        {/* Actionable suggestions */}
        {data.suggestions.length > 0 && (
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

        {/* Identity inquiries (automatic api.ir) */}
        <section id="identity" className="space-y-3 scroll-mt-24">
          <h2 className="text-base font-bold flex items-center gap-2"><User size={17} className="text-emerald-400" /> استعلام هویت (خودکار — بدون نیاز به بررسی ادمین)</h2>
          <p className="text-[11px] leading-relaxed text-zinc-500">
            نتیجهٔ موفق شاهکار و اطلاعات هویتی مستقیم و خودکار از api.ir ثبت می‌شود و برچسب «هویت تایید شده» می‌گیرید؛ خطای فنی فقط یعنی «بعداً دوباره تلاش کنید» و هرگز رد هویت نیست.
            {data.identityInquiries.lastSuccessfulCheckAt && (
              <> آخرین بررسی موفق: {formatJalaliDate(data.identityInquiries.lastSuccessfulCheckAt)}.</>
            )}
          </p>
          <SpecialistOnboardingVerification />
        </section>

        {/* Photos */}
        <section id="photos" className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4 scroll-mt-24">
          <h2 className="text-base font-bold flex items-center gap-2"><Camera size={17} className="text-emerald-400" /> عکس پروفایل و عکس پرسنلی</h2>
          <div className="space-y-2 text-xs leading-relaxed text-zinc-400">
            <p><b className="text-zinc-200">عکس پروفایل</b> پس از تایید محتوایی منتشر می‌شود و ۵ امتیاز دارد.</p>
            <p><b className="text-zinc-200">عکس پرسنلی</b> کاملاً خصوصی می‌ماند و هرگز عمومی نمی‌شود؛ بخش استعلام هویت بالا ارسال و پیگیری می‌شود.</p>
          </div>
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

        {/* Portfolio */}
        <section id="portfolio" className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4 scroll-mt-24">
          <h2 className="text-base font-bold flex items-center gap-2"><ImageIcon size={17} className="text-emerald-400" /> نمونه‌کارها</h2>
          {data.portfolio.length === 0 ? (
            <p className="text-xs text-zinc-500">هنوز نمونه‌کاری ثبت نشده است. هر نمونه‌کار تاییدشده ۵ امتیاز دارد (تا ۵ نمونه).</p>
          ) : (
            <ul className="space-y-2">
              {data.portfolio.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                  <span>
                    <span className="block text-xs font-bold">{p.title}</span>
                    {p.description && <span className="block text-[11px] text-zinc-500 mt-0.5">{p.description}</span>}
                    {p.reviewStatus === "rejected" && p.rejectionReason && (
                      <span className="block text-[11px] text-red-300 mt-1">دلیل رد: {p.rejectionReason} — نمونه‌کار اصلاح‌شده بفرستید.</span>
                    )}
                  </span>
                  <ReviewBadge status={p.reviewStatus} />
                </li>
              ))}
            </ul>
          )}
          <div className="space-y-2.5">
            <input aria-label="عنوان نمونه‌کار" value={pfTitle} onChange={(e) => setPfTitle(e.target.value)} placeholder="عنوان نمونه‌کار" className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs outline-none focus:border-blue-500" />
            <textarea aria-label="توضیح نمونه‌کار" value={pfDesc} onChange={(e) => setPfDesc(e.target.value)} placeholder="توضیح کوتاه (اختیاری)" rows={2} className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs outline-none focus:border-blue-500" />
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-700 px-3.5 py-2 text-[11px] font-bold hover:border-zinc-500">
              <ImageIcon size={13} /> {pfFile ? pfFile.name : "انتخاب تصویر نمونه‌کار (اختیاری)"}
              <input type="file" aria-label="انتخاب تصویر نمونه‌کار" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => setPfFile(e.target.files?.[0] ?? null)} />
            </label>
            <Button onClick={() => void submitPortfolio()} loading={busy === "portfolio"} disabled={!pfTitle.trim()}>
              ثبت نمونه‌کار برای بررسی
            </Button>
          </div>
        </section>

        {/* Documents */}
        <section id="documents" className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4 scroll-mt-24">
          <h2 className="text-base font-bold flex items-center gap-2"><FileText size={17} className="text-emerald-400" /> مدارک و گواهینامه‌ها</h2>
          {data.documents.length === 0 ? (
            <p className="text-xs text-zinc-500">هنوز مدرکی ثبت نشده است. مدارک تاییدشده تا ۲۰ امتیاز اعتماد می‌سازند.</p>
          ) : (
            <ul className="space-y-2">
              {data.documents.map((d) => (
                <li key={d.id} className="flex items-start justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                  <span>
                    <span className="block text-xs font-bold">{DOC_LABELS_FA[d.documentType] ?? d.documentType}</span>
                    <span className="block text-[11px] text-zinc-500 mt-0.5">
                      ارسال: {formatJalaliDate(d.submittedAt)}
                      {d.expiresAt && <> · اعتبار تا: {formatJalaliDate(d.expiresAt)}</>}
                    </span>
                    {d.status === "rejected" && d.rejectionReason && (
                      <span className="block text-[11px] text-red-300 mt-1">دلیل رد: {d.rejectionReason} — مدرک اصلاح‌شده بفرستید.</span>
                    )}
                  </span>
                  <ReviewBadge status={d.status} />
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2 flex-wrap">
            {(["license", "certificate", "education", "experience", "professional_experience", "business"] as const).map((t) => (
              <label key={t} className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-blue-600 hover:bg-blue-500 px-4 py-2.5 text-xs font-bold">
                <FileText size={14} />
                {busy === `doc:${t}` ? "در حال ثبت…" : `افزودن ${DOC_LABELS_FA[t]}`}
                <input type="file" aria-label={`بارگذاری ${DOC_LABELS_FA[t]}`} accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" disabled={busy === `doc:${t}`}
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadDocument(t, f); e.target.value = ""; }} />
              </label>
            ))}
          </div>
        </section>

        {/* Introduction / experience */}
        <section id="introduction" className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-3 scroll-mt-24">
          <h2 className="text-base font-bold flex items-center gap-2"><Briefcase size={17} className="text-emerald-400" /> معرفی حرفه‌ای و سابقه</h2>
          <p className="text-[11px] leading-relaxed text-zinc-500">معرفی کامل ۵ امتیاز دارد. سابقهٔ اعلام‌شده در پروفایل (سال‌های تجربه و شرح کار) تا ۵ امتیاز می‌سازد و مدرک تجربهٔ تاییدشده ۱۰ امتیاز مستند اضافه می‌کند؛ مجموع بخش سابقه حداکثر ۱۵ امتیاز است.</p>
          <textarea aria-label="معرفی حرفه‌ای" value={bio} onChange={(e) => setBio(e.target.value)} rows={4} placeholder="درباره تخصص و تجربه‌تان بنویسید…" className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs outline-none focus:border-blue-500" />
          <input aria-label="سال‌های تجربه" value={expYears} onChange={(e) => setExpYears(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="سال‌های تجربه" className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs outline-none focus:border-blue-500" />
          <Button onClick={() => void saveIntroduction()} loading={busy === "intro"}>ذخیره معرفی و سابقه</Button>
        </section>

        {/* Performance — separate from professional trust */}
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
      </div>
    </div>
  );
}
