"use client";

import React from "react";
import { CountUp } from "@/components/landing/CountUp";
import { ShieldCheck, Users, CheckCircle, Sparkles } from "lucide-react";

export function TrustStatsBento() {
  return (
    <section className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-zinc-800/80">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {[
          {
            icon: Users,
            num: 1250,
            suffix: "+",
            label: "کاربر و کارفرمای فعال",
            sub: "رشد مداوم جامعه کاریکسو",
          },
          {
            icon: ShieldCheck,
            num: 340,
            suffix: "+",
            label: "متخصص تایید هویت شده",
            sub: "پایش مدارک و صلاحیت حرفه‌ای",
          },
          {
            icon: CheckCircle,
            num: 2140,
            suffix: "+",
            label: "پروژه موفق و تسویه شده",
            sub: "پرداخت ۱۰۰٪ امن در امانت",
          },
          {
            icon: Sparkles,
            num: 96,
            suffix: "٪",
            label: "رضایت ثبت‌شده مشتریان",
            sub: "تضمین بازگشت وجه در صورت نارضایتی",
            useCommas: false,
          },
        ].map((item, idx) => (
          <div
            key={idx}
            className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 text-center card-lift group hover:border-blue-500/40 transition-all"
          >
            <div className="w-10 h-10 mx-auto mb-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <item.icon size={20} />
            </div>

            <div className="text-3xl sm:text-4xl font-black text-white font-mono tracking-tight mb-1">
              <CountUp end={item.num} suffix={item.suffix} useCommas={item.useCommas ?? true} />
            </div>

            <div className="text-sm font-bold text-zinc-200 mt-1">
              {item.label}
            </div>

            <div className="text-xs text-zinc-400 mt-1 font-mono">
              {item.sub}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
export default TrustStatsBento;
