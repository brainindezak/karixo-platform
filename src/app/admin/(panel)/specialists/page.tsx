"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Search,
  Eye,
  CheckCircle,
  XCircle,
  Star,
  ShieldCheck,
  FileText,
  Award,
  ListChecks,
  Image as ImageIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { showToast } from "@/components/ui/Toast";
import { StaffPage } from "@/components/layout/StaffPage";
import { authHeaders } from "@/components/auth/session";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";
import { DOCUMENT_LABEL_FA } from "@/db/service-requirements";

interface AdminSpecialist {
  id: string;
  name: string;
  phone: string;
  avatarUrl: string | null;
  bio: string | null;
  rating: number;
  jobs: number;
  verificationStatus: string;
  isAvailable: boolean;
  skills: string[];
  documents: Array<{ id: string; documentType: string; status: string; expiresAt?: string | null; fileUrl?: string | null }>;
  licenseRequiredServices: string[];
  personnelPhoto: null | { id: string; photoKind: string; status: string; rejectionReason: string | null; submittedAt: string; reviewedAt: string | null; fileUrl: string | null };
  portfolio: Array<{ id: string; title: string; description: string | null; imageUrl: string | null; reviewStatus: string; rejectionReason: string | null; createdAt: string }>;
  qualifications: {
    approved: number;
    pending: number;
    reviewRequired: number;
    rejected: number;
    suspended: number;
    total: number;
  };
  createdAt: string;
}

interface AdminQualification {
  id: string;
  serviceId: string;
  serviceSlug: string;
  serviceName: string;
  risk: string | null;
  riskLabelFa: string | null;
  requiresLicense: boolean;
  allowExperiential: boolean;
  evidenceHints: string[];
  status: string;
  statusLabelFa: string;
  path: string | null;
  pathLabelFa: string | null;
  evidenceSummary: Record<string, unknown>;
  reviewNote: string | null;
  expiresAt: string | null;
  decisionSource: "engine" | "admin" | "legacy";
  engineVersion: string | null;
  evaluatedAt: string | null;
  reasonCode: string | null;
}

// Labels come from the shared requirement registry — this map used to be a
// separate copy that had already diverged from the specialist-facing one
// («سلفی با کارت ملی» vs «عکس سلفی با کارت ملی»).
const DOC_LABELS: Record<string, string> = { ...DOCUMENT_LABEL_FA };

const statusMeta: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  approved: { label: "تایید شده", variant: "success" },
  pending: { label: "در انتظار بررسی", variant: "warning" },
  rejected: { label: "رد شده", variant: "danger" },
  review_required: { label: "نیازمند بازبینی", variant: "warning" },
  suspended: { label: "معلق", variant: "danger" },
  expired: { label: "منقضی شده", variant: "danger" },
};

const RISK_LABEL_FA: Record<string, string> = {
  LOW: "کم",
  MEDIUM: "متوسط",
  HIGH: "زیاد",
  CRITICAL: "بحرانی",
};

const QUAL_PATH_LABEL_FA: Record<string, string> = {
  documented: "مدارک حرفه‌ای",
  experiential: "سابقه و تجربه",
  legacy: "بازبینی میراثی",
  auto: "تایید خودکار",
};

export default function AdminSpecialistsPage() {
  const [specialists, setSpecialists] = useState<AdminSpecialist[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [reviewTarget, setReviewTarget] = useState<AdminSpecialist | null>(null);
  const [documentReviewNote, setDocumentReviewNote] = useState("");
  const [qualTarget, setQualTarget] = useState<AdminSpecialist | null>(null);
  const [qualRows, setQualRows] = useState<AdminQualification[]>([]);
  const [qualLoading, setQualLoading] = useState(false);
  const [qualNote, setQualNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [needsReviewOnly, setNeedsReviewOnly] = useState(false);

  // Anything a human still has to look at: pending documents, a pending
  // photo, a portfolio item awaiting review, or a service qualification
  // flagged review_required. (The automatic identity result alone never
  // puts a specialist in this queue.)
  const needsReview = (spc: AdminSpecialist) =>
    spc.documents.some((d) => d.status === "pending") ||
    spc.personnelPhoto?.status === "pending" ||
    (spc.qualifications?.reviewRequired ?? 0) > 0 ||
    (spc.portfolio ?? []).some((item) => item.reviewStatus === "pending");
  const visibleSpecialists = needsReviewOnly ? specialists.filter(needsReview) : specialists;

  const openQualifications = async (spc: AdminSpecialist) => {
    setQualTarget(spc);
    setQualRows([]);
    setQualNote("");
    setQualLoading(true);
    try {
      const res = await fetch(`/api/admin/specialists/${spc.id}/qualifications`, { headers: authHeaders() });
      const d = await res.json();
      if (d.success) setQualRows(d.data.qualifications || []);
    } catch {
      showToast("error", "خطا در دریافت تاییدیه‌ها");
    } finally {
      setQualLoading(false);
    }
  };

  const reevaluateQualification = async (q: AdminQualification) => {
    if (!qualTarget) return;
    setBusyId(`${q.id}:reevaluate:`);
    playClickTick();
    try {
      const res = await fetch(`/api/admin/qualifications/${q.id}/reevaluate`, {
        method: "POST",
        headers: authHeaders(),
      });
      const d = await res.json();
      if (res.ok) {
        playSuccessChime();
        showToast("success", "ارزیابی مجدد خودکار انجام شد");
        await openQualifications(qualTarget);
      } else {
        showToast("error", d.message || "خطا در ارزیابی مجدد");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setBusyId(null);
    }
  };

  const reviewQualification = async (q: AdminQualification, action: string, path?: string) => {
    if (!qualTarget) return;
    setBusyId(`${q.id}:${action}:${path ?? ""}`);
    playClickTick();
    try {
      const res = await fetch(`/api/admin/qualifications/${q.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          action,
          path,
          note: qualNote || undefined,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        playSuccessChime();
        showToast("success", d.message || "تاییدیه به‌روزرسانی شد");
        await openQualifications(qualTarget);
      } else {
        showToast("error", d.message || (d.missing ? d.missing.join("، ") : "خطا"));
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setBusyId(null);
    }
  };

  const load = () => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (statusFilter !== "all") params.set("status", statusFilter);
    fetch(`/api/admin/specialists?${params.toString()}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setSpecialists(d.data || []);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, statusFilter]);

  const reviewDocument = async (documentId: string, action: "approve" | "reject", note = documentReviewNote) => {
    if (!reviewTarget) return;
    const doc = reviewTarget.documents.find((item) => item.id === documentId);
    if (!doc) return;
    const reviewNote = note.trim().slice(0, 500);
    if (action === "reject" && !reviewNote) {
      showToast("error", "برای رد مدرک، ذکر دلیل الزامی است");
      return;
    }
    setBusyId(`${documentId}:${action}`);
    playClickTick();
    try {
      const res = await fetch(`/api/admin/specialists/${reviewTarget.id}/documents/${encodeURIComponent(documentId)}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ action, ...(reviewNote ? { note: reviewNote } : {}) }),
      });
      const d = await res.json();
      if (res.ok) {
        playSuccessChime();
        showToast("success", d.message || "بررسی مدرک با موفقیت ثبت شد");
        setReviewTarget(null);
        load();
      } else {
        showToast("error", d.message || "خطا");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setBusyId(null);
    }
  };

  const reviewPersonnelPhoto = async (spc: AdminSpecialist, photoId: string, action: "approve" | "reject", note = "") => {
    const rejectionReason = note.trim();
    if (action === "reject" && rejectionReason.length < 5) {
      showToast("error", "برای رد عکس، دلیل روشن حداقل پنج نویسه‌ای الزامی است");
      return;
    }
    setBusyId(`photo:${photoId}:${action}`);
    playClickTick();
    try {
      const res = await fetch(`/api/admin/specialists/${spc.id}/personnel-photo/${encodeURIComponent(photoId)}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ action, ...(action === "reject" ? { note: rejectionReason } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("error", body.message || "بررسی عکس ثبت نشد؛ فهرست را تازه کنید");
        return;
      }
      playSuccessChime();
      showToast("success", body.message || "بررسی عکس پرسنلی ثبت شد");
      setDocumentReviewNote("");
      setReviewTarget(null);
      load();
    } catch {
      showToast("error", "پاسخ بررسی عکس مشخص نیست؛ فهرست را تازه کنید و از تصمیم تکراری خودداری کنید");
      load();
    } finally {
      setBusyId(null);
    }
  };

  const reviewPortfolio = async (itemId: string, action: "approve" | "reject") => {
    if (!reviewTarget) return;
    const reviewNote = documentReviewNote.trim().slice(0, 500);
    if (action === "reject" && reviewNote.length < 5) {
      showToast("error", "برای رد نمونه‌کار، دلیل روشن حداقل پنج نویسه‌ای الزامی است");
      return;
    }
    setBusyId(`portfolio:${itemId}:${action}`);
    playClickTick();
    try {
      const res = await fetch(`/api/admin/specialists/${reviewTarget.id}/portfolio/${encodeURIComponent(itemId)}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ action, ...(reviewNote ? { note: reviewNote } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("error", body.message || "بررسی نمونه‌کار ثبت نشد؛ فهرست را تازه کنید");
        return;
      }
      playSuccessChime();
      showToast("success", body.message || "بررسی نمونه‌کار ثبت شد");
      setDocumentReviewNote("");
      setReviewTarget(null);
      load();
    } catch {
      showToast("error", "پاسخ بررسی نمونه‌کار مشخص نیست؛ فهرست را تازه کنید و از تصمیم تکراری خودداری کنید");
      load();
    } finally {
      setBusyId(null);
    }
  };

  const reviewAll = async (spc: AdminSpecialist, action: "approve" | "reject", note = documentReviewNote) => {
    const reviewNote = note.trim().slice(0, 500);
    if (action === "reject" && !reviewNote) {
      showToast("error", "برای رد مدارک، ذکر دلیل الزامی است");
      return;
    }
    setBusyId(`all:${spc.id}`);
    playClickTick();
    const pending = spc.documents.filter((d) => d.status === "pending");
    if (pending.some((d) => !d.fileUrl)) {
      showToast("error", "برخی مدارک فایل خصوصی قابل مشاهده ندارند و برای بررسی کنار گذاشته شدند");
      setBusyId(null);
      return;
    }
    try {
      for (const doc of pending) {
        const response = await fetch(`/api/admin/specialists/${spc.id}/documents/${encodeURIComponent(doc.id)}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ action, ...(reviewNote ? { note: reviewNote } : {}) }),
        });
        if (!response.ok) throw new Error("document review failed");
      }
      playSuccessChime();
      showToast("success", action === "approve" ? "تمام مدارک تایید شدند" : "تمام مدارک رد شدند");
      setReviewTarget(null);
      load();
    } catch {
      showToast("error", "برخی مدارک بررسی نشدند؛ وضعیت تازه می‌شود تا از تکرار ناخواسته جلوگیری شود");
      load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <StaffPage title="مدیریت و احراز هویت متخصصین کاریکسو" maxWidth="6xl">
      <div className="space-y-6">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface p-4">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-faint" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی متخصص با نام، مهارت..."
              className="w-full rounded-xl border border-border bg-surface-muted py-2 pr-9 pl-3 text-xs text-text outline-none placeholder:text-text-faint focus:border-accent"
            aria-label="جستجوی متخصص با نام، مهارت" />
          </div>
          {["all", "approved", "pending", "rejected"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                playClickTick();
                setStatusFilter(s);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusFilter === s
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "border border-border bg-surface-muted text-text-muted hover:text-text"
              }`}
            >
              {s === "all" ? "همه وضعیت‌ها" : statusMeta[s]?.label || s}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={needsReviewOnly}
            onClick={() => {
              playClickTick();
              setNeedsReviewOnly((v) => !v);
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              needsReviewOnly
                ? "bg-amber-500 text-white shadow-md shadow-amber-500/20"
                : "border border-border bg-surface-muted text-text-muted hover:text-text"
            }`}
          >
            نیازمند بررسی
          </button>
          <Link
            href="/admin/trust-queue"
            onClick={() => playClickTick()}
            className="mr-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border border-border bg-surface-muted text-text-muted hover:text-text transition-all"
          >
            <ListChecks size={14} aria-hidden="true" />
            صف بررسی اعتماد
          </Link>
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : visibleSpecialists.length === 0 ? (
          <div className="surface-card p-8 text-center">
            <EmptyState
              icon={<ShieldCheck size={40} />}
              title={needsReviewOnly ? "موردی نیازمند بررسی انسانی نیست" : "متخصصی با این مشخصات یافت نشد"}
              description={needsReviewOnly ? "همه مدارک، عکس‌ها و نمونه‌کارهای این فهرست بررسی شده‌اند؛ استعلام‌های خودکار هویت در این صف نیستند." : undefined}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleSpecialists.map((spc) => {
              const meta = statusMeta[spc.verificationStatus] || statusMeta.pending;
              const pendingDocs = spc.documents.filter((d) => d.status === "pending");
              const pendingLicenseDocs = pendingDocs.filter((d) => d.documentType === "license");
              const licenseRequiredPending = pendingLicenseDocs.length > 0 && (spc.licenseRequiredServices?.length ?? 0) > 0;
              const pendingPortfolio = (spc.portfolio ?? []).filter((item) => item.reviewStatus === "pending");
              const photoPending = spc.personnelPhoto?.status === "pending";
              const reviewCount = (spc.qualifications?.reviewRequired ?? 0);
              const chipClass = "inline-flex items-center gap-1.5 rounded-lg bg-surface-muted px-2 py-1 text-[10px] font-bold text-text-muted";
              return (
                <div key={spc.id} className="surface-card surface-card-hover card-lift p-5 space-y-4">
                  {/* Identity row: avatar, name, phone — nothing else competes here. */}
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-lg shrink-0 overflow-hidden">
                      {spc.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img loading="lazy" decoding="async" src={spc.avatarUrl} alt={spc.name} className="w-full h-full object-cover" />
                      ) : (
                        spc.name[0]
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-text">{spc.name}</div>
                      <div className="mt-0.5 text-xs text-text-muted" dir="ltr">{spc.phone}</div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-text-muted">
                        <span className="flex items-center gap-0.5 text-amber-400 font-bold">
                          <Star size={11} className="fill-amber-400" />
                          {spc.rating.toFixed(1)}
                        </span>
                        <span>•</span>
                        <span>{spc.jobs.toLocaleString("fa-IR")} پروژه</span>
                        <span>•</span>
                        <span>{spc.skills.length.toLocaleString("fa-IR")} مهارت</span>
                      </div>
                    </div>
                  </div>

                  {/* Status axes — kept separate on purpose: the automatic
                      identity result, human document/photo review, and
                      per-service qualifications are different facts. */}
                  <div className="flex flex-wrap gap-1.5">
                    <span className={chipClass} title="نتیجه استعلام خودکار هویت (شاهکار/اطلاعات هویتی)؛ بررسی دستی مدارک نیست">
                      هویت خودکار
                      <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                    </span>
                    <span className={chipClass} title="مدارک آپلودشده‌ای که انسان باید بررسی کند">
                      مدارک
                      {pendingDocs.length > 0 ? (
                        <Badge variant="warning" size="sm">{pendingDocs.length.toLocaleString("fa-IR")} در انتظار</Badge>
                      ) : spc.documents.length > 0 ? (
                        <Badge variant="success" size="sm">بررسی‌شده</Badge>
                      ) : (
                        <span className="font-normal">بدون مدرک</span>
                      )}
                    </span>
                    {(spc.licenseRequiredServices?.length ?? 0) > 0 && (
                      <span className={chipClass} title={`خدمت‌های نیازمند مجوز قانونی: ${spc.licenseRequiredServices.join("، ")}`}>
                        مجوز خدمت
                        {licenseRequiredPending ? (
                          <Badge variant="danger" size="sm">الزامی — در انتظار بررسی</Badge>
                        ) : spc.documents.some((d) => d.documentType === "license" && d.status === "approved") ? (
                          <Badge variant="success" size="sm">تایید شده</Badge>
                        ) : (
                          <Badge variant="danger" size="sm">الزامی — ارسال نشده</Badge>
                        )}
                      </span>
                    )}
                    {spc.personnelPhoto && (
                      <span className={chipClass} title={spc.personnelPhoto.photoKind === "profile" ? "عکس پروفایل؛ پس از تأیید در سایت منتشر می‌شود" : "عکس پرسنلی خصوصی؛ هرگز در سایت منتشر نمی‌شود"}>
                        {spc.personnelPhoto.photoKind === "profile" ? "عکس پروفایل" : "عکس پرسنلی خصوصی"}
                        <Badge variant={photoPending ? "warning" : spc.personnelPhoto.status === "approved" ? "success" : "danger"} size="sm">
                          {photoPending ? "در انتظار بررسی" : (statusMeta[spc.personnelPhoto.status]?.label ?? "بررسی‌شده")}
                        </Badge>
                      </span>
                    )}
                    <span className={chipClass} title="نمونه‌کارهای آپلودشده در انتظار بررسی انسانی">
                      نمونه‌کار
                      {pendingPortfolio.length > 0 ? (
                        <Badge variant="warning" size="sm">{pendingPortfolio.length.toLocaleString("fa-IR")} در انتظار</Badge>
                      ) : (
                        <span className="font-normal">{(spc.portfolio ?? []).length.toLocaleString("fa-IR")} ثبت‌شده</span>
                      )}
                    </span>
                    <span className={chipClass} title="تأییدیه هر خدمت؛ جدا از احراز هویت و مدارک عمومی">
                      تأییدیه خدمات
                      {reviewCount > 0 ? (
                        <Badge variant="warning" size="sm">{reviewCount.toLocaleString("fa-IR")} نیازمند بازبینی</Badge>
                      ) : (
                        <span className="font-normal">{(spc.qualifications?.approved ?? 0).toLocaleString("fa-IR")} تأییدشده</span>
                      )}
                    </span>
                  </div>

                  {/* Actions row — full width, wraps below the statuses. */}
                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    <Button variant="outline" size="sm" className="text-xs" onClick={() => { setDocumentReviewNote(""); setReviewTarget(spc); }}>
                      <Eye size={13} className="ml-1" />
                      بررسی مدارک و عکس‌ها
                      {(pendingDocs.length + (photoPending ? 1 : 0) + pendingPortfolio.length) > 0 && (
                        <span className="mr-1 min-w-4 h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center">
                          {(pendingDocs.length + (photoPending ? 1 : 0) + pendingPortfolio.length).toLocaleString("fa-IR")}
                        </span>
                      )}
                    </Button>
                    <Button variant="outline" size="sm" className="text-xs" onClick={() => void openQualifications(spc)}>
                      <Award size={13} className="ml-1" />
                      تاییدیه خدمات
                      {reviewCount > 0 && (
                        <span className="mr-1 min-w-4 h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center">
                          {reviewCount.toLocaleString("fa-IR")}
                        </span>
                      )}
                      {(spc.qualifications?.approved ?? 0) > 0 && (
                        <span className="mr-1 min-w-4 h-4 px-1 rounded-full bg-emerald-500 text-white text-[9px] font-bold flex items-center justify-center">
                          {(spc.qualifications?.approved ?? 0).toLocaleString("fa-IR")}
                        </span>
                      )}
                    </Button>
                    {pendingDocs.length > 0 && (
                      <>
                        <Button variant="success" size="sm" className="text-xs font-bold" loading={busyId === `all:${spc.id}`} onClick={() => void reviewAll(spc, "approve")}>
                          <CheckCircle size={13} className="ml-1" />
                          تایید همه مدارک
                        </Button>
                        <Button variant="danger" size="sm" className="text-xs" onClick={() => { setDocumentReviewNote(""); setReviewTarget(spc); }}>
                          <XCircle size={13} className="ml-1" />
                          رد همه با ذکر دلیل
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

      {/* Document review modal */}
      <Modal
        open={reviewTarget !== null}
        onClose={() => setReviewTarget(null)}
        title={`بررسی و تایید مدارک — ${reviewTarget?.name ?? ""}`}
        size="md"
      >
        <div className="space-y-3 py-2 text-xs">
          <p className="rounded-xl border border-border bg-surface-muted p-3 text-[11px] leading-5 text-text-muted">
            نتیجه استعلام خودکار هویت جدا از این بررسی دستی است و صرفاً در وضعیت «احراز هویت» پروفایل دیده می‌شود؛
            عکس‌ها و مدارک زیر فقط با تصمیم انسانی تأیید یا رد می‌شوند و نتیجه بررسی به متخصص اطلاع داده می‌شود.
          </p>
          {/* ── Photos ── */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 font-bold text-text">
              <ImageIcon size={15} aria-hidden="true" />
              عکس‌ها
            </h3>
            {reviewTarget?.avatarUrl && (
              <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={reviewTarget.avatarUrl} alt={`عکس پروفایل فعلی ${reviewTarget.name}`} className="h-14 w-14 rounded-xl border border-border object-cover" loading="lazy" />
                <div>
                  <div className="font-bold text-text">عکس پروفایل فعلی در سایت</div>
                  <p className="mt-0.5 text-[10px] text-text-muted">همین تصویر اکنون در پروفایل عمومی نمایش داده می‌شود.</p>
                </div>
              </div>
            )}
          {reviewTarget?.personnelPhoto && (
            <div className="space-y-3 rounded-2xl border border-border bg-surface-muted p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-text">
                    {reviewTarget.personnelPhoto.photoKind === "profile" ? "عکس پروفایل ارسالی جدید" : "عکس پرسنلی خصوصی"}
                  </h4>
                  <p className="mt-1 text-[10px] text-text-muted">
                    وضعیت: {statusMeta[reviewTarget.personnelPhoto.status]?.label ?? "در انتظار بررسی"} · ارسال {new Date(reviewTarget.personnelPhoto.submittedAt).toLocaleDateString("fa-IR")}
                  </p>
                  <p className="mt-1 text-[10px] leading-4 text-text-muted">
                    {reviewTarget.personnelPhoto.photoKind === "profile"
                      ? "پس از تأیید، این عکس به‌عنوان عکس پروفایل در سایت منتشر می‌شود."
                      : "این عکس خصوصی است، در پرونده نگه‌داری می‌شود و هرگز در سایت منتشر نخواهد شد."}
                  </p>
                </div>
                {reviewTarget.personnelPhoto.fileUrl ? (
                  <a href={reviewTarget.personnelPhoto.fileUrl} target="_blank" rel="noreferrer" className="font-bold text-accent hover:underline">نمایش فایل خصوصی</a>
                ) : <span className="text-xs text-warning">فایل خصوصی قابل دسترسی نیست؛ تصمیم‌گیری متوقف شد.</span>}
              </div>
              {reviewTarget.personnelPhoto.fileUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={reviewTarget.personnelPhoto.fileUrl} alt={`${reviewTarget.personnelPhoto.photoKind === "profile" ? "عکس پروفایل" : "عکس پرسنلی خصوصی"} ${reviewTarget.name}`} className="max-h-72 w-full rounded-xl border border-border object-contain" loading="lazy" />
              )}
              {reviewTarget.personnelPhoto.status === "rejected" && reviewTarget.personnelPhoto.rejectionReason && (
                <p className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-danger">دلیل رد قبلی: {reviewTarget.personnelPhoto.rejectionReason}</p>
              )}
              {reviewTarget.personnelPhoto.status === "pending" && reviewTarget.personnelPhoto.fileUrl && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="success" loading={busyId === `photo:${reviewTarget.personnelPhoto.id}:approve`} onClick={() => void reviewPersonnelPhoto(reviewTarget, reviewTarget.personnelPhoto!.id, "approve")}>تأیید عکس</Button>
                  <Button size="sm" variant="danger" disabled={documentReviewNote.trim().length < 5 || busyId !== null} loading={busyId === `photo:${reviewTarget.personnelPhoto.id}:reject`} onClick={() => void reviewPersonnelPhoto(reviewTarget, reviewTarget.personnelPhoto!.id, "reject", documentReviewNote)}>رد با دلیل بالا</Button>
                </div>
              )}
            </div>
          )}
          </div>
          {(reviewTarget?.documents.some((doc) => doc.status === "pending") || reviewTarget?.personnelPhoto?.status === "pending" || (reviewTarget?.portfolio ?? []).some((item) => item.reviewStatus === "pending")) && (
            <label className="block space-y-1.5">
              <span className="font-bold text-text">یادداشت بررسی؛ برای رد مدرک، عکس یا نمونه‌کار الزامی است</span>
              <textarea
                value={documentReviewNote}
                onChange={(event) => setDocumentReviewNote(event.target.value.slice(0, 500))}
                maxLength={500}
                rows={3}
                placeholder="دلیل روشن و قابل اقدام برای اصلاح مدرک را بنویسید"
                className="w-full resize-y rounded-xl border border-border bg-surface-muted px-3 py-2 text-xs text-text outline-none placeholder:text-text-faint focus:border-accent"
                aria-label="دلیل رد مدرک"
              />
            </label>
          )}
          <h3 className="flex items-center gap-2 pt-1 font-bold text-text">
            <FileText size={15} aria-hidden="true" />
            مدارک و مجوزهای متخصص
          </h3>
          {(() => {
            const docs = reviewTarget?.documents ?? [];
            const requiredNames = reviewTarget?.licenseRequiredServices ?? [];
            const isRequiredLicense = (d: AdminSpecialist["documents"][number]) =>
              d.documentType === "license" && requiredNames.length > 0;
            const licenseDocs = docs.filter(isRequiredLicense);
            const otherDocs = docs.filter((d) => !isRequiredLicense(d));
            const renderDoc = (doc: AdminSpecialist["documents"][number], required: boolean) => {
              const meta = statusMeta[doc.status] || statusMeta.pending;
              return (
                <div key={doc.id} className={`rounded-2xl border bg-surface p-4 ${required ? "border-2 border-danger/50" : "border-border"}`}>
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <FileText size={15} className={required ? "text-danger" : "text-accent"} />
                      <span className="font-bold text-text text-xs">{DOC_LABELS[doc.documentType] || doc.documentType}</span>
                      {required && <Badge variant="danger" size="sm">الزامی</Badge>}
                      <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                    </div>
                    {doc.expiresAt && (
                      <span className="text-[10px] text-text-muted tabular-nums">
                        اعتبار تا {new Date(doc.expiresAt).toLocaleDateString("fa-IR")}
                      </span>
                    )}
                    {doc.fileUrl && (
                      <a href={doc.fileUrl} target="_blank" rel="noreferrer" className="font-bold text-accent hover:underline">
                        مشاهدهٔ فایل خصوصی
                      </a>
                    )}
                    {doc.status === "pending" && doc.fileUrl && (
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant="success" className="text-xs font-bold" loading={busyId === `${doc.id}:approve`} onClick={() => void reviewDocument(doc.id, "approve")}>
                          <CheckCircle size={13} className="ml-1" />
                          تایید مدرک
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          className="text-xs"
                          loading={busyId === `${doc.id}:reject`}
                          disabled={!documentReviewNote.trim() || busyId !== null}
                          onClick={() => void reviewDocument(doc.id, "reject", documentReviewNote)}
                        >
                          <XCircle size={13} className="ml-1" />
                          رد مدرک با دلیل بالا
                        </Button>
                      </div>
                    )}
                    {doc.status === "pending" && !doc.fileUrl && (
                      <p className="w-full text-warning">فایل خصوصی برای این مدرک قابل دسترسی نیست؛ تصمیم‌گیری متوقف شد.</p>
                    )}
                  </div>
                </div>
              );
            };
            if (docs.length === 0) {
              return <p className="text-text-muted text-center py-4">مدرکی توسط این متخصص بارگذاری نشده است.</p>;
            }
            return (
              <>
                {licenseDocs.length > 0 && (
                  <>
                    <div className="rounded-2xl border border-danger/40 bg-danger/5 p-3 space-y-1">
                      <h4 className="font-black text-text text-xs flex items-center gap-2">
                        <FileText size={14} className="text-danger" />
                        مجوزهای الزامی خدمات: {requiredNames.join("، ")}
                      </h4>
                      <p className="text-[11px] leading-5 text-text-muted">
                        این خدمت‌ها طبق طبقه‌بندی کاریکسو نیازمند مجوز قانونی‌اند؛ پروانهٔ زیر مجوز الزامی آن‌هاست و تا تأیید آن، صلاحیت خدمت کامل نمی‌شود. با اولویت بررسی شود.
                      </p>
                    </div>
                    {licenseDocs.map((doc) => renderDoc(doc, true))}
                  </>
                )}
                {otherDocs.length > 0 && (
                  <>
                    {licenseDocs.length > 0 && (
                      <h4 className="font-bold text-text text-xs pt-1">سایر مدارک</h4>
                    )}
                    {otherDocs.map((doc) => renderDoc(doc, false))}
                  </>
                )}
              </>
            );
          })()}
          {reviewTarget?.documents.some((doc) => doc.status === "pending") && (
            <Button
              size="sm"
              variant="danger"
              className="w-full text-xs"
              loading={busyId === `all:${reviewTarget.id}`}
              disabled={!documentReviewNote.trim() || busyId !== null}
              onClick={() => void reviewAll(reviewTarget, "reject", documentReviewNote)}
            >
              <XCircle size={13} className="ml-1" /> رد همه مدارک در انتظار با دلیل بالا
            </Button>
          )}

          {/* ── Portfolio (sample-work images) ── */}
          <h3 className="flex items-center gap-2 pt-1 font-bold text-text">
            <ImageIcon size={15} aria-hidden="true" />
            نمونه‌کارها
          </h3>
          {(reviewTarget?.portfolio ?? []).length === 0 ? (
            <p className="text-text-muted text-center py-2">نمونه‌کاری توسط این متخصص ثبت نشده است.</p>
          ) : (
            (reviewTarget?.portfolio ?? []).map((item) => {
              const meta = statusMeta[item.reviewStatus] || statusMeta.pending;
              return (
                <div key={item.id} className="overflow-hidden rounded-2xl border border-border bg-surface">
                  {item.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.imageUrl} alt={item.title} className="max-h-56 w-full object-cover border-b border-border" loading="lazy" />
                  )}
                  <div className="space-y-2 p-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <span className="font-bold text-text text-xs">{item.title}</span>
                      <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                    </div>
                    {item.description && (
                      <p className="line-clamp-2 text-[11px] leading-5 text-text-muted">{item.description}</p>
                    )}
                    <p className="text-[10px] text-text-muted">ثبت در {new Date(item.createdAt).toLocaleDateString("fa-IR")}</p>
                    {item.reviewStatus === "rejected" && item.rejectionReason && (
                      <p className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-danger">دلیل رد قبلی: {item.rejectionReason}</p>
                    )}
                    {item.reviewStatus === "pending" && (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="success" className="text-xs font-bold" loading={busyId === `portfolio:${item.id}:approve`} onClick={() => void reviewPortfolio(item.id, "approve")}>
                          <CheckCircle size={13} className="ml-1" />
                          تایید نمونه‌کار
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          className="text-xs"
                          loading={busyId === `portfolio:${item.id}:reject`}
                          disabled={documentReviewNote.trim().length < 5 || busyId !== null}
                          onClick={() => void reviewPortfolio(item.id, "reject")}
                        >
                          <XCircle size={13} className="ml-1" />
                          رد با دلیل بالا
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <p className="pt-2 text-[10px] leading-5 text-text-faint">
            نتیجه هر بررسی (تأیید یا رد همراه با دلیل) به متخصص اطلاع داده می‌شود؛ عکس پرسنلی خصوصی هرگز در سایت منتشر نمی‌شود و فقط عکس پروفایل پس از تأیید منتشر خواهد شد.
          </p>
        </div>
      </Modal>

      {/* Service qualification review modal */}
      <Modal
        open={qualTarget !== null}
        onClose={() => setQualTarget(null)}
        title={`تاییدیه خدمات — ${qualTarget?.name ?? ""}`}
        size="lg"
      >
        <div className="space-y-4 py-2 text-xs">
          <input
            value={qualNote}
            onChange={(e) => setQualNote(e.target.value)}
            placeholder="یادداشت بررسی (نمایش داده می‌شود)"
            className="w-full rounded-xl border border-border bg-surface-muted px-3 py-2 text-xs text-text outline-none placeholder:text-text-faint focus:border-accent"
            aria-label="یادداشت بررسی تاییدیه"
          />
          {qualLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
            </div>
          ) : qualRows.length === 0 ? (
            <p className="text-zinc-500 text-center py-4">خدمتی برای این متخصص ثبت نشده است.</p>
          ) : (
            qualRows.map((q) => {
              const meta = statusMeta[q.status] || statusMeta.pending;
              const riskVariant = q.risk === "CRITICAL" ? "danger" : q.risk === "HIGH" ? "warning" : q.risk === "LOW" ? "success" : "default";
              return (
                <div key={q.id} className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <Award size={15} className="text-blue-400 shrink-0" />
                      <span className="font-bold text-white text-xs">{q.serviceName}</span>
                      <Badge variant={meta.variant} size="sm">{q.statusLabelFa}</Badge>
                      <Badge variant={q.decisionSource === "admin" ? "warning" : "default"} size="sm">
                        {q.decisionSource === "admin" ? "تصمیم انسانی" : q.decisionSource === "legacy" ? "تصمیم قدیمی" : "خودکار"}
                      </Badge>
                      {q.riskLabelFa && (
                        <Badge variant={riskVariant as any} size="sm">
                          ریسک {q.riskLabelFa}{q.requiresLicense ? " • مجوز" : ""}
                        </Badge>
                      )}
                    </div>
                    <span className="text-[10px] text-text-muted">
                      {q.pathLabelFa || "—"}
                    </span>
                  </div>
                  {q.evidenceHints.length > 0 && (
                    <p className="mt-2 text-[10px] text-text-muted">
                      شواهد لازم: {q.evidenceHints.join("، ")}
                    </p>
                  )}
                  {(q.evaluatedAt || q.reasonCode) && (
                    <p className="mt-1 text-[10px] text-text-muted">
                      آخرین ارزیابی: {q.evaluatedAt ? new Date(q.evaluatedAt).toLocaleString("fa-IR") : "—"}
                      {q.reasonCode ? ` • کد علت: ${q.reasonCode}` : ""}
                      {q.engineVersion ? ` • نسخه موتور: ${q.engineVersion}` : ""}
                    </p>
                  )}
                  {q.reviewNote && (
                    <p className="mt-1.5 rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-[10px] text-amber-200/80">
                      {q.reviewNote}
                    </p>
                  )}
                  <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                    <Button
                      size="sm"
                      variant="success"
                      className="text-[10px] font-bold"
                      loading={busyId === `${q.id}:approved:documented`}
                      onClick={() => void reviewQualification(q, "approved", "documented")}
                    >
                      تایید (مدارک)
                    </Button>
                    {q.allowExperiential && (
                      <Button
                        size="sm"
                        variant="success"
                        className="text-[10px] font-bold"
                        loading={busyId === `${q.id}:approved:experiential`}
                        onClick={() => void reviewQualification(q, "approved", "experiential")}
                      >
                        تایید (تجربه)
                      </Button>
                    )}
                    <Button size="sm" variant="danger" className="text-[10px]" loading={busyId === `${q.id}:rejected:`} onClick={() => void reviewQualification(q, "rejected")}>
                      رد
                    </Button>
                    <Button size="sm" variant="danger" className="text-[10px]" loading={busyId === `${q.id}:suspended:`} onClick={() => void reviewQualification(q, "suspended")}>
                      معلق
                    </Button>
                    <Button size="sm" variant="outline" className="text-[10px]" loading={busyId === `${q.id}:review_required:`} onClick={() => void reviewQualification(q, "review_required")}>
                      درخواست بازبینی
                    </Button>
                    {q.decisionSource !== "admin" && (
                      <Button size="sm" variant="outline" className="text-[10px]" loading={busyId === `${q.id}:reevaluate:`} onClick={() => void reevaluateQualification(q)}>
                        ارزیابی مجدد خودکار
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <p className="pt-1 text-[10px] text-text-faint">
            تایید نهایی توسط موتور تاییدیه بررسی می‌شود: خدمات دارای مجوز فقط با مجوز قانونی معتبر تایید می‌شوند و مسیر تجربه هرگز جایگزین مجوز نمی‌شود. همه تصمیم‌ها در گزارش ممیزی ثبت می‌شود.
          </p>
        </div>
      </Modal>
      </div>
    </StaffPage>
  );
}
