"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  ShieldCheck,
  CreditCard,
  Lock,
  CheckCircle,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { paymentService } from "@/core/services/paymentService";

function PaymentFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestId = searchParams.get("request") || "";
  const offerId = searchParams.get("offer") || "";

  const [step, setStep] = useState<"review" | "gateway" | "success">("review");
  const [processing, setProcessing] = useState(false);
  const [transactionId, setTransactionId] = useState<string>("");
  // The payable amount is SERVER-derived from the accepted offer — the
  // query-param amount is only used as an initial display value; the real
  // amount comes back from /api/payments/create.
  const [amount, setAmount] = useState(Number(searchParams.get("amount") || 0));

  const commission = Math.round(amount * 0.1);
  const specialistShare = amount - commission;

  const handlePay = async () => {
    setProcessing(true);
    try {
      const result = await paymentService.createPrePayment(requestId);
      if (result.success && result.transaction && result.gatewayUrl) {
        setTransactionId(result.transaction.id);
        // Adopt the server-authoritative amount.
        if (result.transaction.amount) setAmount(Number(result.transaction.amount));
        setStep("gateway");
        showToast("info", "در حال انتقال به درگاه پرداخت...");
        // Real redirect to the (simulated) payment gateway.
        const gatewayUrl = new URL(result.gatewayUrl, window.location.origin);
        // The gateway needs the request id to sync the workflow on success.
        if (requestId) gatewayUrl.searchParams.set("request", requestId);
        setTimeout(() => {
          router.push(`${gatewayUrl.pathname}${gatewayUrl.search}` as never);
        }, 900);
      } else {
        showToast("error", result.message || "خطا در ایجاد پرداخت");
      }
    } catch {
      showToast("error", "خطا در ارتباط با درگاه پرداخت");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href={`/client/requests/${requestId}`} className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">پرداخت امن</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
        {step === "review" && (
          <>
            {/* Steps */}
            <div className="flex items-center justify-center gap-2 mb-8">
              {["بررسی", "پرداخت", "تایید"].map((s, i) => (
                <div key={s} className="flex items-center gap-2">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${i === 0 ? "bg-accent text-white" : "bg-surface-hover text-text-muted"}`}>
                    {(i + 1).toLocaleString("fa-IR")}
                  </div>
                  <span className={`text-sm ${i === 0 ? "text-text" : "text-text-muted"}`}>{s}</span>
                  {i < 2 && <span className="w-8 h-0.5 bg-surface-hover mx-1" />}
                </div>
              ))}
            </div>

            <div className="bg-surface border border-border rounded-3xl p-6 mb-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-2xl bg-success/10 flex items-center justify-center text-success">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h2 className="font-bold">پرداخت امن صندوق امانت</h2>
                  <p className="text-xs text-text-secondary mt-0.5">
                    مبلغ پرداختی در صندوق امانت کاریکسو نگهداری می‌شود
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-border">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-text-secondary">مبلغ کل خدمات</span>
                  <span className="font-bold">{amount.toLocaleString("fa-IR")} تومان</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-text-secondary">کمیسیون کاریکسو (۱۰٪)</span>
                  <span className="text-sm text-text-muted">{commission.toLocaleString("fa-IR")} تومان</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-text-secondary">سهم متخصص</span>
                  <span className="text-sm text-text-muted">{specialistShare.toLocaleString("fa-IR")} تومان</span>
                </div>
                <div className="flex justify-between items-center pt-3 border-t border-border">
                  <span className="font-bold">مبلغ قابل پرداخت</span>
                  <span className="text-xl font-bold text-accent">{amount.toLocaleString("fa-IR")} تومان</span>
                </div>
              </div>
            </div>

            <div className="bg-accent/10 border border-accent/20 rounded-3xl p-5 mb-6">
              <div className="flex items-start gap-3">
                <Lock size={20} className="text-accent shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-bold text-sm mb-2">تضمین بازگشت وجه</h3>
                  <ul className="space-y-1.5 text-xs text-text-secondary">
                    <li>✓ مبلغ در صندوق امانت کاریکسو نگهداری می‌شود</li>
                    <li>✓ تا زمان تایید تکمیل خدمات، مبلغ به متخصص پرداخت نمی‌شود</li>
                    <li>✓ در صورت نارضایتی، امکان بازگشت وجه وجود دارد</li>
                    <li>✓ اطلاعات تماس پس از پرداخت آزاد می‌شود</li>
                  </ul>
                </div>
              </div>
            </div>

            <Button size="lg" className="w-full" onClick={handlePay} loading={processing}>
              <CreditCard size={18} />
              پرداخت {amount.toLocaleString("fa-IR")} تومان
            </Button>
          </>
        )}

        {step === "gateway" && (
          <div className="bg-surface border border-border rounded-3xl p-10 text-center">
            <div className="w-20 h-20 mx-auto rounded-full bg-accent/10 flex items-center justify-center text-accent mb-6 animate-pulse-soft">
              <CreditCard size={36} />
            </div>
            <h2 className="text-xl font-bold mb-2">در حال اتصال به درگاه پرداخت</h2>
            <p className="text-sm text-text-secondary mb-6">
              لطفا صبر کنید... در حال پردازش تراکنش امن
            </p>
            <div className="flex items-center justify-center gap-2">
              <span className="w-2 h-2 bg-accent rounded-full animate-pulse" />
              <span className="w-2 h-2 bg-accent rounded-full animate-pulse" style={{ animationDelay: "0.2s" }} />
              <span className="w-2 h-2 bg-accent rounded-full animate-pulse" style={{ animationDelay: "0.4s" }} />
            </div>
            <p className="text-xs text-text-muted mt-8 font-mono">شناسه تراکنش: {transactionId}</p>
          </div>
        )}

        {step === "success" && (
          <div className="bg-surface border border-border rounded-3xl p-10 text-center">
            <div className="w-20 h-20 mx-auto rounded-full bg-success/10 flex items-center justify-center text-success mb-6">
              <CheckCircle size={40} />
            </div>
            <h2 className="text-2xl font-bold mb-2">پرداخت موفق</h2>
            <p className="text-sm text-text-secondary mb-6">
              مبلغ {amount.toLocaleString("fa-IR")} تومان با موفقیت در صندوق امانت کاریکسو ذخیره شد
            </p>

            <div className="bg-success/10 border border-success/20 rounded-2xl p-4 mb-6">
              <p className="text-sm text-success flex items-center justify-center gap-2">
                <ShieldCheck size={16} />
                اطلاعات تماس متخصص اکنون قابل مشاهده است
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Link href={`/client/requests/${requestId}`}>
                <Button variant="secondary" className="w-full">
                  مشاهده درخواست
                </Button>
              </Link>
              <Link href="/client/dashboard">
                <Button className="w-full">داشبورد</Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PaymentPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <PaymentFlow />
    </Suspense>
  );
}
