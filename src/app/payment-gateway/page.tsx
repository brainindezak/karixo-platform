"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck, CreditCard, Lock, AlertCircle, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { authHeaders } from "@/components/auth/session";
import { Input } from "@/components/ui/Input";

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
    if (!luhnValid(card.number)) next.number = "شماره کارت معتبر نیست";
    if (!/^\d{3,4}$/.test(card.cvv2)) next.cvv2 = "CVV2 باید ۳ یا ۴ رقم باشد";
    if (!card.expMonth) next.expMonth = "ماه انقضا الزامی است";
    if (!card.expYear) next.expYear = "سال انقضا الزامی است";
    if (!/^\d{5,8}$/.test(card.dynamicPass)) next.dynamicPass = "رمز پویا معتبر نیست";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handlePay = async () => {
    if (!validate()) return;
    setProcessing(true);

    // Simulate gateway network delay.
    await new Promise((r) => setTimeout(r, 1800));

    try {
      const res = await fetch("/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ transactionId: txn, gatewayRef: `GW_${Date.now()}` }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        // Advance the request workflow so escrow state matches the UI:
        // waiting_payment → payment_confirmed. Uses the existing transition
        // engine; the request id rides along in the gateway URL query.
        const requestId = params.get("request") || "";
        if (requestId) {
          try {
            await fetch("/api/workflows/request-transition", {
              method: "POST",
              headers: { "Content-Type": "application/json", ...authHeaders() },
              body: JSON.stringify({
                requestId,
                currentStatus: "waiting_payment",
                action: "confirm_payment",
              }),
            });
          } catch {
            /* state sync failure is non-fatal; payment itself is verified */
          }
        }
        setResult("success");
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
      <div className="min-h-screen bg-gradient-to-b from-[#0f2027] to-bg flex items-center justify-center p-4">
        <div className="bg-surface border border-success/30 rounded-3xl p-10 text-center max-w-md w-full">
          <CheckCircle size={56} className="mx-auto text-success mb-4" />
          <h1 className="text-2xl font-bold mb-2">پرداخت موفق</h1>
          <p className="text-sm text-text-secondary">
            مبلغ {amount.toLocaleString("fa-IR")} تومان با موفقیت پرداخت شد.
            در حال بازگشت به کاریکسو...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#0f2027] to-bg flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Bank header */}
        <div className="bg-[#1d4ed8] rounded-t-3xl p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <CreditCard size={20} className="text-white" />
            </div>
            <div>
              <div className="font-bold text-white text-sm">درگاه پرداخت امن</div>
              <div className="text-[10px] text-white/70">شبیه‌سازی بانک عامل</div>
            </div>
          </div>
          <Lock size={18} className="text-white/80" />
        </div>

        <div className="bg-surface border border-t-0 border-border rounded-b-3xl p-6 space-y-4">
          {/* Amount summary */}
          <div className="bg-bg border border-border rounded-2xl p-4 text-center">
            <div className="text-xs text-text-muted mb-1">مبلغ قابل پرداخت</div>
            <div className="text-2xl font-bold text-accent">
              {amount.toLocaleString("fa-IR")} <span className="text-sm font-normal">تومان</span>
            </div>
            <div className="text-[10px] text-text-faint mt-1 font-mono">شناسه: {txn}</div>
          </div>

          {result === "failed" && (
            <div className="flex items-start gap-2 p-3 bg-danger/10 border border-danger/30 rounded-xl">
              <AlertCircle size={16} className="text-danger shrink-0 mt-0.5" />
              <p className="text-xs text-danger">پرداخت ناموفق بود. لطفا دوباره تلاش کنید.</p>
            </div>
          )}

          <Input
            label="شماره کارت"
            dir="ltr"
            placeholder="6037 9911 2233 4455"
            value={card.number}
            onChange={(e) => setCard({ ...card, number: formatCardNumber(e.target.value) })}
            error={errors.number}
            icon={<CreditCard size={16} />}
          />

          <div className="grid grid-cols-3 gap-3">
            <Input
              label="ماه"
              dir="ltr"
              placeholder="09"
              value={card.expMonth}
              onChange={(e) => setCard({ ...card, expMonth: e.target.value.replace(/\D/g, "").slice(0, 2) })}
              error={errors.expMonth}
            />
            <Input
              label="سال"
              dir="ltr"
              placeholder="05"
              value={card.expYear}
              onChange={(e) => setCard({ ...card, expYear: e.target.value.replace(/\D/g, "").slice(0, 2) })}
              error={errors.expYear}
            />
            <Input
              label="CVV2"
              dir="ltr"
              type="password"
              placeholder="***"
              value={card.cvv2}
              onChange={(e) => setCard({ ...card, cvv2: e.target.value.replace(/\D/g, "") })}
              error={errors.cvv2}
            />
          </div>

          <Input
            label="رمز پویا (دوم)"
            dir="ltr"
            type="password"
            placeholder="رمز یکبار مصرف"
            value={card.dynamicPass}
            onChange={(e) => setCard({ ...card, dynamicPass: e.target.value.replace(/\D/g, "") })}
            error={errors.dynamicPass}
          />

          <Button className="w-full" size="lg" onClick={handlePay} loading={processing}>
            پرداخت {amount.toLocaleString("fa-IR")} تومان
          </Button>
          <Button variant="ghost" className="w-full" onClick={handleCancel} disabled={processing}>
            انصراف و بازگشت
          </Button>

          <div className="flex items-center justify-center gap-2 pt-2">
            <ShieldCheck size={14} className="text-success" />
            <span className="text-[10px] text-text-muted">اتصال امن با رمزنگاری SSL/TLS</span>
          </div>
        </div>

        <p className="text-center text-[10px] text-text-faint mt-4">
          این یک درگاه شبیه‌سازی‌شده برای محیط توسعه است. از کارت واقعی استفاده نکنید.
        </p>
      </div>
    </div>
  );
}

export default function PaymentGatewayPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <GatewayForm />
    </Suspense>
  );
}
