"use client";

import React from "react";
import { motion } from "framer-motion";

const MARQUEE_ITEMS = [
  "KARIXO ECOSYSTEM",
  "بازار هوشمند خدمات ایران",
  "تضمین امنیت مالی ESCROW",
  "۱۰۰۰+ متخصص تایید هویت شده",
  "پشتیبانی لحظه‌ای ۲۴/۷",
  "پرداخت پس از رضایت کامل",
  "کیفیت و شفافیت بی‌واسطه",
  "ثبت رایگان پروژه‌ها",
];

export function LandoMarquee() {
  return (
    <div className="relative w-full overflow-hidden bg-zinc-950 border-y border-zinc-800/80 py-4 select-none">
      {/* Subtle blue accent glow line at top and bottom */}
      <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-blue-500/40 to-transparent" />
      <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-blue-500/40 to-transparent" />

      {/* Infinite track */}
      <motion.div
        className="flex whitespace-nowrap gap-8 items-center"
        animate={{ x: ["0%", "-50%"] }}
        transition={{
          repeat: Infinity,
          ease: "linear",
          duration: 28,
        }}
      >
        {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
          <div key={idx} className="flex items-center gap-8">
            <span className="text-sm sm:text-base font-black tracking-wider text-zinc-300 hover:text-blue-400 transition-colors uppercase">
              {item}
            </span>
            <span className="w-2 h-2 rounded-full bg-blue-500 shadow-sm shadow-blue-500/80" />
          </div>
        ))}
      </motion.div>
    </div>
  );
}
export default LandoMarquee;
