"use client";

// ─── KARIXO HERO — igloo.inc-style scroll-driven cinematic ──────────────────
// A tall (multi-viewport) section: the 3D canvas is pinned (sticky) and fills
// the screen while the user scrolls THROUGH it, flying the camera from a wide
// establishing shot down into the glowing platform core. Narrative "beats"
// cross-fade in sync with the flight. Text/CTAs are real HTML (crisp, a11y,
// SEO). Falls back to a static poster for SSR / reduced-motion / no-WebGL.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  motion,
  useReducedMotion,
  useScroll,
  useMotionValueEvent,
  type Variants,
} from "framer-motion";
import {
  ArrowLeft,
  ShieldCheck,
  Users,
  Network,
  Store,
  BriefcaseBusiness as HeroIcon,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { HeroRenderer } from "./heroIgloo/iglooRenderer";

const EASE = [0.16, 1, 0.3, 1] as const;

// ── Narrative beats, mapped to normalized scroll ranges (igloo cadence). ────
const BEATS = [
  {
    id: "intro",
    range: [0.0, 0.24] as const,
    icon: HeroIcon,
    tag: "کاریکسو • بازار آنلاین خدمات ایران",
    title: "هر کاری، متخصص خودش را دارد",
    desc: "جایی که کارفرما و متخصص، مستقیم و بی‌واسطه به هم می‌رسند.",
  },
  {
    id: "network",
    range: [0.26, 0.5] as const,
    icon: Network,
    tag: "شبکه متخصصان",
    title: "متخصصان احراز هویت‌شده",
    desc: "پروفایل‌های در دسترس را بررسی کنید و پیش از انتخاب، سوابق و جزئیات ثبت‌شده را ببینید.",
  },
  {
    id: "trust",
    range: [0.52, 0.76] as const,
    icon: ShieldCheck,
    tag: "شفافیت مالی",
    title: "وضعیت مالی معامله قابل پیگیری است",
    desc: "جزئیات پرداخت، کارمزد و تسویه در مسیرهای ثبت‌شده نمایش داده می‌شود؛ کاریکسو مالک وجوه نیست.",
  },
  {
    id: "market",
    range: [0.78, 1.0] as const,
    icon: Store,
    tag: "بازار خدمات",
    title: "از تاسیسات و ساختمان تا دیجیتال و زیبایی",
    desc: "سریع، شفاف و مطمئن سفارش بده — یا به‌عنوان متخصص، کار را در سراسر کشور پیدا کن.",
  },
] as const;

const heading: Variants = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } },
  exit: { opacity: 0, y: -18, transition: { duration: 0.4, ease: EASE } },
};

// ── Static poster (SSR / reduced-motion / no-WebGL). ────────────────────────
function Poster() {
  return (
    <>
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(130% 100% at 72% 12%, rgba(37,99,235,0.30), transparent 55%)," +
            "radial-gradient(100% 90% at 10% 100%, rgba(124,58,237,0.20), transparent 60%)," +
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
        <div className="relative h-[380px] w-[380px]">
          <div
            className="absolute inset-0 rounded-full"
            style={{
              background:
                "radial-gradient(circle, rgba(37,99,235,0.30) 0%, rgba(37,99,235,0.13) 38%, transparent 72%)",
            }}
          />
          <picture>
            <source media="(min-width: 1024px)" srcSet="/landing/hero-poster-logo.webp" />
            {/* The desktop poster is pre-sized; below lg use the CSS gradient only. */}
            <img
              src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
              alt="کاریکسو" width={380} height={380} decoding="async"
              className="relative h-full w-full object-contain drop-shadow-[0_10px_60px_rgba(37,99,235,0.45)]"
            />
          </picture>
        </div>
      </div>
    </>
  );
}

/** Initial tier is stable for one visit to the canvas. Adjust pixels, not geometry. */
function initialGpuQuality(): number {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  if (nav.connection?.saveData || /^(slow-)?2g$/.test(nav.connection?.effectiveType ?? "") ||
      typeof WebGL2RenderingContext === "undefined") return 0;
  if ((nav.hardwareConcurrency || 4) <= 2 || (nav.deviceMemory ?? 4) <= 2) return 0.35;
  if (window.innerWidth < 640 || (nav.hardwareConcurrency || 4) <= 4 || (nav.deviceMemory ?? 8) <= 4) return 0.65;
  return 1;
}

export function HeroIgloo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const sceneHost = useRef<HTMLDivElement>(null);
  const renderer = useRef<HeroRenderer | null>(null);
  const progress = useRef(0);
  const activeRef = useRef(0);
  const [active, setActive] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const track = rootRef.current;
    const host = sceneHost.current;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!track || !host || typeof IntersectionObserver === "undefined" || !initialGpuQuality()) return;
    let canvas: HTMLCanvasElement | undefined;
    let visible = false;
    let closed = false;
    let failed = false;
    let loading = false;
    let scheduled: number | undefined;
    let idle = false;
    const clear = () => {
      if (scheduled !== undefined) {
        if (idle) window.cancelIdleCallback(scheduled);
        else window.clearTimeout(scheduled);
        scheduled = undefined;
      }
    };
    const release = () => {
      clear();
      renderer.current?.dispose();
      renderer.current = null;
      canvas?.remove();
      canvas = undefined;
      setSceneReady(false);
    };
    const eligible = () => visible && !closed && !failed && !media.matches && document.visibilityState !== "hidden";
    async function start() {
      scheduled = undefined;
      if (!eligible()) return;
      loading = true;
      try {
        const { mountIgloo } = await import("./heroIgloo/iglooRenderer");
        if (!eligible()) return;
        // A canvas cannot be reused after its WebGL context is explicitly lost.
        canvas = document.createElement("canvas");
        canvas.className = "block h-full w-full";
        host!.append(canvas);
        renderer.current = mountIgloo(canvas, {
          quality: initialGpuQuality(), initialProgress: progress.current,
          onReady: () => { if (eligible()) setSceneReady(true); },
          onFailure: () => { failed = true; release(); },
        });
      } catch { failed = true; release(); }
      finally { loading = false; }
    }
    function queue() {
      if (document.readyState !== "complete" || !eligible() || renderer.current || loading || scheduled !== undefined) return;
      idle = typeof window.requestIdleCallback === "function";
      scheduled = idle ? window.requestIdleCallback(() => void start(), { timeout: 1500 }) : window.setTimeout(() => void start(), 180);
    }
    const visibility = () => {
      if (document.visibilityState === "hidden") clear();
      else queue();
    };
    const motion = () => { if (media.matches) release(); else queue(); };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio > 0;
      if (visible) queue();
      else release();
    });
    observer.observe(track);
    window.addEventListener("load", queue);
    document.addEventListener("visibilitychange", visibility);
    media.addEventListener("change", motion);
    return () => {
      closed = true;
      clear();
      observer.disconnect();
      window.removeEventListener("load", queue);
      document.removeEventListener("visibilitychange", visibility);
      media.removeEventListener("change", motion);
      renderer.current?.dispose();
      renderer.current = null;
      canvas?.remove();
    };
  }, []);

  // Motion values move the camera without React commits; only narrative
  // boundary crossings change the React state.
  const { scrollYProgress } = useScroll({ target: rootRef, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (p) => {
    if (!Number.isFinite(p)) return;
    progress.current = p;
    renderer.current?.seek(p);
    const idx = p >= BEATS[3].range[0] ? 3 : p >= BEATS[2].range[0] ? 2 : p >= BEATS[1].range[0] ? 1 : 0;
    if (idx !== activeRef.current) { activeRef.current = idx; setActive(idx); }
  });

  const beat = BEATS[reduce ? 0 : active];

  return (
    // Tall scroll track — 360vh gives the fly-through room to breathe.
    <div ref={rootRef} className="relative h-[360vh] w-full motion-reduce:h-auto">
      {/* Pinned cinematic stage */}
      <section
        aria-label="کاریکسو — بازار آنلاین خدمات ایران"
        className="sticky top-0 flex h-[100svh] w-full items-center justify-center overflow-hidden bg-[#050507]"
      >
        {/* Background: 3D canvas or poster */}
        <div className="absolute inset-0 z-0">
          <Poster />
          <div
            ref={sceneHost}
            aria-hidden="true"
            data-hero-renderer={sceneReady ? "ready" : "poster"}
            className={`pointer-events-none absolute inset-0 block h-full w-full transition-opacity duration-700 ${sceneReady ? "opacity-100" : "opacity-0"}`}
          />
        </div>

        {/* Cinematic vignette + legibility gradient */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background:
              "radial-gradient(120% 120% at 28% 46%, transparent 38%, rgba(5,5,7,0.6) 100%)," +
              "linear-gradient(to top, #050507 3%, transparent 42%)",
          }}
        />

        {/* ── Narrative overlay (cross-fading beats) ─────────────────────── */}
        <div className="relative z-20 mx-auto flex h-full w-full max-w-6xl flex-col justify-center px-4 sm:px-8">
          <div className="max-w-2xl">
            <motion.div
              key={beat.id}
              variants={heading}
              initial={beat.id === "intro" || reduce ? false : "hidden"}
              animate="show"
              exit="exit"
            >
              <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-accent/30 bg-zinc-950/60 px-3.5 py-1.5 text-xs font-bold text-accent-bright backdrop-blur-md">
                <beat.icon size={13} />
                {beat.tag}
              </span>
              <h1 className="mb-4 text-3xl font-black leading-tight tracking-tight text-white drop-shadow-[0_2px_24px_rgba(0,0,0,0.65)] sm:text-5xl lg:text-6xl">
                {beat.title}
              </h1>
              <p className="mb-7 max-w-xl text-base leading-relaxed text-zinc-200/90 drop-shadow-[0_1px_14px_rgba(0,0,0,0.75)] sm:text-lg">
                {beat.desc}
              </p>
            </motion.div>

            {/* Persistent CTAs (don't flicker with beats) */}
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
                  className="w-full rounded-2xl border-zinc-600 text-zinc-100 backdrop-blur-md hover:bg-zinc-800/60 sm:w-auto"
                >
                  ثبت رایگان پروژه
                </Button>
              </Link>
            </div>

            {/* Product facts, without unsupported marketing metrics */}
            <div className="mt-9 flex flex-wrap gap-x-8 gap-y-4 border-t border-zinc-700/50 pt-6">
              {[
                { icon: Users, label: "فهرست متخصصان فعال و احراز هویت‌شده" },
                { icon: ShieldCheck, label: "جزئیات مالی قابل پیگیری" },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-2.5">
                  <span className="rounded-xl bg-accent/12 p-2 text-accent-bright backdrop-blur-sm">
                    <item.icon size={18} />
                  </span>
                  <span className="text-sm font-medium text-zinc-200">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Progress rail + scroll hint */}
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-20 flex flex-col items-center gap-3 motion-reduce:hidden">
          <div className="flex items-center gap-1.5">
            {BEATS.map((b, i) => (
              <span
                key={b.id}
                aria-hidden="true"
                className={`h-1.5 rounded-full transition-all duration-500 ${
                  i === active
                    ? "w-8 bg-accent-bright"
                    : i < active
                      ? "w-4 bg-accent/50"
                      : "w-4 bg-zinc-700"
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
            <span>
              {active >= BEATS.length - 1
                ? "ورود به بخش‌های سایت"
                : "برای پرواز در شبکه، اسکرول کنید"}
            </span>
            <ChevronDown size={13} className={reduce ? "" : "animate-bounce"} />
          </div>
        </div>
      </section>
    </div>
  );
}

export default HeroIgloo;
