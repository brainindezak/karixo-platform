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
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatJalaliDate } from "@/core/utils/jalali";
import { authHeaders } from "@/components/auth/session";
import { processImage, uploadImage } from "@/core/utils/image";

// ─── KARIXO SPECIALIST VERIFICATION ────────────────────────────────────────
// Documents are stored in PostgreSQL (verification_documents) and uploaded
// through the global upload endpoint (magic-byte validated). Statuses come
// from the DB — no static mock docs.

interface VerificationDoc {
  id: string;
  documentType: string;
  fileUrl: string;
  status: "pending" | "approved" | "rejected";
  reviewNote: string | null;
  createdAt: string;
}

const DOC_DEFS = [
  { type: "national_card", label: "کارت ملی", description: "تصویر واضح از دو طرف کارت ملی", required: true, icon: <FileText size={20} /> },
  { type: "selfie", label: "عکس سلفی با کارت ملی", description: "عکسی از خودتان که کارت ملی را در دست دارید", required: true, icon: <Camera size={20} /> },
  { type: "license", label: "مجوز فعالیت (اختیاری)", description: "پروانه کسب یا مجوز رسمی فعالیت شغلی", required: false, icon: <Award size={20} /> },
  { type: "certificate", label: "گواهینامه‌های تخصصی", description: "مدارک آموزشی و گواهی مهارت", required: false, icon: <Award size={20} /> },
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
          showToast("success", "مدرک بارگذاری شد و در انتظار بررسی است");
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
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/profile" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">احراز هویت</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {loading ? (
          <div className="text-text-secondary text-sm">در حال بارگذاری...</div>
        ) : (
          <>
            {/* Status Overview */}
            <div className={`rounded-3xl p-6 border ${isVerified ? "bg-success/10 border-success/20" : "bg-warning/10 border-warning/20"}`}>
              <div className="flex items-center gap-4">
                <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${isVerified ? "bg-success/20 text-success" : "bg-warning/20 text-warning"}`}>
                  {isVerified ? <CheckCircle size={26} /> : <Clock size={26} />}
                </div>
                <div className="flex-1">
                  <h2 className="font-bold text-lg mb-1">
                    {isVerified ? "حساب شما احراز هویت شده است" : "احراز هویت در جریان است"}
                  </h2>
                  <p className="text-sm text-text-secondary">
                    {isVerified
                      ? "شما می‌توانید به تمام امکانات پلتفرم دسترسی داشته باشید"
                      : `${approvedRequired} از ${requiredTotal} مدرک ضروری تایید شده است`}
                  </p>
                </div>
              </div>
              <div className="mt-4 h-2 bg-bg rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${isVerified ? "bg-success" : "bg-warning"}`}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            {/* Info */}
            <div className="bg-accent/10 border border-accent/20 rounded-2xl p-4">
              <div className="flex items-start gap-3">
                <AlertCircle size={18} className="text-accent shrink-0 mt-0.5" />
                <div className="text-sm text-text-secondary">
                  <p className="font-medium text-text mb-1">چرا احراز هویت مهم است؟</p>
                  <p>احراز هویت اعتماد مشتریان را جلب می‌کند، امکان دریافت درخواست‌های بیشتر را فراهم می‌آورد و
                    نشان دهنده تعهد شما به کیفیت خدمات است. مدارک پس از بررسی توسط تیم پشتیبانی تایید می‌شوند.</p>
                </div>
              </div>
            </div>

            {/* Documents */}
            <div className="space-y-3">
              <h3 className="font-bold text-sm text-text-secondary">مدارک ارسالی</h3>
              {DOC_DEFS.map((def) => {
                const doc = getDoc(def.type);
                const status = doc
                  ? statusMap[doc.status] || statusMap.pending
                  : { label: "بارگذاری نشده", variant: "default" as const };
                const isUploading = uploadingType === def.type;
                return (
                  <div key={def.type} className="bg-surface border border-border rounded-3xl p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3 flex-1">
                        <div className="w-12 h-12 rounded-2xl bg-bg flex items-center justify-center text-accent shrink-0">
                          {def.icon}
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <h4 className="font-bold text-sm">{def.label}</h4>
                            {def.required && <Badge variant="danger" size="sm">ضروری</Badge>}
                            <Badge variant={status.variant} size="sm">{status.label}</Badge>
                          </div>
                          <p className="text-xs text-text-muted mb-2">{def.description}</p>
                          {doc && (
                            <div className="flex items-center gap-3 flex-wrap">
                              <p className="text-[10px] text-text-muted">
                                آخرین بارگذاری: {formatJalaliDate(doc.createdAt)}
                              </p>
                              {doc.fileUrl && (
                                <a
                                  href={doc.fileUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[10px] text-accent hover:underline"
                                >
                                  مشاهده فایل
                                </a>
                              )}
                            </div>
                          )}
                          {doc?.reviewNote && (
                            <div className="mt-2 p-2 bg-danger/10 border border-danger/20 rounded-lg text-xs text-danger">
                              <XCircle size={12} className="inline ml-1" />
                              {doc.reviewNote}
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
                      >
                        <Upload size={14} />
                        {!doc ? "بارگذاری" : doc.status === "approved" ? "به‌روزرسانی" : "در حال بررسی"}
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
