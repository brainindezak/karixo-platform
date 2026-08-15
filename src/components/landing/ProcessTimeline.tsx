"use client";

import React from "react";
import { motion } from "framer-motion";
import { FileEdit, MessageSquareText, ShieldAlert, CheckCircle2 } from "lucide-react";

const STEPS = [
  {
    num: "01",
    title: "ثبت رایگان درخواست",
    desc: "نیاز، بودجه و زمان‌بندی مدنظرتان را در کمتر از ۱ دقیقه ثبت کنید تا به شبکه متخصصان مرتبط ارسال شود.",
    icon: FileEdit,
  },
  {
    num: "02",
    title: "بررسی و دریافت آفرها",
    desc: "متخصصین واجد شرایط قیمت و زمان‌بندی دقیق خود را ارسال می‌کنند؛ امتیاز و سابقه آنها را مقایسه کنید.",
    icon: MessageSquareText,
  },
  {
    num: "03",
    title: "قفل وجه در صندوق امانت",
    desc: "مبلغ پروژه در امانت کاریکسو محفوظ می‌ماند و متخصص با اطمینان کامل پروژه را شروع و اجرا می‌کند.",
    icon: ShieldAlert,
  },
  {
    num: "04",
    title: "تایید کیفیت و تسویه نهایی",
    desc: "پس از تحویل کامل کار و رضایت ۱۰۰ درصدی شما، وجه با متخصص تسویه شده و فاکتور نهایی صادر می‌شود.",
    icon: CheckCircle2,
  },
];

export function ProcessTimeline() {
  return (
    <section className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-zinc-800/80 relative">
      <div className="text-center mb-16">
        <span className="inline-block text-xs font-mono text-blue-400 bg-blue-500/10 border border-blue-500/20 px-3 py-1 rounded-full mb-3 uppercase tracking-wider">
          WORKFLOW // روند اجرای کار
        </span>
        <h2 className="text-3xl sm:text-4xl font-black text-white">
          از ایده تا تحویل پروژه در <span className="text-blue-400">۴ گام ساده</span>
        </h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {STEPS.map((step, i) => (
          <div
            key={step.num}
            className="relative bg-zinc-900/60 border border-zinc-800/80 hover:border-blue-500/40 rounded-3xl p-6 transition-all duration-300 card-lift group"
          >
            {/* Step Number Badge */}
            <div className="flex items-center justify-between mb-6">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                <step.icon size={22} />
              </div>
              <span className="text-2xl font-mono font-black text-zinc-400 group-hover:text-blue-400 transition-colors">
                {step.num}
              </span>
            </div>

            <h3 className="text-lg font-bold text-white mb-2 group-hover:text-blue-300 transition-colors">
              {step.title}
            </h3>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              {step.desc}
            </p>

            {/* Connecting line on desktop */}
            {i < STEPS.length - 1 && (
              <div className="hidden lg:block absolute -left-3 top-1/2 -translate-y-1/2 w-6 h-px bg-zinc-800 pointer-events-none" />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
export default ProcessTimeline;
