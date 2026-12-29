"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authHeaders } from "@/components/auth/session";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import {
  ShieldCheck, CheckCircle, Clock,
  FileText, User, ArrowLeft, Plus, Trash2,
  BadgeCheck, Scale, Briefcase,
} from "lucide-react";
import { uploadImageDetailed } from "@/core/utils/image";
import { SpecialistOnboardingVerification } from "../verification/SpecialistOnboardingVerification";
import { DocumentSubmissionCard, type VerificationDoc } from "../verification/document-submission";
import { IDENTITY_REQUIRED_DOCUMENT_TYPES } from "@/core/trust/identityStatus";
import type { VerificationPolicy, VerificationPolicyDocumentRequirement, VerificationPolicyRequirement } from "@/core/trust/verificationPolicy";

type LicenseDocState = { status: string; rejectionReason: string | null } | null;

type QualService = {
  slug?: string;
  serviceName: string;
  requiresLicense: boolean;
  claimActive?: boolean;
  serviceRegistration?: { configured?: boolean } | null;
};

type QualData = {
  services: QualService[];
  identity?: { licenseApproved?: boolean; approved?: boolean };
};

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

type WorkHistoryEntry = { title: string; period: string; description: string };

// Experience evidence: an approved document of this type earns the
// documented-experience trust share (see professionalTrust
// hasExperienceDocument). Declared years/history below remain the
// self-declared share — the two never substitute for each other.
const EXPERIENCE_DOCUMENT_REQUIREMENT: VerificationPolicyDocumentRequirement = {
  key: "experience-document",
  kind: "professional_doc",
  documentType: "experience",
  labelFa: "مدرک سابقه کاری",
  descriptionFa: "گواهی سابقه کار، حکم کارگزینی یا نامهٔ اشتغال و سابقه از کارفرما؛ پس از تأیید، برچسب «سابقه کاری مستند» می‌گیرید.",
  required: false,
  done: false,
  evidenceHintFa: null,
  serviceSlug: null,
  serviceName: null,
};

/**
 * Declared-experience editor (years + work-history entries), saved through
 * the profile PATCH. Entries stay local until «ذخیرهٔ سوابق کاری»; the
 * experience DOCUMENT is submitted separately below and only counts once
 * an admin approves it.
 */
function ExperienceEditor({
  experienceYears, workHistory, onSaved,
}: {
  experienceYears: number;
  workHistory: WorkHistoryEntry[];
  onSaved: () => Promise<void>;
}) {
  const [years, setYears] = useState(experienceYears);
  const [entries, setEntries] = useState<WorkHistoryEntry[]>(workHistory);
  const [title, setTitle] = useState("");
  const [period, setPeriod] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const addEntry = () => {
    if (!title.trim()) { setIsError(true); setStatus("عنوان سابقه الزامی است"); return; }
    setEntries((prev) => [...prev, { title: title.trim(), period: period.trim(), description: description.trim() }]);
    setTitle(""); setPeriod(""); setDescription("");
    setIsError(false); setStatus(null);
  };

  const save = async () => {
    setBusy(true); setStatus(null);
    try {
      const res = await fetch("/api/specialists/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ experienceYears: years, workHistory: entries }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success) {
        setIsError(true);
        setStatus(body?.message || "ذخیرهٔ سوابق کاری انجام نشد؛ دوباره تلاش کنید.");
        return;
      }
      setIsError(false);
      setStatus("سوابق کاری ذخیره شد.");
      await onSaved();
    } catch {
      setIsError(true);
      setStatus("ارتباط با سرور برقرار نشد؛ ذخیره انجام نشد.");
    } finally { setBusy(false); }
  };

  const inputClass = "w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500/60";
  return (
    <div className="space-y-4">
      <div className="grid max-w-[220px] gap-2">
        <label htmlFor="experience-years" className="text-xs font-bold text-zinc-300">سال‌های تجربهٔ کاری</label>
        <input
          id="experience-years"
          aria-label="سال‌های تجربهٔ کاری"
          type="number" min={0} max={60} step={1}
          value={years}
          onChange={(e) => setYears(Number(e.target.value) || 0)}
          className={inputClass}
        />
      </div>

      <div className="space-y-2">
        <div className="text-xs font-bold text-zinc-300">سوابق کاری</div>
        {entries.length === 0 ? (
          <p className="text-xs text-zinc-500">هنوز سابقهٔ کاری‌ای اضافه نشده است؛ سابقهٔ اول را از فرم زیر بیفزایید.</p>
        ) : (
          <ul className="space-y-2">
            {entries.map((h, i) => (
              <li key={`${h.title}-${i}`} className="flex items-start justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-zinc-100">{h.title}</span>
                    {h.period && <span className="text-[11px] text-zinc-500">{h.period}</span>}
                  </div>
                  {h.description && <p className="mt-1 text-xs leading-relaxed text-zinc-400">{h.description}</p>}
                </div>
                <button type="button" onClick={() => setEntries((prev) => prev.filter((_, j) => j !== i))} aria-label={`حذف سابقهٔ ${h.title}`} className="shrink-0 rounded-lg border border-zinc-800 p-1.5 text-zinc-400 transition-colors hover:border-red-500/50 hover:text-red-300">
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-2 rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4 sm:grid-cols-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان شغل یا سابقه (الزامی)" aria-label="عنوان سابقه کاری" className={inputClass} />
        <input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="بازهٔ زمانی (مثلاً ۱۴۰۰ تا ۱۴۰۲)" aria-label="بازه زمانی سابقه کاری" className={inputClass} />
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="شرح کوتاه فعالیت و دستاوردها" aria-label="شرح سابقه کاری" className={`${inputClass} sm:col-span-2`} />
        <div className="sm:col-span-2">
          <Button type="button" size="sm" variant="outline" onClick={addEntry}>
            <Plus size={14} /> افزودن سابقهٔ کاری
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" onClick={() => void save()} loading={busy} disabled={busy}>
          ذخیرهٔ سوابق کاری
        </Button>
        {status && (
          <p role="status" aria-live="polite" className={`text-xs ${isError ? "text-red-300" : "text-emerald-300"}`}>{status}</p>
        )}
      </div>
    </div>
  );
}

/**
 * کادر «مدارک و مجوزها و سوابق کاری مستند» — تنها بخش شواهدی باقی‌ماندهٔ
 * صفحهٔ هویت؛ بعد از گام دوم احراز هویت و درست قبل از آپلود عکس پرسنلی
 * قرار می‌گیرد. سابقهٔ کاری و مدارک تکمیلی همین‌جا ثبت و بارگذاری
 * می‌شوند؛ نیازی به مراجعه به پروفایل نیست.
 */
function DocumentsAndHistoryBox({
  historyRequirements, policy, documents, experienceYears, workHistory, onRefresh,
}: {
  historyRequirements: VerificationPolicyRequirement[];
  policy: VerificationPolicy | null;
  documents: VerificationDoc[];
  experienceYears: number;
  workHistory: WorkHistoryEntry[];
  onRefresh: () => Promise<VerificationDoc[]>;
}) {
  const [docsRetryFailed, setDocsRetryFailed] = useState(false);
  const identityApproved = Boolean(policy?.identityApproved);
  const visibleDocumentRequirements = (policy?.documentRequirements ?? []).filter(
    (req) => !(identityApproved &&
      (IDENTITY_REQUIRED_DOCUMENT_TYPES as readonly string[]).includes(req.documentType)),
  );

  const retryDocuments = async () => {
    setDocsRetryFailed(false);
    try { await onRefresh(); } catch { setDocsRetryFailed(true); }
  };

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
          همهٔ آن‌ها را همین‌جا ثبت و بارگذاری کنید — پس از تأیید، امتیاز
          اعتماد می‌گیرند و به مشتریان در انتخاب متخصص کمک می‌کنند.
        </p>
      </div>

      {historyRequirements.map((evidence) => (
        <article key={evidence.key} className="rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3.5">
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
            سال‌های تجربه و سوابق کاری‌تان را در فرم زیر ثبت کنید و مدرک سابقه را بارگذاری کنید؛ پس از تأیید مدرک، این مورد تکمیل می‌شود.
          </p>
          {evidence.evidenceHintFa && evidence.evidenceHintFa !== evidence.labelFa && (
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{evidence.evidenceHintFa}</p>
          )}
        </article>
      ))}

      <div id="experience" className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-4 scroll-mt-24">
        <h3 className="text-sm font-black">ثبت سابقهٔ کاری و مدرک تجربه</h3>
        <ExperienceEditor
          key={`${experienceYears}:${workHistory.length}:${workHistory.map((h) => h.title).join("|")}`}
          experienceYears={experienceYears}
          workHistory={workHistory}
          onSaved={async () => { await onRefresh(); }}
        />
        <DocumentSubmissionCard requirement={EXPERIENCE_DOCUMENT_REQUIREMENT} documents={documents} onSubmitted={onRefresh} />
      </div>

      <div id="documents" className="space-y-3 scroll-mt-24">
        <div>
          <h3 className="text-sm font-black flex items-center gap-2">
            <FileText size={15} className="text-emerald-300" />
            مدارک و مجوزهای تکمیلی (اختیاری)
            <Badge variant="default" size="sm">اختیاری</Badge>
          </h3>
          <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
            {identityApproved
              ? "این مدارک تکمیلی و اختیاری‌اند؛ احراز هویت شما کامل است و بارگذاری آن‌ها برای فعال‌سازی خدمت لازم نیست. تأیید هر مدرک، امتیاز اعتماد حرفه‌ای شما را افزایش می‌دهد و به مشتریان در انتخاب متخصص کمک می‌کند."
              : "این مدارک تکمیلی و اختیاری‌اند و برای فعال‌سازی حساب یا دریافت صلاحیت خدمت لازم نیستند؛ بر اساس خدمات انتخاب‌شده از سمت سرور پیشنهاد می‌شوند و همین‌جا بارگذاری می‌شوند. تأیید هر مدرک، امتیاز اعتماد حرفه‌ای شما را افزایش می‌دهد و به مشتریان در انتخاب متخصص کمک می‌کند."}
          </p>
        </div>
        {!policy ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-5 text-center space-y-3">
            <p className="text-xs text-zinc-400">فهرست مدارک تکمیلی دریافت نشد{docsRetryFailed ? "؛ دوباره تلاش کنید" : "؛ برای دریافت، تلاش دوباره را بزنید"}.</p>
            <Button size="sm" variant="outline" onClick={() => void retryDocuments()}>تلاش دوباره</Button>
          </div>
        ) : visibleDocumentRequirements.length > 0 ? (
          <div className="space-y-3">
            {visibleDocumentRequirements.map((requirement) => (
              <DocumentSubmissionCard
                key={requirement.documentType}
                requirement={requirement}
                documents={documents}
                onSubmitted={onRefresh}
              />
            ))}
          </div>
        ) : identityApproved ? null : (
          <p className="text-xs text-zinc-500 leading-relaxed">
            مدرک تکمیلی‌ای برای نمایش وجود ندارد؛ با انتخاب خدمت تازه، فهرست مدارک تکمیلی پیشنهادی از سمت سرور دوباره محاسبه می‌شود.
          </p>
        )}
      </div>
    </section>
  );
}

export default function SpecialistIdentityPage() {
  const [loading, setLoading] = useState(true);
  const [quals, setQuals] = useState<QualData | null>(null);
  const [policy, setPolicy] = useState<VerificationPolicy | null>(null);
  const [documents, setDocuments] = useState<VerificationDoc[]>([]);
  const [experienceYears, setExperienceYears] = useState(0);
  const [workHistory, setWorkHistory] = useState<WorkHistoryEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refreshDocuments = useCallback(async (): Promise<VerificationDoc[]> => {
    const res = await fetch("/api/specialists/me", { headers: authHeaders(), cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success || !Array.isArray(json.data?.documents)) {
      throw new Error("document-state-unavailable");
    }
    setPolicy((json.data.verificationPolicy as VerificationPolicy | undefined) ?? null);
    setExperienceYears(typeof json.data.experienceYears === "number" ? json.data.experienceYears : 0);
    setWorkHistory(Array.isArray(json.data.workHistory) ? (json.data.workHistory as WorkHistoryEntry[]) : []);
    setDocuments(json.data.documents as VerificationDoc[]);
    return json.data.documents as VerificationDoc[];
  }, []);

  const loadQuals = useCallback(async () => {
    try {
      const res = await fetch("/api/specialists/me/qualifications", { headers: authHeaders(), cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (json?.success) setQuals(json.data as QualData);
    } catch { /* license box stays hidden until qualifications load */ }
    // Server-derived policy (evidence + supplementary document cards),
    // the specialist's documents, and declared experience all come from
    // the same profile payload.
    await refreshDocuments().catch(() => undefined);
  }, [refreshDocuments]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial server fetch on mount
  useEffect(() => { void loadQuals().finally(() => setLoading(false)); }, [loadQuals]);


  const uploadServiceDocument = async (documentType: "license" | "certificate", file: File) => {
    setBusy(`doc:${documentType}`); setMessage(null);
    try {
      const { url, message: uploadMessage } = await uploadImageDetailed(file, "verification", authHeaders);
      if (!url) { setMessage(uploadMessage || "بارگذاری مدرک انجام نشد؛ دوباره تلاش کنید."); return; }
      const res = await fetch("/api/specialists/me/documents", {
        method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ documentType, fileUrl: url }),
      });
      const body = await res.json().catch(() => null) as { success?: boolean; message?: string } | null;
      setMessage(res.ok && body?.success === true
        ? documentType === "license"
          ? "مجوز قانونی ثبت شد و برای بررسی کارشناس در صف قرار گرفت؛ نتیجه در همین بخش نمایش داده می‌شود."
          : "گواهینامه ثبت شد و در صف بررسی قرار گرفت."
        : body?.message || "ثبت مدرک انجام نشد.");
      await loadQuals();
    } catch { setMessage("خطا در ثبت مدرک؛ دوباره تلاش کنید."); }
    finally { setBusy(null); }
  };

  if (loading) {
    return <div className="min-h-screen bg-[#050507] text-white flex items-center justify-center text-xs text-zinc-400">در حال دریافت اطلاعات احراز هویت…</div>;
  }
  const licensedServices = (quals?.services ?? []).filter((s) => s.requiresLicense);
  const latestLicenseDoc = documents.find((d) => d.documentType === "license") ?? null;
  // Documented-work-history evidence (per claimed service) for the box
  // rendered between identity step 2 and the personnel-photo upload.
  const historyRequirements = (policy?.evidenceRequirements ?? []).filter((e) => e.kind === "history");
  const identityApproved = Boolean(policy?.identityApproved);
  const serviceConfigured = (quals?.services ?? []).some(
    (s) => s.claimActive && s.serviceRegistration?.configured,
  );
  const canStartService = identityApproved && serviceConfigured;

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
            برای آن مشخص می‌گردد و امتیاز اعتماد حرفه‌ای‌تان ساخته می‌شود.
          </p>
        </header>

        {message && <Alert tone="info" title={message} />}

        {/* Identity inquiries + mandatory license box + personnel photo */}
        <section id="identity" className="space-y-3 scroll-mt-24">
          <h2 className="text-base font-bold flex items-center gap-2"><User size={17} className="text-emerald-400" /> احراز هویت (خودکار — بدون نیاز به بررسی ادمین)</h2>
          <p className="text-[11px] leading-relaxed text-zinc-500">
            نتیجهٔ موفق شاهکار و اطلاعات هویتی مستقیم و خودکار از api.ir ثبت می‌شود و برچسب «هویت تایید شده» می‌گیرید؛ خطای فنی فقط یعنی «بعداً دوباره تلاش کنید» و هرگز رد هویت نیست.
          </p>
          <SpecialistOnboardingVerification
            beforePersonnelPhoto={
              <>
                <LicenseRequiredBox
                  services={licensedServices}
                  licenseDoc={latestLicenseDoc ? { status: latestLicenseDoc.status, rejectionReason: latestLicenseDoc.reviewNote } : null}
                  licenseApproved={quals?.identity?.licenseApproved ?? false}
                  busy={busy}
                  onUpload={(t, f) => void uploadServiceDocument(t, f)}
                />
                <DocumentsAndHistoryBox
                  historyRequirements={historyRequirements}
                  policy={policy}
                  documents={documents}
                  experienceYears={experienceYears}
                  workHistory={workHistory}
                  onRefresh={refreshDocuments}
                />
              </>
            }
          />
        </section>

        {/* End of the specialist cycle on this page: once identity is
            verified and a service is configured, service provision starts
            from the dashboard. */}
        <section className="rounded-3xl border border-emerald-500/30 bg-emerald-500/10 p-6 space-y-3" aria-labelledby="start-service-title">
          <h2 id="start-service-title" className="text-base font-black flex items-center gap-2">
            <ShieldCheck size={18} className="text-emerald-300" /> آغاز ارائهٔ خدمت
          </h2>
          <p className="text-xs leading-7 text-emerald-100/90">
            پس از تکمیل احراز هویت و تنظیمات خدمت، با فشردن دکمهٔ زیر به میز کار متخصص هدایت می‌شوید؛ هر خدمت پس از تأیید صلاحیتش برای مشتریان نمایش داده می‌شود و می‌توانید پیشنهادها و پروژه‌ها را دریافت کنید.
          </p>
          {canStartService ? (
            <Link
              href="/specialist/dashboard"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-black text-white shadow-md shadow-blue-600/20 transition-colors hover:bg-blue-500"
            >
              آغاز ارائهٔ خدمت
              <ArrowLeft size={16} />
            </Link>
          ) : (
            <>
              <Button disabled size="lg">آغاز ارائهٔ خدمت</Button>
              <p className="text-[11px] leading-relaxed text-amber-200/80">
                {!identityApproved
                  ? "ابتدا مراحل احراز هویت بالا را کامل کنید؛ پس از تأیید هویت، این دکمه فعال می‌شود."
                  : "ابتدا انتخاب خدمت و تنظیمات نحوهٔ ارائه را در صفحهٔ خدمات کامل کنید؛ سپس این دکمه فعال می‌شود."}
              </p>
            </>
          )}
        </section>

      </div>
    </div>
  );
}
