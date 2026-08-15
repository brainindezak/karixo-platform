"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShieldCheck,
  Lock,
  CheckCircle2,
  Wallet,
  ArrowLeft,
  Sparkles,
  AlertCircle,
  HelpCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

const ESCROW_STAGES = [
  {
    id: "lock",
    step: "۱",
    title: "قفل ۱۰۰٪ وجه در صندوق امانت",
    shortDesc: "هنگام تایید آفر، وجه به حساب متخصص واریز نمی‌شود بلکه در امانت کاریکسو محفوظ می‌ماند.",
    fullDetails:
      "کارفرما مبلغ توافق‌شده را از طریق درگاه پرداخت بانکی شاپرک واریز می‌کند. این وجه نزد حساب واسط و امن کاریکسو (Escrow) به صورت امانت مسدود می‌گردد. در این مرحله، اطلاعات تماس طرفین برای هماهنگی آزاد شده و متخصص با آسودگی خاطر از وجود وجه، کار را آغاز می‌کند.",
    guarantee: "عدم دسترسی متخصص به وجه پیش از تایید نهایی کارفرما",
    icon: Lock,
    color: "text-blue-400 bg-blue-500/10 border-blue-500/30",
  },
  {
    id: "execution",
    step: "۲",
    title: "شروع و اجرای خدمت با پوشش بیمه‌ای",
    shortDesc: "متخصص با تجهیزات استاندارد و طبق زمان‌بندی توافق‌شده پروژه را اجرا می‌کند.",
    fullDetails:
      "در طول اجرای خدمت، تمامی گفتگوها و توافقات در بستر پیام‌رسان کاریکسو مستند می‌شود. در صورت نیاز به تغییر زمان‌بندی یا اضافه شدن جزئیات، طرفین می‌توانند در محیط پلتفرم توافق کنند. پروژه تحت پوشش ضمانت کیفیت کاریکسو قرار دارد.",
    guarantee: "پشتیبانی و داوری ۲۴ ساعته در صورت بروز هرگونه ابهام",
    icon: Sparkles,
    color: "text-cyan-400 bg-cyan-500/10 border-cyan-500/30",
  },
  {
    id: "verification",
    step: "۳",
    title: "بررسی کیفیت و تایید پایان کار",
    shortDesc: "کارفرما نتیجه کار را بررسی و در صورت رضایت کامل، دکمه تایید پایان کار را می‌زند.",
    fullDetails:
      "پس از اعلام پایان کار توسط متخصص، کارفرما کار را تست و بررسی می‌کند. اگر همه‌چیز مطابق توافق بود، با زدن دکمه «تایید پایان کار» رضایت خود را اعلام می‌کند. در صورت عدم رضایت یا نقص، امکان درخواست اصلاح یا ثبت شکایت (Dispute) وجود دارد.",
    guarantee: "حق اعلام عدم رضایت و درخواست بازگشت کامل وجه (Refund)",
    icon: CheckCircle2,
    color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/30",
  },
  {
    id: "settlement",
    step: "۴",
    title: "تسویه آنی با متخصص و فاکتور رسمی",
    shortDesc: "مبلغ پروژه با کسر کمیسیون به کیف پول متخصص واریز و فاکتور نهایی صادر می‌شود.",
    fullDetails:
      "به محض تایید کارفرما، وجه پروژه بدون تاخیر از صندوق امانت آزاد شده و به کیف پول متخصص واریز می‌گردد. متخصص می‌تواند موجودی را به شماره شبای بانکی خود برداشت کند. طرفین به یکدیگر امتیاز و نظر ثبت می‌کنند.",
    guarantee: "صدور رسید معتبر مالی و ثبت در سوابق اعتماد کاریکسو",
    icon: Wallet,
    color: "text-amber-400 bg-amber-500/10 border-amber-500/30",
  },
];

export function EscrowInteractivePipeline() {
  const [activeStageId, setActiveStageId] = useState<string>("lock");

  const activeStage = ESCROW_STAGES.find((s) => s.id === activeStageId) || ESCROW_STAGES[0];

  return (
    <section className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto font-sans relative">
      <div className="relative bg-gradient-to-b from-zinc-900/80 via-zinc-950/90 to-zinc-950 border border-blue-500/30 rounded-3xl p-6 sm:p-12 backdrop-blur-2xl shadow-2xl overflow-hidden">
        {/* Glow ambient background */}
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

        {/* Section Header */}
        <div className="text-center sm:text-right mb-12">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-xs font-bold text-emerald-400 mb-3">
            <ShieldCheck size={15} />
            <span>امنیت مالی ۱۰۰٪ تضمین‌شده</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight leading-tight">
            صندوق امانت مالی کاریکسو (Escrow) چگونه کار می‌کند؟
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400 mt-2 max-w-2xl leading-relaxed">
            روی هر یک از ۴ مرحله زیر کلیک کنید تا سازوکار حفاظت از وجه و چرخه شفاف تسویه را به صورت زنده بررسی کنید:
          </p>
        </div>

        {/* 4 Interactive Stage Steps */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-8">
          {ESCROW_STAGES.map((stg) => {
            const isSelected = activeStageId === stg.id;
            const Icon = stg.icon;
            return (
              <button
                key={stg.id}
                type="button"
                onClick={() => setActiveStageId(stg.id)}
                className={`p-5 rounded-2xl border text-right transition-all duration-300 flex flex-col justify-between cursor-pointer card-lift ${
                  isSelected
                    ? "bg-zinc-900/90 border-blue-500 shadow-xl shadow-blue-500/20 ring-2 ring-blue-500/30"
                    : "bg-zinc-950/60 border-zinc-800/80 hover:border-zinc-700 hover:bg-zinc-900/40"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${stg.color}`}>
                      <Icon size={18} />
                    </div>
                    <span className={`text-base font-black ${isSelected ? "text-blue-400" : "text-zinc-500"}`}>
                      مرحله {stg.step}
                    </span>
                  </div>

                  <h3 className="font-bold text-sm text-white mb-2 leading-snug">{stg.title}</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed line-clamp-2">{stg.shortDesc}</p>
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-800/60 flex items-center justify-between text-[11px]">
                  <span className={isSelected ? "text-blue-400 font-bold" : "text-zinc-500"}>
                    {isSelected ? "در حال مشاهده" : "کلیک برای جزئیات"}
                  </span>
                  <ArrowLeft size={12} className={isSelected ? "text-blue-400" : "text-zinc-500"} />
                </div>
              </button>
            );
          })}
        </div>

        {/* Detailed Stage Exploration View */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeStage.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.25 }}
            className="bg-zinc-950/90 border border-blue-500/25 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6"
          >
            <div className="flex-1 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-blue-400">
                <activeStage.icon size={16} />
                <span>شرح تفصیلی مرحله {activeStage.step}: {activeStage.title}</span>
              </div>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">{activeStage.fullDetails}</p>
              <div className="flex items-center gap-2 pt-2 text-xs font-bold text-emerald-400">
                <ShieldCheck size={16} className="shrink-0" />
                <span>تضمین امنیتی: {activeStage.guarantee}</span>
              </div>
            </div>

            <div className="shrink-0 w-full sm:w-auto">
              <Link href="/client/create-request">
                <Button className="w-full sm:w-auto cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl px-6 py-3.5 text-xs shadow-lg shadow-blue-600/30">
                  ثبت سفارش با تضمین امانت مالی
                  <ArrowLeft size={15} className="mr-2" />
                </Button>
              </Link>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
export default EscrowInteractivePipeline;
