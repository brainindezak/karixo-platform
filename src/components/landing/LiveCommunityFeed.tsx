"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ShieldCheck, CheckCircle2, Zap } from "lucide-react";

interface ActivityItem {
  id: string;
  user: string;
  service: string;
  city: string;
  amount: string;
  timeAgo: string;
}

const ACTIVITIES: ActivityItem[] = [
  { id: "1", user: "امیرحسین م.", service: "نصب و راه‌اندازی اسپلیت", city: "تهران، سعادت‌آباد", amount: "۱,۴۵۰,۰۰۰ تومان", timeAgo: "۲ دقیقه پیش" },
  { id: "2", user: "سارا ن.", service: "طراحی رابط کاربری UI/UX", city: "اصفهان", amount: "۶,۸۰۰,۰۰۰ تومان", timeAgo: "۵ دقیقه پیش" },
  { id: "3", user: "پژمان ک.", service: "تعمیر برد الکترونیکی پکیج", city: "کرج، گوهردشت", amount: "۸۵۰,۰۰۰ تومان", timeAgo: "۹ دقیقه پیش" },
  { id: "4", user: "مریم ر.", service: "نظافت کامل واحد اداری", city: "شیراز", amount: "۱,۲۰۰,۰۰۰ تومان", timeAgo: "۱۲ دقیقه پیش" },
  { id: "5", user: "علیرضا ق.", service: "توسعه وب‌سایت با نکست‌جی‌اس", city: "مشهد", amount: "۱۴,۵۰۰,۰۰۰ تومان", timeAgo: "۱۸ دقیقه پیش" },
];

export function LiveCommunityFeed() {
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 640px)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: ReturnType<typeof setInterval> | null = null;

    const syncTimer = () => {
      if (timer) clearInterval(timer);
      timer = null;
      if (
        !desktop.matches ||
        reducedMotion.matches ||
        document.visibilityState !== "visible"
      ) {
        return;
      }
      timer = setInterval(() => {
        setCurrentIndex((prev) => (prev + 1) % ACTIVITIES.length);
      }, 4500);
    };

    syncTimer();
    desktop.addEventListener("change", syncTimer);
    reducedMotion.addEventListener("change", syncTimer);
    document.addEventListener("visibilitychange", syncTimer);
    return () => {
      if (timer) clearInterval(timer);
      desktop.removeEventListener("change", syncTimer);
      reducedMotion.removeEventListener("change", syncTimer);
      document.removeEventListener("visibilitychange", syncTimer);
    };
  }, []);

  const current = ACTIVITIES[currentIndex];

  return (
    <div className="fixed bottom-6 right-6 z-40 hidden sm:block pointer-events-auto">
      <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -20, scale: 0.95 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="bg-zinc-950/85 border border-blue-500/30 backdrop-blur-xl rounded-2xl p-3.5 max-w-sm shadow-2xl shadow-black/80 flex items-start gap-3"
        >
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5 border border-emerald-500/20">
            <ShieldCheck size={16} />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <span className="text-xs font-bold text-white truncate">
                {current.service}
              </span>
              <span className="text-[10px] text-zinc-400 shrink-0">
                {current.timeAgo}
              </span>
            </div>

            <p className="text-[11px] text-zinc-400 truncate">
              {current.user} • {current.city}
            </p>

            <div className="flex items-center justify-between text-[10px] text-emerald-400 mt-1.5 pt-1.5 border-t border-zinc-800/80">
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                معامله ثبت‌شده در کاریکسو
              </span>
              <span className="text-white font-bold">{current.amount}</span>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
export default LiveCommunityFeed;
