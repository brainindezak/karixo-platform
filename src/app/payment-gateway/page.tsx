"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck, CreditCard, Lock, AlertCircle, CheckCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { authHeaders } from "@/components/auth/session";
import { Input } from "@/components/ui/Input";
import { formatToman } from "@/core/utils/jalali";
import { playClickTick, playEscrowTick } from "@/core/sound/soundEngine";

function luhnValid(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\s/g, "");
  if (!/^\d{16}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 16; i++) {
    let d = parseInt(digits[15 - i], 10);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

function formatCardNumber(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

function GatewayForm() {
  const router = useRouter();
  const params = useSearchParams();
  const txn = params.get("txn") || "";
  const amount = Number(params.get("amount") || 0);

  const [card, setCard] = useState({
    number: "",
    cvv2: "",
    expMonth: "",
    expYear: "",
    dynamicPass: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<"idle" | "success" | "failed">("idle");

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!luhnValid(card.number)) next.number = "شماره کارت معتبر نیست (۱۶ رقم)";
    if (!/^\d{3,4}$/.test(card.cvv2)) next.cvv2 = "CVV2 باید ۳ یا ۴ رقم باشد";
    if (!card.expMonth) next.expMonth = "ماه انقضا الزامی است";
    if (!card.expYear) next.expYear = "سال انقضا الزامی است";
    if (!/^\d{5,8}$/.test(card.dynamicPass)) next.dynamicPass = "رمز پویا معتبر نیست";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  // ─── Payment resolution (webhook pattern) ─────────────────────────────────
  // The gateway URL carries `txn` = the provider gatewayRef (see the
  // gatewayUrl builders in src/app/api/_lib/payments.ts). The confirm
  // endpoint (/api/payments/verify → confirmPaymentForRequest) resolves
  // payments by their INTERNAL id only — so, exactly like the provider
  // webhook (resolve ref first, then confirm by id), resolve the real
  // payment id from the ownership-filtered GET /api/payments before calling
  // verify. gateway_ref has a unique index (unambiguous match), and the GET
  // endpoint is scoped to the caller's own payments for non-staff, so no
  // cross-user resolution is possible.
  interface GatewayPaymentRow {
    id: string;
    gatewayRef: string | null;
  }

  const resolvePayment = async (): Promise<GatewayPaymentRow | null> => {
    const requestId = params.get("request") || "";
    const query = requestId ? `?requestId=${encodeURIComponent(requestId)}` : "";
    const res = await fetch(`/api/payments${query}`, {
      headers: { ...authHeaders() },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { success: boolean; data?: GatewayPaymentRow[] };
    if (!body.success || !Array.isArray(body.data)) return null;
    return (
      body.data.find((p) => p.gatewayRef === txn) ??
      body.data.find((p) => p.id === txn) ??
      null
    );
  };

  const handlePay = async () => {
    if (!validate()) return;
    setProcessing(true);
    playClickTick();

    // Simulate network delay
    await new Promise((r) => setTimeout(r, 1200));

    try {
      const payment = await resolvePayment();
      if (!payment) {
        setResult("failed");
        return;
      }
      const res = await fetch("/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ transactionId: payment.id, gatewayRef: payment.gatewayRef ?? txn }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        const requestId = params.get("request") || "";
        setResult("success");
        playEscrowTick();
        setTimeout(() => router.push(`/client/requests/${requestId || ""}?payment=success`), 1500);
      } else {
        setResult("failed");
      }
    } catch {
      setResult("failed");
    } finally {
      setProcessing(false);
    }
  };

  const handleCancel = () => {
    router.push("/client/dashboard?payment=cancelled");
  };

  if (result === "success") {
    return (
      <div className="min-h-screen bg-[#050507] text-white flex items-center justify-center p-4 font-sans">
        <div className="bg-zinc-900/80 border border-emerald-500/30 rounded-3xl p-10 text-center max-w-md w-full shadow-2xl">
          <CheckCircle size={56} className="mx-auto text-emerald-400 mb-4" />
          <h1 className="text-2xl font-black text-white mb-2">پرداخت با موفقیت انجام شد</h1>
          <p className="text-xs sm:text-sm text-zinc-300">
            مبلغ {formatToman(amount)} با موفقیت به‌عنوان پرداخت این معامله ثبت شد. در حال هدایت به پنل کارفرما...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050507] text-white flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md">
        {/* Bank header */}
        <div className="bg-blue-600 rounded-t-3xl p-5 flex items-center justify-between shadow-xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
              <CreditCard size={20} className="text-white" />
            </div>
            <div>
              <div className="font-black text-white text-sm">درگاه پرداخت امن شاپرک</div>
              <div className="text-[11px] text-white/80">شبکه الکترونیکی پرداخت کارت شاپرک</div>
            </div>
          </div>
          <Lock size={18} className="text-white/90" />
        </div>

        <div className="bg-zinc-900/90 border border-t-0 border-zinc-800 rounded-b-3xl p-6 sm:p-8 space-y-4 shadow-2xl">
          {/* Amount summary */}
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 text-center">
            <div className="text-xs text-zinc-400 mb-1">مبلغ قابل پرداخت این معامله</div>
            <div className="text-2xl font-black text-emerald-400">
              {formatToman(amount)}
            </div>
            <div className="text-[10px] text-text-muted mt-1" dir="ltr">شناسه تراکنش: {txn}</div>
          </div>

          {result === "failed" && (
            <div className="flex items-start gap-2 p-3 bg-red-500/10 border border-red-500/30 rounded-xl">
              <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
              <p className="text-xs text-red-300">پرداخت ناموفق بود. لطفاً اطلاعات کارت را بررسی و مجدداً تلاش کنید.</p>
            </div>
          )}

          <Input
            label="شماره کارت ۱۶ رقمی"
            dir="ltr"
            placeholder="6037 9911 2233 4455"
            value={card.number}
            onChange={(e) => setCard({ ...card, number: formatCardNumber(e.target.value) })}
            error={errors.number}
            icon={<CreditCard size={16} />}
            className="bg-zinc-950"
          />

          <div className="grid grid-cols-3 gap-3">
            <Input
              label="ماه"
              dir="ltr"
              placeholder="09"
              value={card.expMonth}
              onChange={(e) => setCard({ ...card, expMonth: e.target.value.replace(/\D/g, "").slice(0, 2) })}
              error={errors.expMonth}
              className="bg-zinc-950"
            />
            <Input
              label="سال"
              dir="ltr"
              placeholder="05"
              value={card.expYear}
              onChange={(e) => setCard({ ...card, expYear: e.target.value.replace(/\D/g, "").slice(0, 2) })}
              error={errors.expYear}
              className="bg-zinc-950"
            />
            <Input
              label="CVV2"
              dir="ltr"
              type="password"
              placeholder="***"
              value={card.cvv2}
              onChange={(e) => setCard({ ...card, cvv2: e.target.value.replace(/\D/g, "") })}
              error={errors.cvv2}
              className="bg-zinc-950"
            />
          </div>

          <Input
            label="رمز پویا (دوم)"
            dir="ltr"
            type="password"
            placeholder="رمز یکبار مصرف دریافت شده"
            value={card.dynamicPass}
            onChange={(e) => setCard({ ...card, dynamicPass: e.target.value.replace(/\D/g, "") })}
            error={errors.dynamicPass}
            className="bg-zinc-950"
          />

          <Button className="w-full cta-shine bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-2xl py-3.5 text-xs shadow-lg shadow-emerald-600/25" size="lg" onClick={handlePay} loading={processing}>
            تایید و پرداخت امن {formatToman(amount)}
          </Button>
          <Button variant="ghost" className="w-full text-xs text-zinc-400 hover:text-white" onClick={handleCancel} disabled={processing}>
            انصراف و بازگشت به سفارش
          </Button>

          <div className="flex items-center justify-center gap-2 pt-2 text-[10px] text-text-muted">
            <ShieldCheck size={14} className="text-emerald-400" />
            <span>اتصال امن رمزنگاری‌شده شاپرک — کاریکسو مالک وجوه شما نیست</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PaymentGatewayPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#050507]" />}>
      <GatewayForm />
    </Suspense>
  );
}
