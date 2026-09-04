"use client";

// ─── KARIXO HERO — Cinematic 3D "Trust Constellation" ───────────────────────
// The 3D canvas is a living network of specialist-nodes woven with light,
// orbiting a glowing platform core, filmed by a slowly drifting camera. Text &
// CTAs are real HTML on top (crisp, accessible, SEO-readable).
//
// Safety / performance:
//   • WebGL scene is dynamically imported (client-only, code-split) so it never
//     ships in the SSR bundle and the page paints instantly with the poster.
//   • A static poster (identical layout) renders for SSR, reduced-motion, and
//     no-WebGL devices — so it is never "broken" anywhere.
//   • An IntersectionObserver unmounts the canvas once the hero scrolls away,
//     stopping the render loop and freeing the GPU.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import { ArrowLeft, ShieldCheck, Star, Users, MapPin, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { hasWebGL } from "./heroCinematic/scene";

const HeroCinematicScene = dynamic(
  () => import("./heroCinematic/HeroCinematicScene"),
  { ssr: false }
);

// Hydration-safe WebGL capability read: SSR/first paint = false (poster), the
// real value resolves after mount via useSyncExternalStore — no setState in an
// effect, no hydration mismatch.
let cachedWebGL: boolean | null = null;
const subscribeNoop = () => () => {};
function getWebGLSnapshot(): boolean {
  if (cachedWebGL === null) cachedWebGL = hasWebGL();
  return cachedWebGL;
}

const EASE = [0.16, 1, 0.3, 1] as const;

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.15 } },
};
const item: Variants = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } },
};

const STATS = [
  { icon: Users, value: "۱۰۰۰+", label: "متخصص احراز هویت‌شده" },
  { icon: MapPin, value: "۳۱", label: "استان کشور" },
  { icon: ShieldCheck, value: "۱۰۰٪", label: "پرداخت محافظت‌شده" },
];

// ── Shared HTML overlay (copy, CTAs, proof) — same on 3D and poster. ────────
function Overlay({ reduce }: { reduce: boolean | null }) {
  return (
    <motion.div
      variants={container}
      initial="hidden"
      animate="show"
      className="relative z-20 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 px-4 pb-16 pt-28 sm:px-8 sm:pt-32 lg:grid-cols-12 lg:gap-8"
    >
      {/* Left — narrative + CTA */}
      <div className="lg:col-span-7">
        <motion.span
          variants={item}
          className="mb-5 inline-flex items-center gap-2 rounded-full border border-accent/30 bg-zinc-950/60 px-3.5 py-1.5 text-xs font-bold text-accent-bright backdrop-blur-md"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-accent-bright" />
          کاریکسو • بازار آنلاین خدمات ایران
        </motion.span>

        <motion.h1
          variants={item}
          className="mb-4 text-3xl font-black leading-tight tracking-tight text-white drop-shadow-[0_2px_20px_rgba(0,0,0,0.6)] sm:text-5xl lg:text-6xl"
        >
          هر کاری،{" "}
          <span className="bg-gradient-to-l from-accent-bright to-accent bg-clip-text text-transparent">
            متخصص خودش
          </span>{" "}
          را دارد
        </motion.h1>

        <motion.p
          variants={item}
          className="mb-7 max-w-xl text-base leading-relaxed text-zinc-200/90 drop-shadow-[0_1px_12px_rgba(0,0,0,0.7)] sm:text-lg"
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
              className="w-full rounded-2xl border-zinc-600 text-zinc-100 backdrop-blur-md hover:bg-zinc-800/60 sm:w-auto"
            >
              ثبت رایگان پروژه
            </Button>
          </Link>
        </motion.div>

        <motion.div
          variants={item}
          className="mt-9 flex flex-wrap gap-x-8 gap-y-4 border-t border-zinc-700/50 pt-6"
        >
          {STATS.map((s) => (
            <div key={s.label} className="flex items-center gap-2.5">
              <span className="rounded-xl bg-accent/12 p-2 text-accent-bright backdrop-blur-sm">
                <s.icon size={18} />
              </span>
              <div>
                <div className="text-lg font-black leading-none text-white">
                  {s.value}
                </div>
                <div className="mt-1 text-xs text-zinc-300">{s.label}</div>
              </div>
            </div>
          ))}
        </motion.div>
      </div>

      {/* Right — floating proof cards over the constellation */}
      <div className="relative hidden min-h-[360px] lg:col-span-5 lg:block">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.7, duration: 0.7, ease: EASE }}
          className={`absolute right-2 top-6 w-max rounded-2xl border border-accent/25 bg-zinc-950/70 px-4 py-3 shadow-2xl shadow-black/60 backdrop-blur-xl ${
            reduce ? "" : "hero-float-slow"
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-accent/15 p-1.5 text-accent-bright">
              <Star size={15} className="fill-current" />
            </span>
            <div>
              <div className="text-sm font-black text-white">۴.۹ از ۵</div>
              <div className="text-[11px] text-zinc-300">امتیاز واقعی متخصصان</div>
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.85, duration: 0.7, ease: EASE }}
          className={`absolute bottom-8 left-2 w-max rounded-2xl border border-emerald-400/25 bg-zinc-950/70 px-4 py-3 shadow-2xl shadow-black/60 backdrop-blur-xl ${
            reduce ? "" : "hero-float"
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-emerald-500/15 p-1.5 text-emerald-400">
              <ShieldCheck size={15} />
            </span>
            <div>
              <div className="text-sm font-black text-white">پرداخت محافظت‌شده</div>
              <div className="text-[11px] text-zinc-300">تسویه پس از تایید کار</div>
            </div>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}

// ── Static poster (SSR / reduced-motion / no-WebGL) ─────────────────────────
function Poster() {
  return (
    <>
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(130% 100% at 72% 12%, rgba(37,99,235,0.28), transparent 55%)," +
            "radial-gradient(100% 90% at 10% 100%, rgba(124,58,237,0.18), transparent 60%)," +
            "#050507",
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-50"
        style={{
          backgroundImage:
            "radial-gradient(1px 1px at 18% 28%, rgba(255,255,255,0.35), transparent)," +
            "radial-gradient(1px 1px at 68% 58%, rgba(255,255,255,0.22), transparent)," +
            "radial-gradient(1.5px 1.5px at 42% 78%, rgba(96,165,250,0.40), transparent)," +
            "radial-gradient(1px 1px at 88% 34%, rgba(255,255,255,0.20), transparent)",
        }}
      />
      <div className="pointer-events-none absolute right-[8%] top-1/2 hidden -translate-y-1/2 lg:block">
        <div className="relative h-[360px] w-[360px]">
          <div className="absolute inset-10 rounded-full bg-accent/25 blur-3xl" />
          <Image
            src="/brand/logo/karixo-logo.webp"
            alt="کاریکسو"
            width={360}
            height={360}
            priority
            className="relative h-full w-full object-contain drop-shadow-[0_10px_60px_rgba(37,99,235,0.45)]"
          />
        </div>
      </div>
    </>
  );
}

export function HeroCinematic() {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(true);
  const [sceneReady, setSceneReady] = useState(false);

  // SSR = false → poster markup; resolves to real capability after mount.
  const webglReady = useSyncExternalStore(
    subscribeNoop,
    getWebGLSnapshot,
    () => false
  );
  const use3D = webglReady && !reduce;

  // Pause (unmount) the canvas when the hero is off-screen.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { rootMargin: "200px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const showCanvas = use3D && inView;

  return (
    <section
      ref={rootRef}
      aria-label="کاریکسو — بازار آنلاین خدمات ایران"
      className="relative flex min-h-[92svh] w-full items-center overflow-hidden bg-[#050507]"
    >
      {/* Background layer: 3D canvas or static poster. */}
      <div className="absolute inset-0 z-0">
        {showCanvas ? (
          <div
            className={`absolute inset-0 transition-opacity duration-1000 ${
              sceneReady ? "opacity-100" : "opacity-0"
            }`}
          >
            <HeroCinematicScene onReady={() => setSceneReady(true)} />
          </div>
        ) : null}
        {/* Poster shows during SSR, before the scene is ready, and as fallback. */}
        {(!showCanvas || !sceneReady) && <Poster />}
      </div>

      {/* Cinematic vignette + bottom fade for text legibility. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          background:
            "radial-gradient(120% 120% at 30% 40%, transparent 40%, rgba(5,5,7,0.55) 100%)," +
            "linear-gradient(to top, #050507 4%, transparent 40%)",
        }}
      />

      <Overlay reduce={reduce} />

      {/* Scroll hint */}
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
          <span>برای ادامه، اسکرول کنید</span>
          <ChevronDown size={13} className={reduce ? "" : "animate-bounce"} />
        </div>
      </div>
    </section>
  );
}

export default HeroCinematic;
