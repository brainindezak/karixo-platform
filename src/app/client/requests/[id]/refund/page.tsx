"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, RotateCcw, Info } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatToman } from "@/core/utils/jalali";
import { authHeaders } from "@/components/auth/session";

// ─── KARIXO REFUND REQUEST FORM (M14 hardening) ────────────────────────────
// Posts through /api/payments/refund, which creates a REAL PostgreSQL record
// (amount derived server-side from the paid payment). No localStorage, no
// hardcoded figures, no fake success.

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
  const [escrowAmount, setEscrowAmount] = useState<number | null>(null);

  // The escrowed amount comes from PostgreSQL (escrow record of this
  // request) — never hardcoded.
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
    if (!description.trim() || description.length < 20) {
      showToast("error", "توضیحات باید حداقل ۲۰ کاراکتر باشد");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/payments/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ requestId: id, reason, description }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "درخواست بازگشت وجه ثبت شد و در انتظار بررسی است");
        setTimeout(() => router.push(`/client/requests/${id}`), 800);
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
    <div className="min-h-screen bg-bg">
      <ToastContainer />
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
            مبلغ{" "}
            <strong className="text-text">
              {escrowAmount != null ? formatToman(escrowAmount) : "…"}
            </strong>{" "}
            در صندوق امانت کاریکسو نگهداری می‌شود. در صورت تایید درخواست، کل مبلغ به روش پرداخت اولیه
            شما بازگردانده می‌شود.
          </div>
        </div>

        <div className="bg-surface border border-border rounded-3xl p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">دلیل بازگشت وجه</label>
            <div className="space-y-2">
              {REFUND_REASONS.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setReason(r.label)}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl border text-right text-sm transition-colors ${
                    reason === r.label
                      ? "border-accent bg-accent/10 text-text"
                      : "border-border bg-bg text-text-secondary hover:border-border-light"
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full border-2 shrink-0 ${
                      reason === r.label ? "border-accent bg-accent" : "border-text-faint"
                    }`}
                  />
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              توضیحات <span className="text-danger">*</span>
            </label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              placeholder="شرح کامل مشکل (حداقل ۲۰ کاراکتر)..."
            />
          </div>

          <Button className="w-full" size="lg" loading={submitting} onClick={handleSubmit}>
            <RotateCcw size={16} />
            ثبت درخواست بازگشت وجه
          </Button>
          <p className="text-xs text-text-muted text-center">
            درخواست شما ثبت و توسط تیم مالی بررسی می‌شود
          </p>
        </div>
      </main>
    </div>
  );
}
