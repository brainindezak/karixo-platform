"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Search,
  Eye,
  CheckCircle,
  XCircle,
  Star,
  Briefcase,
  ShieldCheck,
  FileText,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";

// ─── KARIXO ADMIN SPECIALISTS (final completion) ────────────────────────────
// Real registry from PostgreSQL + functional verification-document review
// (approve/reject each document; status recomputed server-side).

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
  documents: Array<{ documentType: string; status: string }>;
  createdAt: string;
}

const DOC_LABELS: Record<string, string> = {
  national_card: "کارت ملی",
  selfie: "سلفی با کارت ملی",
  license: "مجوز فعالیت",
  certificate: "گواهینامه تخصصی",
};

const statusMeta: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  approved: { label: "تایید شده", variant: "success" },
  pending: { label: "در انتظار", variant: "warning" },
  rejected: { label: "رد شده", variant: "danger" },
};

export default function AdminSpecialistsPage() {
  const [specialists, setSpecialists] = useState<AdminSpecialist[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [reviewTarget, setReviewTarget] = useState<AdminSpecialist | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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

  const reviewDocument = async (docType: string, action: "approve" | "reject") => {
    if (!reviewTarget) return;
    const doc = reviewTarget.documents.find((d) => d.documentType === docType);
    if (!doc) return;
    setBusyId(`${docType}:${action}`);
    try {
      const res = await fetch(`/api/admin/specialists/${reviewTarget.id}/documents/${encodeURIComponent(docType)}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ action }),
      });
      const d = await res.json();
      if (res.ok) {
        showToast("success", d.message || "بررسی ثبت شد");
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

  // Approve/reject ALL pending documents of a specialist (one-click flow).
  const reviewAll = async (spc: AdminSpecialist, action: "approve" | "reject") => {
    setBusyId(`all:${spc.id}`);
    const pending = spc.documents.filter((d) => d.status === "pending");
    try {
      for (const doc of pending) {
        await fetch(`/api/admin/specialists/${spc.id}/documents/${encodeURIComponent(doc.documentType)}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ action }),
        });
      }
      showToast("success", action === "approve" ? "مدارک تایید شدند" : "مدارک رد شدند");
      load();
    } catch {
      showToast("error", "خطا در بررسی مدارک");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold">مدیریت متخصصین</h1>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Filters */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 max-w-sm">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی متخصص..."
              className="w-full bg-surface border border-border rounded-xl pr-9 pl-3 py-2 text-sm outline-none focus:border-accent"
            />
          </div>
          {["all", "approved", "pending", "rejected"].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                statusFilter === s
                  ? "bg-accent text-white border-accent"
                  : "bg-surface text-text-secondary border-border hover:text-text"
              }`}
            >
              {s === "all" ? "همه" : statusMeta[s]?.label || s}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : specialists.length === 0 ? (
          <EmptyState icon={<ShieldCheck size={40} />} title="متخصصی یافت نشد" />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {specialists.map((spc) => {
              const meta = statusMeta[spc.verificationStatus] || statusMeta.pending;
              const pendingDocs = spc.documents.filter((d) => d.status === "pending");
              return (
                <div key={spc.id} className="bg-surface border border-border rounded-3xl p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-full bg-accent/15 flex items-center justify-center text-accent font-bold text-lg shrink-0">
                        {spc.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={spc.avatarUrl} alt={spc.name} className="w-full h-full rounded-full object-cover" />
                        ) : (
                          spc.name[0]
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm flex items-center gap-2">
                          {spc.name}
                          <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                        </div>
                        <div className="text-xs text-text-muted font-mono" dir="ltr">{spc.phone}</div>
                        <div className="flex items-center gap-3 text-xs text-text-muted mt-1">
                          <span className="flex items-center gap-0.5">
                            <Star size={12} className="fill-warning text-warning" />
                            {spc.rating.toFixed(1)}
                          </span>
                          <span className="flex items-center gap-1">
                            <Briefcase size={12} />
                            {spc.jobs.toLocaleString("fa-IR")} کار
                          </span>
                          <span>{spc.skills.length.toLocaleString("fa-IR")} مهارت</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                      <Button variant="outline" size="sm" onClick={() => setReviewTarget(spc)}>
                        <Eye size={14} />
                        بررسی مدارک
                        {pendingDocs.length > 0 && (
                          <span className="mr-1 w-4 h-4 rounded-full bg-warning text-white text-[9px] flex items-center justify-center">
                            {pendingDocs.length.toLocaleString("fa-IR")}
                          </span>
                        )}
                      </Button>
                      {pendingDocs.length > 0 && (
                        <>
                          <Button variant="success" size="sm" loading={busyId === `all:${spc.id}`} onClick={() => void reviewAll(spc, "approve")}>
                            <CheckCircle size={14} />
                            تایید همه
                          </Button>
                          <Button variant="danger" size="sm" loading={busyId === `all:${spc.id}`} onClick={() => void reviewAll(spc, "reject")}>
                            <XCircle size={14} />
                            رد همه
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Document review modal */}
      <Modal
        open={reviewTarget !== null}
        onClose={() => setReviewTarget(null)}
        title={`بررسی مدارک — ${reviewTarget?.name ?? ""}`}
        size="md"
      >
        <div className="space-y-3">
          {reviewTarget?.documents.length === 0 ? (
            <p className="text-sm text-text-muted text-center py-4">مدرکی بارگذاری نشده است.</p>
          ) : (
            reviewTarget?.documents.map((doc) => {
              const meta = statusMeta[doc.status] || statusMeta.pending;
              return (
                <div key={doc.documentType} className="bg-bg border border-border rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      <FileText size={15} className="text-accent" />
                      <span className="text-sm font-medium">{DOC_LABELS[doc.documentType] || doc.documentType}</span>
                      <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                    </div>
                    {doc.status === "pending" && (
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant="success" loading={busyId === `${doc.documentType}:approve`} onClick={() => void reviewDocument(doc.documentType, "approve")}>
                          <CheckCircle size={13} />
                          تایید
                        </Button>
                        <Button size="sm" variant="danger" loading={busyId === `${doc.documentType}:reject`} onClick={() => void reviewDocument(doc.documentType, "reject")}>
                          <XCircle size={13} />
                          رد
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <p className="text-[10px] text-text-muted">
            با تایید کارت ملی و سلفی، وضعیت احراز متخصص به «تایید شده» ارتقا می‌یابد.
          </p>
        </div>
      </Modal>
    </div>
  );
}
