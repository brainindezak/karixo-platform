"use client";

import { useState, useEffect, type ReactNode } from "react";
import {
  Upload,
  CheckCircle,
  Clock,
  Camera,
  FileText,
  Award,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { showToast } from "@/components/ui/Toast";
import { formatJalaliDate } from "@/core/utils/jalali";
import { authHeaders } from "@/components/auth/session";
import { processImage, uploadImage } from "@/core/utils/image";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";
import { isIdentityApproved } from "@/core/trust/identityStatus";
import {
  DOCUMENT_DESCRIPTION_FA,
  getIdentityRequirements,
  type DocumentType,
} from "@/db/service-requirements";

interface VerificationDoc {
  id: string;
  documentType: string;
  fileUrl: string;
  status: "pending" | "approved" | "rejected";
  reviewNote: string | null;
  createdAt: string;
}

const DOC_ICONS: Record<DocumentType, ReactNode> = {
  national_card: <FileText size={20} />,
  selfie: <Camera size={20} />,
  license: <Award size={20} />,
  certificate: <Award size={20} />,
};

// One source. The four slots, their labels, their descriptions and — critically
// — which of them are REQUIRED all come from the shared requirement registry,
// which is the same registry the upload endpoint validates against and the same
// list the admin review writer gates identity on. This used to be a fourth
// hard-coded copy of the same four types.
const DOC_DEFS = getIdentityRequirements()
  .filter((r): r is typeof r & { documentType: DocumentType } => r.documentType !== null)
  .map((r) => ({
    type: r.documentType,
    label: r.labelFa,
    description: DOCUMENT_DESCRIPTION_FA[r.documentType],
    required: r.required,
    icon: DOC_ICONS[r.documentType],
  }));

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
  const isVerified = isIdentityApproved(verificationStatus);
  const progress = Math.round((docs.filter((d) => d.status === "approved").length / DOC_DEFS.length) * 100);

  return (
    <AppPage maxWidth="3xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/specialist/dashboard"
          backLabel="بازگشت به میز کار"
          title="احراز هویت و مدارک"
          description="کارت ملی و عکس سلفی پایهٔ احراز هویت است. مدارک تخصصی/مجوز بسته به خدماتی که انتخاب می‌کنید لازم می‌شوند."
        />

        <Alert tone="info" title="احراز صلاحیت بر اساس خدمات شماست">
          سطح مدارک موردنیاز به خدماتی که انتخاب کرده‌اید بستگی دارد. برای دیدن وضعیت هر خدمت و اینکه چه مدرکی لازم است، به{" "}
          <a href="/specialist/qualifications" className="font-bold text-accent hover:underline">
            صفحهٔ احراز صلاحیت خدمات
          </a>{" "}
          بروید. اگر هنوز خدمتی انتخاب نکرده‌اید، ابتدا از بخش{" "}
          <a href="/specialist/services" className="font-bold text-accent hover:underline">
            نحوه ارائه خدمات
          </a>{" "}
          خدمات خود را مشخص کنید.
        </Alert>

        {loading ? (
          <p className="py-10 text-center text-sm text-text-muted">در حال بارگذاری وضعیت مدارک...</p>
        ) : (
          <>
            <div className={`rounded-2xl border p-6 ${isVerified ? "border-success/30 bg-success/8" : "border-warning/30 bg-warning/8"}`}>
              <div className="flex items-center gap-4">
                <div className={`flex h-14 w-14 items-center justify-center rounded-2xl ${isVerified ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>
                  {isVerified ? <CheckCircle size={28} /> : <Clock size={28} />}
                </div>
                <div className="flex-1">
                  <h2 className="mb-1 text-base font-bold text-text">
                    {isVerified ? "حساب شما احراز هویت شده است" : "فرآیند احراز هویت در جریان است"}
                  </h2>
                  <p className="text-xs text-text-secondary">
                    {isVerified
                      ? "نشان تایید کاریکسو روی پروفایل شما نمایش داده می‌شود."
                      : `${approvedRequired.toLocaleString("fa-IR")} از ${requiredTotal.toLocaleString("fa-IR")} مدرک ضروری تایید شده است`}
                  </p>
                </div>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full border border-border bg-surface-muted">
                <div
                  className={`h-full transition-all ${isVerified ? "bg-success" : "bg-warning"}`}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <Alert tone="info" title="چرا احراز هویت لازم است؟">
              تایید مدارک هویت و مهارت، اعتماد کارفرما را افزایش می‌دهد و امکان تسویه به شبا را پس از تایید مالی باز می‌کند. مدارک پس از بارگذاری توسط کارشناسان بررسی می‌شوند.
            </Alert>

            <div className="space-y-3">
              <h3 className="text-sm font-bold text-text">مدارک شناسایی و مهارتی</h3>
              {DOC_DEFS.map((def) => {
                const doc = getDoc(def.type);
                const status = doc
                  ? statusMap[doc.status] || statusMap.pending
                  : { label: "بارگذاری نشده", variant: "default" as const };
                const isUploading = uploadingType === def.type;
                return (
                  <div key={def.type} className="surface-card surface-card-hover p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex flex-1 items-start gap-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-border bg-surface-muted text-accent">
                          {def.icon}
                        </div>
                        <div className="flex-1">
                          <div className="mb-1 flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-text">{def.label}</h4>
                            {def.required && <Badge variant="danger" size="sm">الزامی</Badge>}
                            <Badge variant={status.variant} size="sm">{status.label}</Badge>
                          </div>
                          <p className="mb-2 text-xs text-text-muted">{def.description}</p>
                          {doc && (
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-text-faint">
                              <span>تاریخ ثبت: {formatJalaliDate(doc.createdAt)}</span>
                              {doc.fileUrl && (
                                <a
                                  href={doc.fileUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-bold text-accent hover:underline"
                                >
                                  مشاهده فایل مدرک
                                </a>
                              )}
                            </div>
                          )}
                          {doc?.reviewNote && (
                            <div className="mt-2 rounded-xl border border-danger/20 bg-danger/10 p-2.5 text-xs text-danger">
                              <XCircle size={13} className="ml-1 inline" />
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
                        className="shrink-0"
                      >
                        <Upload size={14} />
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
    </AppPage>
  );
}
