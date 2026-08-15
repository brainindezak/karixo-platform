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
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { paymentService } from "@/core/services/paymentService";
import { playClickTick, playEscrowTick } from "@/core/sound/soundEngine";
import { formatToman } from "@/core/utils/jalali";

function PaymentFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestId = searchParams.get("request") || "";
  const offerId = searchParams.get("offer") || "";

  const [step, setStep] = useState<"review" | "gateway" | "success">("review");
  const [processing, setProcessing] = useState(false);
  const [transactionId, setTransactionId] = useState<string>("");
  const [amount, setAmount] = useState(Number(searchParams.get("amount") || 0));

  const commission = Math.round(amount * 0.1);
  const specialistShare = amount - commission;

  const handlePay = async () => {
    setProcessing(true);
    playClickTick();
    try {
      const result = await paymentService.createPrePayment(requestId);
      if (result.success && result.transaction && result.gatewayUrl) {
        setTransactionId(result.transaction.id);
        if (result.transaction.amount) setAmount(Number(result.transaction.amount));
        setStep("gateway");
        playEscrowTick();
        showToast("info", "در حال انتقال به درگاه پرداخت شاپرک...");
        const gatewayUrl = new URL(result.gatewayUrl, window.location.origin);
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
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href={`/client/requests/${requestId}`} className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به درخواست</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <ShieldCheck size={16} className="text-emerald-400" />
            <span>صندوق امانت امن کاریکسو (Escrow)</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full">
        {step === "review" && (
          <>
            {/* Steps indicator */}
            <div className="flex items-center justify-center gap-2 mb-8">
              {["بررسی فاکتور", "پرداخت درگاه", "آزادسازی تماس"].map((s, i) => (
                <div key={s} className="flex items-center gap-2">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${i === 0 ? "bg-blue-600 text-white" : "bg-zinc-800 text-zinc-400"}`}>
                    {(i + 1).toLocaleString("fa-IR")}
                  </div>
                  <span className={`text-xs font-medium ${i === 0 ? "text-white" : "text-zinc-400"}`}>{s}</span>
                  {i < 2 && <span className="w-6 h-0.5 bg-zinc-800 mx-1" />}
                </div>
              ))}
            </div>

            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 sm:p-8 mb-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <ShieldCheck size={24} />
                </div>
                <div>
                  <h2 className="font-bold text-base text-white">پیش‌فاکتور رسمی و ضمانت امانت وجه</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    وجه پرداختی تا تایید نهایی کیفیت کار، در صندوق امانت کاریکسو محفوظ می‌ماند
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-zinc-800/80 text-xs sm:text-sm">
                <div className="flex justify-between items-center text-zinc-300">
                  <span>مبلغ توافق‌شده پروژه:</span>
                  <span className="font-bold text-white">{formatToman(amount)}</span>
                </div>
                <div className="flex justify-between items-center text-zinc-400">
                  <span>کارمزد خدمات و پوشش بیمه‌ای کاریکسو:</span>
                  <span className="text-zinc-400">{formatToman(commission)}</span>
                </div>
                <div className="flex justify-between items-center text-zinc-400">
                  <span>سهم خالص متخصص پس از رضایت شما:</span>
                  <span className="text-zinc-400">{formatToman(specialistShare)}</span>
                </div>
                <div className="flex justify-between items-center pt-3 border-t border-zinc-800 text-sm sm:text-base">
                  <span className="font-bold text-white">مبلغ نهایی واریز به امانت:</span>
                  <span className="text-xl font-black text-emerald-400">{formatToman(amount)}</span>
                </div>
              </div>
            </div>

            <div className="bg-gradient-to-r from-blue-950/40 via-zinc-900/60 to-blue-950/40 border border-blue-500/20 rounded-3xl p-5 mb-6">
              <div className="flex items-start gap-3">
                <Lock size={20} className="text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-bold text-sm text-white mb-2">تعهدات ۴ گانه صندوق امانت کاریکسو</h3>
                  <ul className="space-y-1.5 text-xs text-zinc-300">
                    <li>✓ مبلغ در حساب امانی امن شاپرکی نگهداری می‌شود</li>
                    <li>✓ متخصص تا زمان تایید رضایت شما دسترسی به وجه ندارد</li>
                    <li>✓ در صورت عدم انجام یا بروز اختلاف، ضمانت ۱۰۰٪ بازگشت وجه فعال است</li>
                    <li>✓ اطلاعات تماس مستقیم بلافاصله پس از واریز آزاد می‌گردد</li>
                  </ul>
                </div>
              </div>
            </div>

            <Button size="lg" className="w-full cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-2xl py-4 shadow-xl shadow-blue-600/30 text-sm" onClick={handlePay} loading={processing}>
              <CreditCard size={18} className="ml-2" />
              ورود به درگاه پرداخت و امانت وجه ({formatToman(amount)})
            </Button>
          </>
        )}

        {step === "gateway" && (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-10 text-center">
            <div className="w-20 h-20 mx-auto rounded-full bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mb-6">
              <CreditCard size={36} />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">در حال اتصال به درگاه پرداخت شاپرک</h2>
            <p className="text-xs sm:text-sm text-zinc-400 mb-6">
              لطفا شکیبا باشید... تراکنش در حال ارسال به بستر امن بانکی است
            </p>
            <div className="flex items-center justify-center gap-2">
              <span className="w-2.5 h-2.5 bg-blue-500 rounded-full animate-pulse" />
              <span className="w-2.5 h-2.5 bg-blue-500 rounded-full animate-pulse" style={{ animationDelay: "0.2s" }} />
              <span className="w-2.5 h-2.5 bg-blue-500 rounded-full animate-pulse" style={{ animationDelay: "0.4s" }} />
            </div>
            <p className="text-xs text-zinc-400 mt-8" dir="ltr">شناسه تراکنش: {transactionId}</p>
          </div>
        )}

        {step === "success" && (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-10 text-center">
            <div className="w-20 h-20 mx-auto rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-6">
              <CheckCircle size={40} />
            </div>
            <h2 className="text-2xl font-black text-white mb-2">پرداخت با موفقیت انجام شد</h2>
            <p className="text-sm text-zinc-300 mb-6">
              مبلغ {formatToman(amount)} با موفقیت در صندوق امانت کاریکسو قفل و محفوظ شد.
            </p>

            <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-4 mb-6 text-xs text-emerald-400 flex items-center justify-center gap-2">
              <ShieldCheck size={16} />
              <span>اطلاعات تماس مستقیم متخصص هم‌اکنون در پنل شما آزاد شد</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Link href={`/client/requests/${requestId}`}>
                <Button variant="secondary" className="w-full rounded-2xl text-xs font-bold">
                  مشاهده سفارش
                </Button>
              </Link>
              <Link href="/client/dashboard">
                <Button className="w-full bg-blue-600 hover:bg-blue-500 text-white rounded-2xl text-xs font-bold">
                  میز کار کارفرما
                </Button>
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
    <Suspense fallback={<div className="min-h-screen bg-[#050507]" />}>
      <PaymentFlow />
    </Suspense>
  );
}
