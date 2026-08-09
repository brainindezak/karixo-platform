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
  const amount = Number(searchParams.get("amount") || 0);

  const [step, setStep] = useState<"review" | "gateway" | "success">("review");
  const [processing, setProcessing] = useState(false);
  const [transactionId, setTransactionId] = useState<string>("");

  const commission = Math.round(amount * 0.1);
  const specialistShare = amount - commission;

  const handlePay = async () => {
    setProcessing(true);
    try {
      const result = await paymentService.createPrePayment(requestId, amount);
      if (result.success && result.transaction && result.gatewayUrl) {
        setTransactionId(result.transaction.id);
        setStep("gateway");
        showToast("info", "در حال انتقال به درگاه پرداخت...");
        // Real redirect to the (simulated) payment gateway.
        setTimeout(() => {
          router.push(result.gatewayUrl as never);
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
    <div className="min-h-screen bg-[#09090b]">
      <ToastContainer />

      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href={`/client/requests/${requestId}`} className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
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
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${i === 0 ? "bg-[#3b82f6] text-white" : "bg-[#27272a] text-[#71717a]"}`}>
                    {(i + 1).toLocaleString("fa-IR")}
                  </div>
                  <span className={`text-sm ${i === 0 ? "text-[#fafafa]" : "text-[#71717a]"}`}>{s}</span>
                  {i < 2 && <span className="w-8 h-0.5 bg-[#27272a] mx-1" />}
                </div>
              ))}
            </div>

            <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 mb-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-2xl bg-[#22c55e]/10 flex items-center justify-center text-[#22c55e]">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h2 className="font-bold">پرداخت امن صندوق امانت</h2>
                  <p className="text-xs text-[#a1a1aa] mt-0.5">
                    مبلغ پرداختی در صندوق امانت کاریکسو نگهداری می‌شود
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-[#27272a]">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-[#a1a1aa]">مبلغ کل خدمات</span>
                  <span className="font-bold">{amount.toLocaleString("fa-IR")} تومان</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-[#a1a1aa]">کمیسیون کاریکسو (۱۰٪)</span>
                  <span className="text-sm text-[#71717a]">{commission.toLocaleString("fa-IR")} تومان</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-[#a1a1aa]">سهم متخصص</span>
                  <span className="text-sm text-[#71717a]">{specialistShare.toLocaleString("fa-IR")} تومان</span>
                </div>
                <div className="flex justify-between items-center pt-3 border-t border-[#27272a]">
                  <span className="font-bold">مبلغ قابل پرداخت</span>
                  <span className="text-xl font-bold text-[#3b82f6]">{amount.toLocaleString("fa-IR")} تومان</span>
                </div>
              </div>
            </div>

            <div className="bg-[#3b82f6]/10 border border-[#3b82f6]/20 rounded-3xl p-5 mb-6">
              <div className="flex items-start gap-3">
                <Lock size={20} className="text-[#3b82f6] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-bold text-sm mb-2">تضمین بازگشت وجه</h3>
                  <ul className="space-y-1.5 text-xs text-[#a1a1aa]">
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
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-10 text-center">
            <div className="w-20 h-20 mx-auto rounded-full bg-[#3b82f6]/10 flex items-center justify-center text-[#3b82f6] mb-6 animate-pulse-soft">
              <CreditCard size={36} />
            </div>
            <h2 className="text-xl font-bold mb-2">در حال اتصال به درگاه پرداخت</h2>
            <p className="text-sm text-[#a1a1aa] mb-6">
              لطفا صبر کنید... در حال پردازش تراکنش امن
            </p>
            <div className="flex items-center justify-center gap-2">
              <span className="w-2 h-2 bg-[#3b82f6] rounded-full animate-pulse" />
              <span className="w-2 h-2 bg-[#3b82f6] rounded-full animate-pulse" style={{ animationDelay: "0.2s" }} />
              <span className="w-2 h-2 bg-[#3b82f6] rounded-full animate-pulse" style={{ animationDelay: "0.4s" }} />
            </div>
            <p className="text-xs text-[#71717a] mt-8 font-mono">شناسه تراکنش: {transactionId}</p>
          </div>
        )}

        {step === "success" && (
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-10 text-center">
            <div className="w-20 h-20 mx-auto rounded-full bg-[#22c55e]/10 flex items-center justify-center text-[#22c55e] mb-6">
              <CheckCircle size={40} />
            </div>
            <h2 className="text-2xl font-bold mb-2">پرداخت موفق</h2>
            <p className="text-sm text-[#a1a1aa] mb-6">
              مبلغ {amount.toLocaleString("fa-IR")} تومان با موفقیت در صندوق امانت کاریکسو ذخیره شد
            </p>

            <div className="bg-[#22c55e]/10 border border-[#22c55e]/20 rounded-2xl p-4 mb-6">
              <p className="text-sm text-[#22c55e] flex items-center justify-center gap-2">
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
    <Suspense fallback={<div className="min-h-screen bg-[#09090b]" />}>
      <PaymentFlow />
    </Suspense>
  );
}
