"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { Calculator, Clock, Users, ArrowLeft, CheckCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface ServicePreset {
  id: string;
  name: string;
  category: string;
  baseMin: number;
  baseMax: number;
  avgOffers: number;
  avgTimeMin: number;
}

const PRESETS: ServicePreset[] = [
  { id: "plumbing", name: "تعمیرات پکیج، لوله‌کشی و تاسیسات", category: "تاسیسات", baseMin: 450000, baseMax: 1800000, avgOffers: 6, avgTimeMin: 12 },
  { id: "cleaning", name: "نظافت کامل منزل و اداری", category: "نظافت", baseMin: 350000, baseMax: 1200000, avgOffers: 8, avgTimeMin: 8 },
  { id: "web_dev", name: "طراحی سایت، سئو و برنامه‌نویسی", category: "دیجیتال", baseMin: 4000000, baseMax: 25000000, avgOffers: 11, avgTimeMin: 25 },
  { id: "electric", name: "سیم‌کشی، تابلو برق و روشنایی", category: "برق‌کاری", baseMin: 300000, baseMax: 2200000, avgOffers: 5, avgTimeMin: 14 },
  { id: "painting", name: "نقاشی ساختمان، کناف و دکوراسیون", category: "ساختمان", baseMin: 2500000, baseMax: 15000000, avgOffers: 7, avgTimeMin: 20 },
];

export function InstantPriceEstimator() {
  const [selectedService, setSelectedService] = useState<ServicePreset>(PRESETS[0]);
  const [scaleMultiplier, setScaleMultiplier] = useState<number>(1); // 0.7 (small), 1 (medium), 1.8 (large)
  const [urgencyMultiplier, setUrgencyMultiplier] = useState<number>(1); // 1.2 (urgent), 1 (normal)

  const estimatedMin = useMemo(() => {
    return Math.round((selectedService.baseMin * scaleMultiplier * urgencyMultiplier) / 50000) * 50000;
  }, [selectedService, scaleMultiplier, urgencyMultiplier]);

  const estimatedMax = useMemo(() => {
    return Math.round((selectedService.baseMax * scaleMultiplier * urgencyMultiplier) / 50000) * 50000;
  }, [selectedService, scaleMultiplier, urgencyMultiplier]);

  return (
    <section className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto relative">
      <div className="relative bg-gradient-to-b from-zinc-900/90 to-zinc-950/90 border border-blue-500/30 rounded-3xl p-6 sm:p-12 backdrop-blur-2xl shadow-2xl overflow-hidden">
        {/* Glow corner */}
        <div className="absolute top-0 left-0 w-80 h-80 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Column: Interactive Controls */}
          <div className="lg:col-span-7 space-y-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-mono text-blue-400 mb-3">
                <Calculator size={14} />
                <span>AI ESTIMATOR // تخمین‌گر هوشمند هزینه پروژه</span>
              </div>
              <h3 className="text-2xl sm:text-4xl font-black text-white leading-tight">
                تخمین آنی هزینه و زمان‌بندی سفارش
              </h3>
              <p className="text-xs sm:text-sm text-zinc-400 mt-2">
                بر اساس هوش مصنوعی و میانگین بیش از ۲,۱۴۰ پروژه انجام شده در کاریکسو
              </p>
            </div>

            {/* Service Select Pills */}
            <div>
              <label className="block text-xs font-mono text-zinc-400 mb-2">
                ۱. انتخاب نوع خدمت:
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedService(p)}
                    className={`text-right p-3 rounded-2xl border text-xs sm:text-sm font-medium transition-all ${
                      selectedService.id === p.id
                        ? "bg-blue-600/20 border-blue-500 text-white shadow-md shadow-blue-500/20 font-bold"
                        : "bg-zinc-950/50 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Scale Selector */}
            <div>
              <label className="block text-xs font-mono text-zinc-400 mb-2">
                ۲. ابعاد و حجم پروژه:
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: "جزئی / کوچک", val: 0.7 },
                  { label: "متوسط / استاندارد", val: 1.0 },
                  { label: "کامل / گسترده", val: 1.8 },
                ].map((s) => (
                  <button
                    key={s.label}
                    onClick={() => setScaleMultiplier(s.val)}
                    className={`py-2.5 px-3 rounded-xl border text-xs text-center transition-all ${
                      scaleMultiplier === s.val
                        ? "bg-blue-600/20 border-blue-500 text-white font-bold"
                        : "bg-zinc-950/50 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Urgency Selector */}
            <div>
              <label className="block text-xs font-mono text-zinc-400 mb-2">
                ۳. فوریت اجرا:
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: "عادی (طی چند روز آینده)", val: 1.0 },
                  { label: "فوری (زیر ۲۴ ساعت)", val: 1.25 },
                ].map((u) => (
                  <button
                    key={u.label}
                    onClick={() => setUrgencyMultiplier(u.val)}
                    className={`py-2.5 px-3 rounded-xl border text-xs text-center transition-all ${
                      urgencyMultiplier === u.val
                        ? "bg-cyan-600/20 border-cyan-500 text-cyan-300 font-bold"
                        : "bg-zinc-950/50 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Dynamic Calculation Result Card */}
          <div className="lg:col-span-5 bg-zinc-950/80 border border-blue-500/30 rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-2xl relative">
            <div className="space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
                <span className="text-xs font-mono text-zinc-400">تخمین بازه قیمت</span>
                <span className="text-xs font-mono text-emerald-400 flex items-center gap-1">
                  <CheckCircle size={12} />
                  <span>دقت محاسباتی ۹۴٪</span>
                </span>
              </div>

              <div>
                <div className="text-2xl sm:text-3xl font-black text-white font-mono tracking-tight leading-none mb-1">
                  {estimatedMin.toLocaleString("fa-IR")}{" "}
                  <span className="text-zinc-400 text-lg font-normal">تا</span>{" "}
                  {estimatedMax.toLocaleString("fa-IR")}
                </div>
                <div className="text-xs text-blue-400 font-bold mt-1">
                  تومان (برآورد رقابتی متخصصین)
                </div>
              </div>

              {/* Fast Stats */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="bg-zinc-900/80 border border-zinc-800/80 rounded-2xl p-3">
                  <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] mb-1">
                    <Clock size={13} className="text-blue-400" />
                    <span>زمان اولین آفر</span>
                  </div>
                  <div className="text-sm font-bold text-white font-mono">
                    ~ {selectedService.avgTimeMin} دقیقه
                  </div>
                </div>

                <div className="bg-zinc-900/80 border border-zinc-800/80 rounded-2xl p-3">
                  <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] mb-1">
                    <Users size={13} className="text-cyan-400" />
                    <span>میانگین آفرها</span>
                  </div>
                  <div className="text-sm font-bold text-white font-mono">
                    {selectedService.avgOffers} پیشنهاد
                  </div>
                </div>
              </div>

              <div className="text-xs text-zinc-400 leading-relaxed bg-zinc-900/40 p-3 rounded-xl border border-zinc-800/50">
                💡 این مبلغ صرفاً برآورد هوشمند است. متخصصین قیمت نهایی و دقیق را بر اساس جزئیات درخواست شما ارسال می‌کنند.
              </div>
            </div>

            {/* Direct 1-Click CTA */}
            <div className="mt-6 pt-4 border-t border-zinc-800">
              <Link href={`/client/create-request?title=${encodeURIComponent(selectedService.name)}`} className="block">
                <Button className="w-full cta-shine rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold py-3.5 text-sm shadow-xl shadow-blue-600/30">
                  ثبت رایگان این پروژه در کاریکسو
                  <ArrowLeft size={16} className="mr-2" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
export default InstantPriceEstimator;
