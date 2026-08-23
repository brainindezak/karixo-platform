"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Upload,
  CheckCircle,
  Clock,
  AlertCircle,
  Camera,
  FileText,
  Award,
  XCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatJalaliDate } from "@/core/utils/jalali";
import { authHeaders } from "@/components/auth/session";
import { processImage, uploadImage } from "@/core/utils/image";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

interface VerificationDoc {
  id: string;
  documentType: string;
  fileUrl: string;
  status: "pending" | "approved" | "rejected";
  reviewNote: string | null;
  createdAt: string;
}

const DOC_DEFS = [
  { type: "national_card", label: "کارت ملی هوشمند", description: "تصویر واضح از رو و پشت کارت ملی", required: true, icon: <FileText size={20} /> },
  { type: "selfie", label: "عکس سلفی با کارت ملی", description: "عکس شفاف چهره در کنار کارت ملی جهت احراز چهره", required: true, icon: <Camera size={20} /> },
  { type: "license", label: "پروانه کسب یا مجوز صنفی", description: "پروانه کسب معتبر یا معرفی‌نامه از اتحادیه صنفی", required: false, icon: <Award size={20} /> },
  { type: "certificate", label: "گواهینامه‌های فنی و حرفه‌ای", description: "مدارک تخصصی، دوره‌های مهارتی و تقدیرنامه‌ها", required: false, icon: <Award size={20} /> },
];

const statusMap: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  approved: { label: "تایید شده", variant: "success" },
  pending: { label: "در حال بررسی", variant: "warning" },
  rejected: { label: "رد شده", variant: "danger" },
};

export default function VerificationPage() {
  const [docs, setDocs] = useState<VerificationDoc[]>([]);
  const [verificationStatus, setVerificationStatus] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [uploadingType, setUploadingType] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/specialists/me", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setDocs(d.data.documents || []);
          setVerificationStatus(d.data.verificationStatus);
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  const getDoc = (type: string) => docs.find((d) => d.documentType === type);

  const handleUpload = async (type: string) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*,.pdf";
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      setUploadingType(type);
      playClickTick();
      try {
        let url: string | null = null;
        if (file.type.startsWith("image/")) {
          const processed = await processImage(file, { maxDimension: 1280, quality: 0.8 });
          url = await uploadImage(processed.blob, "verification", authHeaders);
        } else {
          const form = new FormData();
          form.append("file", file);
          form.append("folder", "verification");
          const res = await fetch("/api/files/upload", { method: "POST", headers: authHeaders(), body: form });
          const data = await res.json();
          if (res.ok && data.success) url = data.data.url;
        }
        if (!url) {
          showToast("error", "خطا در بارگذاری فایل");
          return;
        }
        const res = await fetch("/api/specialists/me/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ documentType: type, fileUrl: url }),
        });
        const data = await res.json();
        if (res.ok) {
          playSuccessChime();
          showToast("success", "مدرک بارگذاری شد و در نوبت تایید قرار گرفت");
          setDocs((prev) => [
            ...prev.filter((d) => d.documentType !== type),
            {
              id: data.data.id,
              documentType: type,
              fileUrl: url,
              status: "pending",
              reviewNote: null,
              createdAt: data.data.createdAt,
            },
          ]);
        } else {
          showToast("error", data.message || "خطا در ثبت مدرک");
        }
      } catch {
        showToast("error", "فایل نامعتبر است");
      } finally {
        setUploadingType(null);
      }
    };
    input.click();
  };

  const approvedRequired = DOC_DEFS.filter(
    (d) => d.required && getDoc(d.type)?.status === "approved"
  ).length;
  const requiredTotal = DOC_DEFS.filter((d) => d.required).length;
  const isVerified = verificationStatus === "approved";
  const progress = Math.round((docs.filter((d) => d.status === "approved").length / DOC_DEFS.length) * 100);

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/profile" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به پروفایل</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <ShieldCheck size={16} className="text-emerald-400" />
            <span>احراز هویت و تایید صلاحیت متخصص</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full min-w-0">
        {loading ? (
          <div className="text-zinc-400 text-xs text-center py-8">در حال بارگذاری وضعیت مدارک...</div>
        ) : (
          <>
            {/* Status Overview */}
            <div className={`rounded-3xl p-6 border ${isVerified ? "bg-emerald-950/20 border-emerald-500/30" : "bg-amber-950/20 border-amber-500/30"}`}>
              <div className="flex items-center gap-4">
                <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${isVerified ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-400"}`}>
                  {isVerified ? <CheckCircle size={28} /> : <Clock size={28} />}
                </div>
                <div className="flex-1">
                  <h2 className="font-bold text-base text-white mb-1">
                    {isVerified ? "حساب کاربری شما احراز هویت و تایید شده است ✓" : "فرآیند احراز هویت در جریان است"}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {isVerified
                      ? "شما دارای نشان اعتماد طلایی کاریکسو هستید و در اولویت دریافت سفارش‌ها قرار دارید."
                      : `${approvedRequired.toLocaleString("fa-IR")} از ${requiredTotal.toLocaleString("fa-IR")} مدرک ضروری تایید شده است`}
                  </p>
                </div>
              </div>
              <div className="mt-4 h-2 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
                <div
                  className={`h-full transition-all ${isVerified ? "bg-emerald-500" : "bg-amber-500"}`}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            {/* Info */}
            <div className="bg-gradient-to-r from-blue-950/40 via-zinc-900/60 to-blue-950/40 border border-blue-500/20 rounded-3xl p-5">
              <div className="flex items-start gap-3">
                <AlertCircle size={18} className="text-blue-400 shrink-0 mt-0.5" />
                <div className="text-xs text-zinc-300 leading-relaxed">
                  <p className="font-bold text-white mb-1">اهمیت احراز هویت در کاریکسو:</p>
                  <p>تایید مدارک هویت و مهارت، اعتماد کارفرمایان را تا ۵ برابر افزایش می‌دهد و سقف برداشت روزانه شما را آزاد می‌سازد. مدارک پس از بارگذاری توسط کارشناسان امنیتی ظرف کمتر از ۲ ساعت کاری بررسی می‌شوند.</p>
                </div>
              </div>
            </div>

            {/* Documents */}
            <div className="space-y-3">
              <h3 className="font-bold text-sm text-zinc-200">مدارک شناسایی و مهارتی</h3>
              {DOC_DEFS.map((def) => {
                const doc = getDoc(def.type);
                const status = doc
                  ? statusMap[doc.status] || statusMap.pending
                  : { label: "بارگذاری نشده", variant: "default" as const };
                const isUploading = uploadingType === def.type;
                return (
                  <div key={def.type} className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 hover:border-blue-500/40 transition-all card-lift">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5 flex-1">
                        <div className="w-12 h-12 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-blue-400 shrink-0">
                          {def.icon}
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <h4 className="font-bold text-sm text-white">{def.label}</h4>
                            {def.required && <Badge variant="danger" size="sm">الزامی</Badge>}
                            <Badge variant={status.variant} size="sm">{status.label}</Badge>
                          </div>
                          <p className="text-xs text-zinc-400 mb-2">{def.description}</p>
                          {doc && (
                            <div className="flex items-center gap-3 flex-wrap text-[10px] text-zinc-500">
                              <span>تاریخ ثبت: {formatJalaliDate(doc.createdAt)}</span>
                              {doc.fileUrl && (
                                <a
                                  href={doc.fileUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-blue-400 hover:underline font-bold"
                                >
                                  مشاهده فایل مدرک
                                </a>
                              )}
                            </div>
                          )}
                          {doc?.reviewNote && (
                            <div className="mt-2 p-2.5 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-300">
                              <XCircle size={13} className="inline ml-1" />
                              علت رد: {doc.reviewNote}
                            </div>
                          )}
                        </div>
                      </div>

                      <Button
                        variant={doc?.status === "approved" ? "outline" : "primary"}
                        size="sm"
                        onClick={() => handleUpload(def.type)}
                        loading={isUploading}
                        disabled={doc?.status === "pending"}
                        className={`text-xs font-bold rounded-xl shrink-0 ${doc?.status === "approved" ? "border-zinc-800 text-zinc-300" : "bg-blue-600 hover:bg-blue-500"}`}
                      >
                        <Upload size={14} className="ml-1" />
                        {!doc ? "بارگذاری مدرک" : doc.status === "approved" ? "به‌روزرسانی" : "در حال بررسی"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
