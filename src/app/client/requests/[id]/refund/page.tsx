"use client";

import { useState, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, RotateCcw, Send, Info } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { showToast } from "@/components/ui/Toast";
import { formatToman } from "@/core/utils/jalali";

const REFUND_REASONS = [
  { id: "service_not_delivered", label: "خدمات اصلا ارائه نشد" },
  { id: "quality_unacceptable", label: "کیفیت کار غیرقابل قبول بود" },
  { id: "specialist_no_show", label: "متخصص حاضر نشد" },
  { id: "overcharged", label: "مبلغ بیشتری دریافت شد" },
  { id: "other", label: "سایر دلایل" },
];

export default function RefundRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const amount = 450000;

  const handleSubmit = async () => {
    if (!reason) {
      showToast("error", "لطفا دلیل بازگشت وجه را انتخاب کنید");
      return;
    }
    if (!description.trim() || description.length < 20) {
      showToast("error", "توضیحات باید حداقل ۲۰ کاراکتر باشد");
      return;
    }
    setSubmitting(true);
    const res = await fetch("/api/payments/refund", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: id, reason, description }),
    }).catch(() => null);

    // Persist the refund request locally so the dashboard can show it.
    try {
      const key = "karixo_refunds";
      const existing = JSON.parse(window.localStorage.getItem(key) || "[]");
      existing.unshift({
        refundId: `REF_${Date.now()}`,
        requestId: id,
        reason,
        status: "under_review",
        createdAt: new Date().toISOString(),
      });
      window.localStorage.setItem(key, JSON.stringify(existing));
    } catch {
      /* non-fatal */
    }
    setTimeout(() => {
      showToast("success", "درخواست بازگشت وجه ثبت شد. مبلغ پس از بررسی به حساب شما برمی‌گردد.");
      setSubmitting(false);
      setTimeout(() => router.push(`/client/requests/${id}`), 800);
    }, 700);
  };

  return (
    <div className="min-h-screen bg-bg">
      <header className="sticky top-0 z-30 border-b border-surface bg-bg/80 backdrop-blur-xl">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href={`/client/requests/${id}`} className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">درخواست بازگشت وجه</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="bg-accent/10 border border-accent/20 rounded-2xl p-4 flex items-start gap-3">
          <Info size={18} className="text-accent shrink-0 mt-0.5" />
          <div className="text-xs text-text-secondary leading-relaxed">
            مبلغ <strong className="text-text">{formatToman(amount)}</strong> در صندوق امانت کاریکسو نگهداری می‌شود.
            در صورت تایید درخواست، کل مبلغ به روش پرداخت اولیه شما بازگردانده می‌شود.
          </div>
        </div>

        <div className="bg-surface border border-border rounded-3xl p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-3">
              دلیل بازگشت وجه <span className="text-danger">*</span>
            </label>
            <div className="space-y-2">
              {REFUND_REASONS.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setReason(r.id)}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl border transition-all text-right ${
                    reason === r.id
                      ? "border-accent bg-accent/10 text-accent"
                      : "border-border hover:border-border-light"
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      reason === r.id ? "border-accent" : "border-border-light"
                    }`}
                  >
                    {reason === r.id && <div className="w-2.5 h-2.5 rounded-full bg-accent" />}
                  </div>
                  <span className="text-sm">{r.label}</span>
                </button>
              ))}
            </div>
          </div>

          <Textarea
            label="شرح درخواست"
            placeholder="لطفا دلیل درخواست بازگشت وجه را با جزئیات بنویسید..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            required
            hint={`حداقل ۲۰ کاراکتر - ${description.length.toLocaleString("fa-IR")} کاراکتر`}
          />

          <div className="flex gap-2 pt-2">
            <Button className="flex-1" size="lg" onClick={handleSubmit} loading={submitting}>
              <Send size={16} />
              ثبت درخواست بازگشت
            </Button>
            <Link href={`/client/requests/${id}`}>
              <Button variant="secondary" size="lg">انصراف</Button>
            </Link>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 text-text-muted text-xs">
          <RotateCcw size={14} />
          میانگین زمان بررسی: ۲۴ تا ۴۸ ساعت کاری
        </div>
      </main>
    </div>
  );
}
