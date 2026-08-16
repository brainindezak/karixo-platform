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
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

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
  license: "مجوز فعالیت و پروانه کسب",
  certificate: "گواهینامه فنی و حرفه‌ای",
};

const statusMeta: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  approved: { label: "تایید شده", variant: "success" },
  pending: { label: "در انتظار بررسی", variant: "warning" },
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
    playClickTick();
    try {
      const res = await fetch(`/api/admin/specialists/${reviewTarget.id}/documents/${encodeURIComponent(docType)}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ action }),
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

  const reviewAll = async (spc: AdminSpecialist, action: "approve" | "reject") => {
    setBusyId(`all:${spc.id}`);
    playClickTick();
    const pending = spc.documents.filter((d) => d.status === "pending");
    try {
      for (const doc of pending) {
        await fetch(`/api/admin/specialists/${spc.id}/documents/${encodeURIComponent(doc.documentType)}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ action }),
        });
      }
      playSuccessChime();
      showToast("success", action === "approve" ? "تمام مدارک تایید شدند" : "تمام مدارک رد شدند");
      load();
    } catch {
      showToast("error", "خطا در بررسی مدارک");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
              <ArrowRight size={16} />
              <span>پنل مدیریت</span>
            </Link>
            <span className="text-zinc-700">|</span>
            <div className="flex items-center gap-2 font-bold text-sm text-white">
              <UserCheck size={16} className="text-emerald-400" />
              <span>مدیریت و احراز هویت متخصصین کاریکسو</span>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        {/* Filters */}
        <div className="flex items-center gap-3 flex-wrap bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی متخصص با نام، مهارت..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pr-9 pl-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-blue-500"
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
                  : "bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white"
              }`}
            >
              {s === "all" ? "همه وضعیت‌ها" : statusMeta[s]?.label || s}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : specialists.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
            <EmptyState icon={<ShieldCheck size={40} className="text-zinc-600" />} title="متخصصی با این مشخصات یافت نشد" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {specialists.map((spc) => {
              const meta = statusMeta[spc.verificationStatus] || statusMeta.pending;
              const pendingDocs = spc.documents.filter((d) => d.status === "pending");
              return (
                <div key={spc.id} className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 hover:border-blue-500/40 transition-all card-lift">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-lg shrink-0">
                        {spc.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={spc.avatarUrl} alt={spc.name} className="w-full h-full rounded-2xl object-cover" />
                        ) : (
                          spc.name[0]
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-white flex items-center gap-2">
                          <span>{spc.name}</span>
                          <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                        </div>
                        <div className="text-xs text-zinc-400 mt-0.5" dir="ltr">{spc.phone}</div>
                        <div className="flex items-center gap-3 text-xs text-zinc-400 mt-1.5 flex-wrap">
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

                    <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                      <Button variant="outline" size="sm" className="text-xs border-zinc-800" onClick={() => setReviewTarget(spc)}>
                        <Eye size={13} className="ml-1" />
                        بررسی مدارک
                        {pendingDocs.length > 0 && (
                          <span className="mr-1 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center">
                            {pendingDocs.length.toLocaleString("fa-IR")}
                          </span>
                        )}
                      </Button>
                      {pendingDocs.length > 0 && (
                        <>
                          <Button variant="success" size="sm" className="text-xs font-bold" loading={busyId === `all:${spc.id}`} onClick={() => void reviewAll(spc, "approve")}>
                            <CheckCircle size={13} className="ml-1" />
                            تایید همه
                          </Button>
                          <Button variant="danger" size="sm" className="text-xs" loading={busyId === `all:${spc.id}`} onClick={() => void reviewAll(spc, "reject")}>
                            <XCircle size={13} className="ml-1" />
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
      </main>

      {/* Document review modal */}
      <Modal
        open={reviewTarget !== null}
        onClose={() => setReviewTarget(null)}
        title={`بررسی و تایید مدارک — ${reviewTarget?.name ?? ""}`}
        size="md"
      >
        <div className="space-y-3 py-2 text-xs">
          {reviewTarget?.documents.length === 0 ? (
            <p className="text-zinc-500 text-center py-4">مدرکی توسط این متخصص بارگذاری نشده است.</p>
          ) : (
            reviewTarget?.documents.map((doc) => {
              const meta = statusMeta[doc.status] || statusMeta.pending;
              return (
                <div key={doc.documentType} className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      <FileText size={15} className="text-blue-400" />
                      <span className="font-bold text-white text-xs">{DOC_LABELS[doc.documentType] || doc.documentType}</span>
                      <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                    </div>
                    {doc.status === "pending" && (
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant="success" className="text-xs font-bold" loading={busyId === `${doc.documentType}:approve`} onClick={() => void reviewDocument(doc.documentType, "approve")}>
                          <CheckCircle size={13} className="ml-1" />
                          تایید مدرک
                        </Button>
                        <Button size="sm" variant="danger" className="text-xs" loading={busyId === `${doc.documentType}:reject`} onClick={() => void reviewDocument(doc.documentType, "reject")}>
                          <XCircle size={13} className="ml-1" />
                          رد مدرک
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <p className="text-[10px] text-zinc-500 pt-2">
            با تایید کارت ملی هوشمند و عکس سلفی، نشان احراز هویت طلایی به صورت خودکار به متخصص اعطا می‌گردد.
          </p>
        </div>
      </Modal>
    </div>
  );
}
