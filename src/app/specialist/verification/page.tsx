"use client";

import { useState } from "react";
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
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatJalaliDate } from "@/core/utils/jalali";

interface VerificationDoc {
  id: string;
  type: string;
  label: string;
  description: string;
  required: boolean;
  status: "pending" | "approved" | "rejected" | "not_uploaded";
  uploadedAt?: string;
  reviewNote?: string;
  icon: React.ReactNode;
}

const initialDocs: VerificationDoc[] = [
  {
    id: "national_card",
    type: "national_card",
    label: "کارت ملی",
    description: "تصویر واضح از دو طرف کارت ملی",
    required: true,
    status: "approved",
    uploadedAt: new Date(Date.now() - 604800000).toISOString(),
    icon: <FileText size={20} />,
  },
  {
    id: "selfie",
    type: "selfie",
    label: "عکس سلفی با کارت ملی",
    description: "عکسی از خودتان که کارت ملی را در دست دارید",
    required: true,
    status: "approved",
    uploadedAt: new Date(Date.now() - 604800000).toISOString(),
    icon: <Camera size={20} />,
  },
  {
    id: "license",
    type: "license",
    label: "مجوز فعالیت (اختیاری)",
    description: "پروانه کسب یا مجوز رسمی فعالیت شغلی",
    required: false,
    status: "pending",
    uploadedAt: new Date(Date.now() - 86400000).toISOString(),
    icon: <Award size={20} />,
  },
  {
    id: "certificate",
    type: "certificate",
    label: "گواهینامه‌های تخصصی",
    description: "مدارک آموزشی و گواهی مهارت",
    required: false,
    status: "not_uploaded",
    icon: <Award size={20} />,
  },
];

const statusMap: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  approved: { label: "تایید شده", variant: "success" },
  pending: { label: "در حال بررسی", variant: "warning" },
  rejected: { label: "رد شده", variant: "danger" },
  not_uploaded: { label: "بارگذاری نشده", variant: "default" },
};

export default function VerificationPage() {
  const [docs, setDocs] = useState<VerificationDoc[]>(initialDocs);
  const approvedCount = docs.filter((d) => d.status === "approved").length;
  const requiredApproved = docs.filter((d) => d.required && d.status === "approved").length;
  const requiredTotal = docs.filter((d) => d.required).length;
  const isVerified = requiredApproved === requiredTotal;

  const handleUpload = (docId: string) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*,.pdf";
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        setDocs((prev) =>
          prev.map((d) =>
            d.id === docId ? { ...d, status: "pending" as const, uploadedAt: new Date().toISOString() } : d
          )
        );
        showToast("success", `فایل "${file.name}" با موفقیت بارگذاری شد و در انتظار بررسی است`);
      }
    };
    input.click();
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <ToastContainer />

      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">احراز هویت</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Status Overview */}
        <div className={`rounded-3xl p-6 border ${isVerified ? "bg-[#22c55e]/10 border-[#22c55e]/20" : "bg-[#f59e0b]/10 border-[#f59e0b]/20"}`}>
          <div className="flex items-center gap-4">
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${isVerified ? "bg-[#22c55e]/20 text-[#22c55e]" : "bg-[#f59e0b]/20 text-[#f59e0b]"}`}>
              {isVerified ? <CheckCircle size={26} /> : <Clock size={26} />}
            </div>
            <div className="flex-1">
              <h2 className="font-bold text-lg mb-1">
                {isVerified ? "حساب شما احراز هویت شده است" : "احراز هویت در جریان است"}
              </h2>
              <p className="text-sm text-[#a1a1aa]">
                {isVerified
                  ? "شما می‌توانید به تمام امکانات پلتفرم دسترسی داشته باشید"
                  : `${requiredApproved} از ${requiredTotal} مدرک ضروری تایید شده است`}
              </p>
            </div>
          </div>
          <div className="mt-4 h-2 bg-[#09090b] rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${isVerified ? "bg-[#22c55e]" : "bg-[#f59e0b]"}`}
              style={{ width: `${(approvedCount / docs.length) * 100}%` }}
            />
          </div>
        </div>

        {/* Info */}
        <div className="bg-[#3b82f6]/10 border border-[#3b82f6]/20 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <AlertCircle size={18} className="text-[#3b82f6] shrink-0 mt-0.5" />
            <div className="text-sm text-[#a1a1aa]">
              <p className="font-medium text-[#fafafa] mb-1">چرا احراز هویت مهم است؟</p>
              <p>احراز هویت اعتماد مشتریان را جلب می‌کند، امکان دریافت درخواست‌های بیشتر را فراهم می‌آورد و
                نشان دهنده تعهد شما به کیفیت خدمات است.</p>
            </div>
          </div>
        </div>

        {/* Documents */}
        <div className="space-y-3">
          <h3 className="font-bold text-sm text-[#a1a1aa]">مدارک ارسالی</h3>
          {docs.map((doc) => {
            const status = statusMap[doc.status];
            return (
              <div key={doc.id} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 flex-1">
                    <div className="w-12 h-12 rounded-2xl bg-[#09090b] flex items-center justify-center text-[#3b82f6] shrink-0">
                      {doc.icon}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <h4 className="font-bold text-sm">{doc.label}</h4>
                        {doc.required && <Badge variant="danger" size="sm">ضروری</Badge>}
                        <Badge variant={status.variant} size="sm">{status.label}</Badge>
                      </div>
                      <p className="text-xs text-[#71717a] mb-2">{doc.description}</p>
                      {doc.uploadedAt && (
                        <p className="text-[10px] text-[#71717a]">
                          آخرین بارگذاری: {formatJalaliDate(doc.uploadedAt)}
                        </p>
                      )}
                      {doc.reviewNote && (
                        <div className="mt-2 p-2 bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-lg text-xs text-[#ef4444]">
                          {doc.reviewNote}
                        </div>
                      )}
                    </div>
                  </div>
                  <Button
                    variant={doc.status === "approved" ? "outline" : "primary"}
                    size="sm"
                    onClick={() => handleUpload(doc.id)}
                    disabled={doc.status === "pending"}
                  >
                    <Upload size={14} />
                    {doc.status === "not_uploaded" ? "بارگذاری" : "به‌روزرسانی"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
