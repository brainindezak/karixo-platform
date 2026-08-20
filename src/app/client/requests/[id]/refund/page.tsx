"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, RotateCcw, Info, ShieldCheck, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatToman } from "@/core/utils/jalali";
import { authHeaders } from "@/components/auth/session";
import { playClickTick, playEscrowTick } from "@/core/sound/soundEngine";

const REFUND_REASONS = [
  { id: "service_not_delivered", label: "خدمات اصلاً ارائه نشد و متخصص حاضر نشد" },
  { id: "quality_unacceptable", label: "کیفیت کار کاملاً نامطلوب و مغایر با توافق اولیه بود" },
  { id: "specialist_cancelled", label: "متخصص اعلام انصراف یا لغو همکاری کرد" },
  { id: "overcharged", label: "مغایرت در هزینه یا پرداخت اشتباهی" },
  { id: "other", label: "سایر دلایل نیازمند استرداد وجه طبق سیاست قرارداد" },
];

export default function RefundRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [escrowAmount, setEscrowAmount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/payments/escrow/${id}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success && d.data) setEscrowAmount(Number(d.data.amount));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [id]);

  const handleSubmit = async () => {
    if (!reason) {
      showToast("error", "لطفا دلیل بازگشت وجه را انتخاب کنید");
      return;
    }
    if (!description.trim() || description.length < 15) {
      showToast("error", "توضیحات باید حداقل ۱۵ کاراکتر باشد");
      return;
    }
    setSubmitting(true);
    playClickTick();
    try {
      const res = await fetch("/api/payments/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ requestId: id, reason, description }),
      });
      const data = await res.json();
      if (res.ok) {
        playEscrowTick();
        showToast("success", "درخواست استرداد وجه با موفقیت ثبت شد و در اولویت بررسی واحد مالی قرار گرفت");
        setTimeout(() => router.push(`/client/requests/${id}`), 1000);
      } else {
        showToast("error", data.message || "خطا در ثبت درخواست بازگشت وجه");
        setSubmitting(false);
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#050507]/80 backdrop-blur-xl">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href={`/client/requests/${id}`} className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به سفارش</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-emerald-400">
            <ShieldCheck size={16} />
            <span>درخواست بازپرداخت</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        <div className="bg-gradient-to-r from-blue-950/40 via-zinc-900/60 to-blue-950/40 border border-blue-500/20 rounded-3xl p-5 flex items-start gap-3.5">
          <Info size={20} className="text-blue-400 shrink-0 mt-0.5" />
          <div className="text-xs text-zinc-300 leading-relaxed">
            مبلغ ثبت‌شده این قرارداد:{" "}
            <strong className="text-emerald-400 font-bold">
              {escrowAmount != null ? formatToman(escrowAmount) : "در حال استعلام..."}
            </strong>{" "}
            به‌عنوان پرداخت این قرارداد ثبت شده است. پس از تایید واحد مالی، بازپرداخت طبق سیاست قرارداد از طریق درگاه انجام می‌شود. کاریکسو کیف پول بانکی شما نیست.
          </div>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 sm:p-8 space-y-5">
          <div>
            <label className="block text-xs font-bold text-zinc-200 mb-3" htmlFor="client-requests-id-refund-page-f1">دلیل استرداد وجه <span className="text-red-400">*</span></label>
            <div className="space-y-2">
              {REFUND_REASONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    playClickTick();
                    setReason(r.label);
                  }}
                  className={`w-full flex items-center gap-3 p-3 rounded-2xl border text-right text-xs transition-all cursor-pointer ${
                    reason === r.label
                      ? "border-blue-500/60 bg-blue-500/10 text-white"
                      : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-white"
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      reason === r.label ? "border-blue-500 bg-blue-500" : "border-zinc-700"
                    }`}
                  >
                    {reason === r.label && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                  <span>{r.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-200" htmlFor="refund-description">
              توضیحات تکمیلی برای تیم مالی <span className="text-red-400">*</span>
            </label>
            <textarea id="refund-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              placeholder="شرح کامل علت درخواست بازگشت وجه (حداقل ۱۵ کاراکتر)..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-2xl px-4 py-3 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:border-blue-500 transition-all resize-none"
            aria-label="شرح کامل علت درخواست بازگشت وجه (حداقل ۱۵ کاراکتر)" />
          </div>

          <div className="flex gap-2 pt-2">
            <Button className="flex-1 cta-shine bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-2xl py-3.5 text-xs shadow-lg shadow-emerald-600/25" size="lg" loading={submitting} onClick={handleSubmit}>
              <RotateCcw size={15} className="ml-1.5" />
              ثبت نهایی درخواست استرداد وجه
            </Button>
            <Link href={`/client/requests/${id}`}>
              <Button variant="outline" size="lg" className="rounded-2xl border-zinc-800 text-zinc-300 text-xs">انصراف</Button>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
