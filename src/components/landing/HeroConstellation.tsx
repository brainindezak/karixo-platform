"use client";

// ─── KARIXO CINEMATIC HERO ──────────────────────────────────────────────────
// A scroll-driven WebGL "constellation" that tells the Karixo story as the user
// scrolls: ignition of the brand «K» → a living network of specialists →
// protected exchange at the core → the full marketplace revealed.
//
// Architecture / why it's built this way:
//   • A TALL wrapper (heroScrollLength) with a STICKY inner stage. Native scroll
//     drives a 0→1 progress value — NO scroll-jacking, so it composes perfectly
//     with Lenis smooth-scroll and never fights the browser (no jank, no
//     touch-lock, no white flash on refresh mid-page).
//   • The WebGL scene (three / r3f) is code-split and only mounted on capable
//     devices after first paint, so it never blocks LCP or hydration.
//   • The whole heavy scene reads scroll from a ref inside its rAF loop; React
//     only re-renders the lightweight text overlay when the active beat changes.
//   • Graceful degradation: reduced-motion users and no-WebGL devices get a
//     static, on-brand poster hero with the same copy and CTAs.

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ChevronDown,
  ShieldCheck,
  BriefcaseBusiness,
  Network,
  Store,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { HeroSceneConfig } from "./HeroConstellationScene";

// Re-export the pure fit helpers from their canonical home so existing imports
// and the ui-regressions test keep resolving through the hero module surface.
export { computeContainFit, computeCoverFit } from "./heroFitMath";
export type { ImageFitMetrics } from "./heroFitMath";

const HeroConstellationScene = dynamic(() => import("./HeroConstellationScene"), {
  ssr: false,
});

// ─── Narrative beats (financial-language compliant copy) ────────────────────
const BEATS = [
  {
    id: "ignite",
    range: [0, 0.28] as const,
    tag: "کاریکسو",
    icon: BriefcaseBusiness,
    title: "هر کاری، متخصص خودش را دارد",
    description:
      "بازار آنلاین خدمات ایران؛ جایی که کارفرما و متخصص، مستقیم و بی‌واسطه به هم می‌رسند.",
  },
  {
    id: "network",
    range: [0.28, 0.56] as const,
    tag: "شبکه متخصصان",
    icon: Network,
    title: "بیش از ۱۰۰۰ متخصص احراز هویت‌شده",
    description:
      "در ۳۱ استان کشور — با سوابق کاری، امتیاز واقعی و نمونه‌کار قابل مقایسه پیش از انتخاب.",
  },
  {
    id: "trust",
    range: [0.56, 0.78] as const,
    tag: "پرداخت مطمئن",
    icon: ShieldCheck,
    title: "پرداخت محافظت‌شده و قابل پیگیری",
    description:
      "پرداخت، کارمزد و تسویه هر معامله شفاف ثبت می‌شود؛ کاریکسو مالک وجوه شما نیست.",
  },
  {
    id: "market",
    range: [0.78, 1.0] as const,
    tag: "بازار خدمات",
    icon: Store,
    title: "از تاسیسات و ساختمان تا دیجیتال و زیبایی",
    description:
      "سریع، شفاف و مطمئن سفارش بده — یا به‌عنوان متخصص، کارت را در سراسر کشور پیدا کن.",
  },
] as const;

// ─── Device tiering for the GPU budget ──────────────────────────────────────
type Tier = "high" | "mid" | "low" | "none";

function detectTier(): Tier {
  if (typeof window === "undefined") return "none";
  // No WebGL → poster fallback.
  try {
    const c = document.createElement("canvas");
    const gl =
      c.getContext("webgl2") ||
      c.getContext("webgl") ||
      c.getContext("experimental-webgl");
    if (!gl) return "none";
  } catch {
    return "none";
  }
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  const coarse =
    window.matchMedia?.("(pointer: coarse)")?.matches === true ||
    "ontouchstart" in window;
  const w = window.innerWidth;

  if (coarse || w < 768) {
    if (mem <= 3 || cores <= 4) return "low";
    return "mid";
  }
  if (mem <= 4 || cores <= 4) return "mid";
  return "high";
}

// Hydration-safe capability detection: the SSR/first-paint snapshot is "none"
// (matching the static markup), and the client snapshot resolves the real tier
// after mount via useSyncExternalStore — no setState-in-effect, no mismatch.
let cachedTier: Tier | null = null;
const subscribeNoop = () => () => {};
function getTierSnapshot(): Tier {
  if (cachedTier === null) cachedTier = detectTier();
  return cachedTier;
}
const getServerTier = (): Tier => "none";

function configForTier(tier: Tier): HeroSceneConfig {
  switch (tier) {
    case "high":
      return { count: 9000, maxDpr: 2, lineCount: 260, parallax: true };
    case "mid":
      return { count: 5000, maxDpr: 1.75, lineCount: 150, parallax: false };
    case "low":
      return { count: 2600, maxDpr: 1.5, lineCount: 80, parallax: false };
    default:
      return { count: 0, maxDpr: 1, lineCount: 0, parallax: false };
  }
}

export function HeroConstellation() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);

  const prefersReduced = useReducedMotion();
  const [sceneReady, setSceneReady] = useState(false);
  const [activeBeat, setActiveBeat] = useState(0);
  const [showScene, setShowScene] = useState(false);
  const [inView, setInView] = useState(true);

  // Post-hydration capability tier (SSR + first-hydration snapshot = "none",
  // so the server-rendered static fallback hydrates cleanly before the client
  // upgrades to the WebGL experience on capable devices).
  const tier = useSyncExternalStore(subscribeNoop, getTierSnapshot, getServerTier);

  const useWebGL = !prefersReduced && tier !== "none";
  const config = useMemo(() => configForTier(tier), [tier]);

  // Defer mounting the heavy scene until the browser is idle → protects LCP.
  useEffect(() => {
    if (!useWebGL) return;
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idle: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (w.requestIdleCallback) {
      idle = w.requestIdleCallback(() => setShowScene(true), { timeout: 1200 });
    } else {
      timer = setTimeout(() => setShowScene(true), 400);
    }
    return () => {
      if (idle !== undefined && w.cancelIdleCallback) w.cancelIdleCallback(idle);
      if (timer) clearTimeout(timer);
    };
  }, [useWebGL]);

  // ── Scroll → progress (rAF-throttled, ref-based, zero React churn) ────────
  useEffect(() => {
    if (!useWebGL) return;

    let ticking = false;
    const compute = () => {
      ticking = false;
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = el.offsetHeight - window.innerHeight;
      // progress 0 at top-aligned, 1 when the wrapper's bottom hits viewport.
      const scrolled = Math.min(Math.max(-rect.top, 0), Math.max(total, 1));
      const p = total > 0 ? scrolled / total : 0;
      progressRef.current = p;

      // Update the active narrative beat only on change.
      const idx = BEATS.findIndex((b) => p >= b.range[0] && p < b.range[1]);
      const next = idx === -1 ? BEATS.length - 1 : idx;
      setActiveBeat((prev) => (prev === next ? prev : next));
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      rafRef.current = requestAnimationFrame(compute);
    };
    compute();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [useWebGL]);

  // ── Pause the WebGL loop when the hero scrolls off-screen ─────────────────
  useEffect(() => {
    if (!useWebGL) return;
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => setInView(entries[0]?.isIntersecting ?? true),
      { threshold: 0 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [useWebGL]);

  // Also pause when the tab is hidden (battery / background throttling).
  useEffect(() => {
    if (!useWebGL) return;
    const onVis = () => setInView(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [useWebGL]);

  // ── Pointer parallax (desktop / high tier only) ───────────────────────────
  useEffect(() => {
    if (!useWebGL || !config.parallax) return;
    const onMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerRef.current.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [useWebGL, config.parallax]);

  const scrollToContent = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const target = el.offsetTop + el.offsetHeight + 4;
    window.scrollTo({ top: target, behavior: "smooth" });
  }, []);

  const beat = BEATS[activeBeat];

  // ── Static / reduced-motion / no-WebGL fallback ───────────────────────────
  if (!useWebGL) {
    return <HeroStaticFallback />;
  }

  return (
    <section
      ref={wrapRef}
      aria-label="کاریکسو — بازار آنلاین خدمات"
      className="relative w-full bg-bg"
      style={{ height: "360vh" }}
    >
      {/* Sticky cinematic stage */}
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden">
        {/* Ambient brand gradient backdrop (paints instantly, no layout shift) */}
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(120% 90% at 50% 15%, rgba(37,99,235,0.16), transparent 55%)," +
              "radial-gradient(90% 70% at 80% 90%, rgba(124,58,237,0.12), transparent 60%)," +
              "#050507",
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.5]"
          style={{
            backgroundImage:
              "radial-gradient(1px 1px at 20% 30%, rgba(255,255,255,0.35), transparent)," +
              "radial-gradient(1px 1px at 70% 60%, rgba(255,255,255,0.25), transparent)," +
              "radial-gradient(1px 1px at 40% 80%, rgba(255,255,255,0.2), transparent)",
          }}
        />

        {/* WebGL constellation */}
        {showScene && (
          <div className="absolute inset-0">
            <HeroConstellationScene
              config={config}
              progressRef={progressRef}
              pointerRef={pointerRef}
              active={inView}
              onReady={() => setSceneReady(true)}
            />
          </div>
        )}

        {/* Cinematic vignette + bottom fade into the next section */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse at center, transparent 42%, rgba(5,5,7,0.72) 100%)," +
              "linear-gradient(to top, #050507 2%, transparent 26%)",
          }}
        />

        {/* Brand pill */}
        <div className="pointer-events-none absolute left-0 right-0 top-5 z-20 mx-auto flex max-w-6xl items-center justify-center px-4 sm:top-7 sm:justify-start sm:px-8">
          <span className="pointer-events-auto rounded-full border border-accent/30 bg-zinc-950/70 px-3.5 py-1.5 text-xs font-bold text-accent-bright backdrop-blur-md">
            کاریکسو • بازار آنلاین خدمات ایران
          </span>
        </div>

        {/* ── Narrative + CTA overlay ─────────────────────────────────── */}
        <div className="absolute inset-0 z-20 mx-auto flex max-w-6xl flex-col justify-end px-4 pb-10 sm:px-8 sm:pb-14">
          <div className="grid grid-cols-1 items-end gap-4 sm:gap-6 lg:grid-cols-12">
            <div className="pointer-events-auto lg:col-span-8">
              <AnimatePresence mode="wait">
                <motion.div
                  key={beat.id}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                  className="relative overflow-hidden rounded-3xl border border-accent/25 bg-zinc-950/70 p-5 shadow-2xl shadow-black/60 backdrop-blur-xl sm:p-8"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-accent/10 blur-3xl"
                  />
                  <div className="mb-3 flex items-center gap-2">
                    <span className="rounded-lg bg-accent/15 p-1.5 text-accent-bright">
                      <beat.icon size={16} />
                    </span>
                    <span className="text-xs font-bold text-accent-bright">
                      {beat.tag}
                    </span>
                  </div>
                  <h1 className="mb-2.5 text-2xl font-black leading-tight tracking-tight text-white sm:text-4xl lg:text-5xl">
                    {beat.title}
                  </h1>
                  <p className="mb-5 max-w-xl text-sm leading-relaxed text-zinc-300 sm:mb-6 sm:text-base">
                    {beat.description}
                  </p>
                  <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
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
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Progress rail + scroll hint */}
            <div className="pointer-events-auto flex flex-col items-stretch gap-3 sm:items-end lg:col-span-4">
              <div className="hidden items-center justify-end gap-2 sm:flex">
                {BEATS.map((b, i) => (
                  <span
                    key={b.id}
                    aria-hidden="true"
                    className={`h-1.5 rounded-full transition-all duration-500 ${
                      i === activeBeat
                        ? "w-8 bg-accent-bright"
                        : i < activeBeat
                          ? "w-4 bg-accent/50"
                          : "w-4 bg-zinc-700"
                    }`}
                  />
                ))}
              </div>
              <button
                onClick={scrollToContent}
                className="group flex items-center justify-center gap-2 rounded-2xl border border-zinc-800/80 bg-zinc-900/70 px-4 py-3 text-xs text-zinc-300 backdrop-blur-md transition-all hover:text-white sm:justify-between"
              >
                <span>
                  {activeBeat >= BEATS.length - 1
                    ? "ورود به بخش‌های سایت"
                    : "برای ادامه، اسکرول کنید"}
                </span>
                <ChevronDown
                  size={14}
                  className="transition-transform group-hover:translate-y-0.5"
                />
              </button>
            </div>
          </div>
        </div>

        {/* Lightweight loading shimmer until the GL scene reports ready */}
        {useWebGL && !sceneReady && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 text-center">
            <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-2 border-accent/20 border-t-accent-bright" />
            <div className="text-xs font-medium text-zinc-500">
              در حال آماده‌سازی تجربه کاریکسو…
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// ─── Static poster fallback (reduced-motion / no-WebGL / SSR) ────────────────
function HeroStaticFallback() {
  return (
    <section
      aria-label="کاریکسو — بازار آنلاین خدمات"
      className="relative flex min-h-[92svh] w-full items-center overflow-hidden bg-bg"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 90% at 70% 20%, rgba(37,99,235,0.20), transparent 55%)," +
            "radial-gradient(90% 80% at 15% 90%, rgba(124,58,237,0.14), transparent 60%)," +
            "#050507",
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            "radial-gradient(1px 1px at 20% 30%, rgba(255,255,255,0.35), transparent)," +
            "radial-gradient(1px 1px at 70% 60%, rgba(255,255,255,0.25), transparent)," +
            "radial-gradient(1.5px 1.5px at 45% 80%, rgba(96,165,250,0.4), transparent)",
        }}
      />
      <div className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 px-4 py-16 sm:px-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <span className="mb-5 inline-block rounded-full border border-accent/30 bg-zinc-950/70 px-3.5 py-1.5 text-xs font-bold text-accent-bright backdrop-blur-md">
            کاریکسو • بازار آنلاین خدمات ایران
          </span>
          <h1 className="mb-4 text-3xl font-black leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
            هر کاری، متخصص خودش را دارد
          </h1>
          <p className="mb-7 max-w-xl text-base leading-relaxed text-zinc-300">
            بازار آنلاین خدمات ایران با بیش از ۱۰۰۰ متخصص احراز هویت‌شده در ۳۱
            استان — پرداخت محافظت‌شده و قابل پیگیری، قرارداد شفاف و ارتباط مستقیم
            و بی‌واسطه با متخصص.
          </p>
          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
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
                className="w-full rounded-2xl border-zinc-700 text-zinc-200 hover:bg-zinc-800/60 sm:w-auto"
              >
                ثبت رایگان پروژه
              </Button>
            </Link>
          </div>
        </div>
        <div className="hidden lg:col-span-5 lg:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/logo/karixo-logo.png"
            alt="کاریکسو"
            width={420}
            height={420}
            className="mx-auto h-auto w-full max-w-[380px] drop-shadow-[0_10px_60px_rgba(37,99,235,0.45)]"
          />
        </div>
      </div>
    </section>
  );
}

export default HeroConstellation;
