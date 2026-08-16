"use client";

import { useState, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, AlertCircle, Send, ShieldAlert, FileText, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { FileUploader } from "@/components/ui/FileUploader";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { playClickTick } from "@/core/sound/soundEngine";

const DISPUTE_REASONS = [
  { id: "service_incomplete", label: "خدمات ناقص یا ناتمام رها شده است" },
  { id: "quality_issue", label: "کیفیت کار بسیار پایین‌تر از توافق است" },
  { id: "specialist_absent", label: "متخصص در محل حاضر نشد یا پاسخگو نیست" },
  { id: "payment_problem", label: "مغایرت در مبالغ یا درخواست وجه اضافه خارج از پلتفرم" },
  { id: "damage", label: "بروز آسیب یا خسارت به اموال و تجهیزات" },
  { id: "other", label: "سایر موارد نیازمند داوری رسمی" },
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
    if (!description.trim() || description.length < 20) {
      showToast("error", "توضیحات شکایت باید حداقل ۲۰ کاراکتر باشد");
      return;
    }
    setSubmitting(true);
    playClickTick();
    try {
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          subject: `ثبت اختلاف و شکایت رسمی در سفارش: ${id}`,
          description: `دلیل: ${reason}\n\nشرح مشکل:\n${description.trim()}`,
          category: "dispute",
          relatedRequestId: id,
          priority: "urgent",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "شکایت شما ثبت و پرونده به شورای داوری کاریکسو ارجاع شد");
        setTimeout(() => router.push(`/client/requests/${id}`), 1000);
      } else {
        showToast("error", data.message || "خطا در ثبت اختلاف");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href={`/client/requests/${id}`} className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به سفارش</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-red-400">
            <ShieldAlert size={16} />
            <span>مرکز داوری و حل اختلاف کاریکسو</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        {/* Warning card */}
        <div className="bg-red-500/10 border border-red-500/20 rounded-3xl p-5">
          <div className="flex items-start gap-3.5">
            <ShieldAlert size={22} className="text-red-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-sm text-red-300 mb-1">هشدار داوری و توقف موقت تسویه:</h3>
              <p className="text-xs text-zinc-300 leading-relaxed">
                با ثبت این فرم، انتقال هرگونه وجه از صندوق امانت مسدود شده و کارشناسان حقوقی و فنی کاریکسو ظرف کمتر از ۲۴ ساعت مستندات طرفین را برای رای نهایی و عودت وجه بررسی خواهند کرد.
              </p>
            </div>
          </div>
        </div>

        {/* Form */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 sm:p-8 space-y-6">
          <div>
            <label className="block text-xs font-bold text-zinc-200 mb-3" htmlFor="client-requests-id-dispute-page-f1">
              علت اصلی درخواست داوری و اختلاف <span className="text-red-400">*</span>
            </label>
            <div className="space-y-2">
              {DISPUTE_REASONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    playClickTick();
                    setReason(r.id);
                  }}
                  className={`w-full flex items-center gap-3 p-3 rounded-2xl border transition-all text-right cursor-pointer ${
                    reason === r.id
                      ? "border-red-500/60 bg-red-500/10 text-white shadow-md shadow-red-500/10"
                      : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:text-white hover:border-zinc-700"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      reason === r.id ? "border-red-500 bg-red-500" : "border-zinc-700"
                    }`}
                  >
                    {reason === r.id && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <span className="text-xs font-medium">{r.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-200" htmlFor="dispute-description">
              توضیحات کامل و شرح ماجرا <span className="text-red-400">*</span>
            </label>
            <textarea id="dispute-description"
              placeholder="شرح کامل رویداد، اقدامات انجام شده یا نشده توسط متخصص، و خواسته نهایی خود را بنویسید..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
              required
              className="w-full bg-zinc-950 border border-zinc-800 rounded-2xl px-4 py-3 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:border-red-500 transition-all resize-none"
            aria-label="شرح کامل رویداد، اقدامات انجام شده یا نشده توسط متخصص، و خواسته نهایی خود را بنویسید" />
          </div>

          <div className="flex gap-2 pt-2">
            <Button variant="danger" className="flex-1 rounded-2xl py-3.5 text-xs font-bold shadow-lg shadow-red-600/20" size="lg" onClick={handleSubmit} loading={submitting}>
              <Send size={15} className="ml-1.5" />
              ثبت و ارجاع به شورای داوری کاریکسو
            </Button>
            <Link href={`/client/requests/${id}`}>
              <Button variant="outline" size="lg" className="rounded-2xl border-zinc-800 text-zinc-300 text-xs">انصراف</Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
