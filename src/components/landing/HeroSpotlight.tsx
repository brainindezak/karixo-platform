"use client";

// ─── KARIXO HERO — SPOTLIGHT ────────────────────────────────────────────────
// A lightweight, GPU-cheap hero. NO WebGL / three.js / render loop — the old
// WebGL constellation looked broken on the deploy and caused continuous frame
// lag. This is pure CSS layered gradients + one-shot framer-motion entrance
// animations + a subtle composited float, so it renders identically on every
// device and never drops frames. Copy, CTAs and brand palette are preserved.

import Link from "next/link";
import Image from "next/image";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import { ArrowLeft, ShieldCheck, Star, Users, MapPin, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/Button";

const EASE = [0.16, 1, 0.3, 1] as const;

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } },
};

const STATS = [
  { icon: Users, value: "۱۰۰۰+", label: "متخصص احراز هویت‌شده" },
  { icon: MapPin, value: "۳۱", label: "استان کشور" },
  { icon: ShieldCheck, value: "۱۰۰٪", label: "پرداخت محافظت‌شده" },
];

export function HeroSpotlight() {
  const reduce = useReducedMotion();

  return (
    <section
      aria-label="کاریکسو — بازار آنلاین خدمات ایران"
      className="relative flex min-h-[92svh] w-full items-center overflow-hidden bg-[#050507]"
    >
      {/* ── Layered aurora background (pure CSS, no paint loop) ───────────── */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(130% 100% at 72% 12%, rgba(37,99,235,0.28), transparent 55%)," +
            "radial-gradient(100% 90% at 10% 100%, rgba(124,58,237,0.18), transparent 60%)," +
            "radial-gradient(80% 60% at 50% 0%, rgba(96,165,250,0.12), transparent 60%)," +
            "#050507",
        }}
      />
      {/* Fine starfield */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-50"
        style={{
          backgroundImage:
            "radial-gradient(1px 1px at 18% 28%, rgba(255,255,255,0.35), transparent)," +
            "radial-gradient(1px 1px at 68% 58%, rgba(255,255,255,0.22), transparent)," +
            "radial-gradient(1.5px 1.5px at 42% 78%, rgba(96,165,250,0.40), transparent)," +
            "radial-gradient(1px 1px at 88% 34%, rgba(255,255,255,0.20), transparent)," +
            "radial-gradient(1px 1px at 30% 62%, rgba(255,255,255,0.18), transparent)",
        }}
      />
      {/* Bottom fade into page background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-40"
        style={{ background: "linear-gradient(to top, #050507 6%, transparent 100%)" }}
      />

      {/* ── Content ──────────────────────────────────────────────────────── */}
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 px-4 pb-16 pt-28 sm:px-8 sm:pt-32 lg:grid-cols-12 lg:gap-8"
      >
        {/* Left — narrative + CTA */}
        <div className="lg:col-span-7">
          <motion.span
            variants={item}
            className="mb-5 inline-flex items-center gap-2 rounded-full border border-accent/30 bg-zinc-950/70 px-3.5 py-1.5 text-xs font-bold text-accent-bright backdrop-blur-md"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-accent-bright" />
            کاریکسو • بازار آنلاین خدمات ایران
          </motion.span>

          <motion.h1
            variants={item}
            className="mb-4 text-3xl font-black leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl"
          >
            هر کاری،{" "}
            <span className="bg-gradient-to-l from-accent-bright to-accent bg-clip-text text-transparent">
              متخصص خودش
            </span>{" "}
            را دارد
          </motion.h1>

          <motion.p
            variants={item}
            className="mb-7 max-w-xl text-base leading-relaxed text-zinc-300 sm:text-lg"
          >
            بازار آنلاین خدمات ایران با بیش از ۱۰۰۰ متخصص احراز هویت‌شده در ۳۱
            استان — پرداخت محافظت‌شده و قابل پیگیری، قرارداد شفاف و ارتباط مستقیم
            و بی‌واسطه با متخصص.
          </motion.p>

          <motion.div
            variants={item}
            className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center"
          >
            <Link href="/explore" className="block">
              <Button
                size="lg"
                className="cta-shine w-full rounded-2xl bg-accent px-6 font-bold text-white shadow-lg shadow-accent/30 hover:bg-accent-hover sm:w-auto"
              >
                مشاهده بازار خدمات
                <ArrowLeft size={16} className="mr-1.5" />
              </Button>
            </Link>
            <Link href="/client/create-request" className="block">
              <Button
                size="lg"
                variant="outline"
                className="w-full rounded-2xl border-zinc-700 text-zinc-200 backdrop-blur-md hover:bg-zinc-800/60 sm:w-auto"
              >
                ثبت رایگان پروژه
              </Button>
            </Link>
          </motion.div>

          {/* Trust stats */}
          <motion.div
            variants={item}
            className="mt-9 flex flex-wrap gap-x-8 gap-y-4 border-t border-zinc-800/70 pt-6"
          >
            {STATS.map((s) => (
              <div key={s.label} className="flex items-center gap-2.5">
                <span className="rounded-xl bg-accent/12 p-2 text-accent-bright">
                  <s.icon size={18} />
                </span>
                <div>
                  <div className="text-lg font-black leading-none text-white">
                    {s.value}
                  </div>
                  <div className="mt-1 text-xs text-zinc-400">{s.label}</div>
                </div>
              </div>
            ))}
          </motion.div>
        </div>

        {/* Right — brand logo + floating proof cards */}
        <div className="hidden lg:col-span-5 lg:block">
          <motion.div
            variants={item}
            className="relative mx-auto aspect-square w-full max-w-[420px]"
          >
            {/* Brand glow */}
            <div
              aria-hidden="true"
              className="absolute inset-8 rounded-full bg-accent/25 blur-3xl"
            />
            <div
              className={reduce ? "" : "hero-float"}
              style={{ position: "relative", height: "100%", width: "100%" }}
            >
              <Image
                src="/brand/logo/karixo-logo.webp"
                alt="کاریکسو"
                width={420}
                height={420}
                priority
                className="mx-auto h-full w-full object-contain drop-shadow-[0_10px_60px_rgba(37,99,235,0.45)]"
              />
            </div>

            {/* Floating card — specialist rating */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.6, duration: 0.6, ease: EASE }}
              className={`absolute -right-4 top-6 w-max rounded-2xl border border-accent/25 bg-zinc-950/80 px-4 py-3 shadow-2xl shadow-black/60 backdrop-blur-xl ${
                reduce ? "" : "hero-float-slow"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-accent/15 p-1.5 text-accent-bright">
                  <Star size={15} className="fill-current" />
                </span>
                <div>
                  <div className="text-sm font-black text-white">۴.۹ از ۵</div>
                  <div className="text-[11px] text-zinc-400">
                    امتیاز واقعی متخصصان
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Floating card — protected payment */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.78, duration: 0.6, ease: EASE }}
              className={`absolute -left-4 bottom-10 w-max rounded-2xl border border-accent/25 bg-zinc-950/80 px-4 py-3 shadow-2xl shadow-black/60 backdrop-blur-xl ${
                reduce ? "" : "hero-float"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-emerald-500/15 p-1.5 text-emerald-400">
                  <ShieldCheck size={15} />
                </span>
                <div>
                  <div className="text-sm font-black text-white">
                    پرداخت محافظت‌شده
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    تسویه پس از تایید کار
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </div>
      </motion.div>

      {/* Scroll hint */}
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-10 flex justify-center">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
          <span>برای ادامه، اسکرول کنید</span>
          <ChevronDown size={13} className={reduce ? "" : "animate-bounce"} />
        </div>
      </div>
    </section>
  );
}

export default HeroSpotlight;
