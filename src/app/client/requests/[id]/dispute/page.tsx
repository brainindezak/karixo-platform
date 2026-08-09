"use client";

import { useState, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, AlertCircle, Send, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { FileUploader } from "@/components/ui/FileUploader";
import { showToast, ToastContainer } from "@/components/ui/Toast";

const DISPUTE_REASONS = [
  { id: "service_incomplete", label: "خدمات ناقص انجام شده" },
  { id: "quality_issue", label: "مشکل کیفیت کار" },
  { id: "specialist_absent", label: "متخصص حاضر نشد" },
  { id: "payment_problem", label: "مشکل پرداختی" },
  { id: "damage", label: "خسارت به اموال" },
  { id: "other", label: "سایر موارد" },
];

export default function DisputePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!reason) {
      showToast("error", "لطفا دلیل شکایت را انتخاب کنید");
      return;
    }
    if (!description.trim() || description.length < 30) {
      showToast("error", "توضیحات باید حداقل ۳۰ کاراکتر باشد");
      return;
    }
    setSubmitting(true);
    // Mock submission
    setTimeout(() => {
      showToast("success", "شکایت شما ثبت شد. تیم پشتیبانی در اسرع وقت بررسی می‌کند.");
      setSubmitting(false);
      setTimeout(() => router.push(`/client/requests/${id}`), 800);
    }, 800);
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <ToastContainer />

      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href={`/client/requests/${id}`} className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">ثبت شکایت</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Warning */}
        <div className="bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <ShieldAlert size={20} className="text-[#ef4444] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm mb-1">توجه:</h3>
              <p className="text-xs text-[#a1a1aa] leading-relaxed">
                ثبت شکایت باعث توقف روند تسویه و بررسی توسط تیم داوری کاریکسو می‌شود.
                لطفا فقط در صورتی که واقعا مشکل جدی وجود دارد، این فرم را تکمیل کنید.
              </p>
            </div>
          </div>
        </div>

        {/* Form */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium text-[#a1a1aa] mb-3">
              دلیل شکایت <span className="text-[#ef4444]">*</span>
            </label>
            <div className="space-y-2">
              {DISPUTE_REASONS.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setReason(r.id)}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl border transition-all text-right ${
                    reason === r.id
                      ? "border-[#3b82f6] bg-[#3b82f6]/10 text-[#3b82f6]"
                      : "border-[#27272a] hover:border-[#3f3f46]"
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      reason === r.id ? "border-[#3b82f6]" : "border-[#3f3f46]"
                    }`}
                  >
                    {reason === r.id && <div className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />}
                  </div>
                  <span className="text-sm">{r.label}</span>
                </button>
              ))}
            </div>
          </div>

          <Textarea
            label="توضیحات کامل"
            placeholder="لطفا مشکل به‌وجود آمده را با جزئیات کامل شرح دهید..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={6}
            required
            hint={`حداقل ۳۰ کاراکتر - ${description.length.toLocaleString("fa-IR")} کاراکتر`}
          />

          <FileUploader
            label="مدارک و شواهد (اختیاری)"
            accept="image/*,video/*,.pdf"
            maxSizeMB={10}
            multiple
            onUpload={() => {}}
            hint="عکس، فیلم یا فایل PDF"
          />

          <div className="flex gap-2 pt-2">
            <Button variant="danger" className="flex-1" size="lg" onClick={handleSubmit} loading={submitting}>
              <Send size={16} />
              ثبت شکایت
            </Button>
            <Link href={`/client/requests/${id}`}>
              <Button variant="secondary" size="lg">انصراف</Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
