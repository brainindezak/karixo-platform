"use client";

// ─── KARIXO HERO — igloo.inc-style scroll-driven cinematic ──────────────────
// A tall (multi-viewport) section: the 3D canvas is pinned (sticky) and fills
// the screen while the user scrolls THROUGH it, flying the camera from a wide
// establishing shot down into the glowing platform core. Narrative "beats"
// cross-fade in sync with the flight. Text/CTAs are real HTML (crisp, a11y,
// SEO). Falls back to a static poster for SSR / reduced-motion / no-WebGL.

import { useEffect, useRef, useState, type ComponentType } from "react";
import Link from "next/link";
import Image from "next/image";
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
import { hasWebGL } from "./heroCinematic/webgl";
import { scrollBus, progressBus, clamp01 } from "./heroIgloo/scrollBus";

type IglooSceneProps = { initialQuality: number; onReady?: () => void };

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
    title: "بیش از ۱۰۰۰ متخصص احراز هویت‌شده",
    desc: "در ۳۱ استان کشور — با سوابق کاری، امتیاز واقعی و نمونه‌کار قابل مقایسه پیش از انتخاب.",
  },
  {
    id: "trust",
    range: [0.52, 0.76] as const,
    icon: ShieldCheck,
    tag: "پرداخت مطمئن",
    title: "پرداخت محافظت‌شده و قابل پیگیری",
    desc: "پرداخت، کارمزد و تسویه هر معامله شفاف ثبت می‌شود؛ کاریکسو مالک وجوه شما نیست.",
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
          <Image
            src="/brand/logo/karixo-logo.webp"
            alt="کاریکسو"
            width={380}
            height={380}
            priority
            className="relative h-full w-full object-contain drop-shadow-[0_10px_60px_rgba(37,99,235,0.45)]"
          />
        </div>
      </div>
    </>
  );
}

/** Start conservatively from actual device signals, then let the FPS governor tune. */
function initialGpuQuality(): number {
  const nav = navigator as Navigator & {
    hardwareConcurrency?: number;
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (nav.connection?.saveData) return 0;
  if (
    (nav.hardwareConcurrency ?? 4) <= 2 ||
    (nav.deviceMemory ?? 4) <= 2
  ) {
    return 0.4;
  }
  if (
    window.innerWidth < 640 ||
    (nav.hardwareConcurrency ?? 4) <= 4 ||
    (nav.deviceMemory ?? 4) <= 4
  ) {
    return 0.7;
  }
  return 1;
}

export function HeroIgloo() {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  const [sceneReady, setSceneReady] = useState(false);
  const [active, setActive] = useState(0);
  const [Scene, setScene] = useState<ComponentType<IglooSceneProps> | null>(null);
  const [gpuQuality, setGpuQuality] = useState(1);

  useEffect(() => {
    // A route remount can happen after the user previously scrolled through the
    // page; start this new hero at its opening camera beat, not stale progress.
    scrollBus.current = 0;
    progressBus.current = 0;
  }, []);

  // Capability probing can create a GPU context and is deliberately postponed
  // until idle, so it cannot compete with the text, search, or first paint.
  useEffect(() => {
    if (reduce) return;

    let cancelled = false;
    let idleId: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const idleWindow = window;
    const detect = async () => {
      if (cancelled) return;
      const quality = initialGpuQuality();
      if (quality === 0 || !hasWebGL()) return;
      try {
        // The renderer/model/Three.js graph is a true async chunk. Unlike
        // next/dynamic at module scope, this does not preload it with the page.
        const sceneModule = await import("./heroIgloo/IglooScene");
        if (cancelled) return;
        setGpuQuality(quality);
        setScene(() => sceneModule.default);
      } catch {
        // Keep the SSR poster if the chunk is unavailable or the device refuses it.
      }
    };

    if (typeof idleWindow.requestIdleCallback === "function") {
      idleId = idleWindow.requestIdleCallback(detect, { timeout: 1200 });
    } else {
      timer = setTimeout(detect, 300);
    }

    return () => {
      cancelled = true;
      if (idleId !== null) idleWindow.cancelIdleCallback?.(idleId);
      if (timer) clearTimeout(timer);
    };
  }, [reduce]);

  const use3D = Scene !== null && !reduce;

  // Scroll progress across the whole tall section → the R3F scroll bus.
  const { scrollYProgress } = useScroll({
    target: rootRef,
    offset: ["start start", "end end"],
  });

  useMotionValueEvent(scrollYProgress, "change", (p) => {
    scrollBus.current = clamp01(p);
    // Pick the active narrative beat.
    let idx = 0;
    for (let i = 0; i < BEATS.length; i++) {
      if (p >= BEATS[i].range[0]) idx = i;
    }
    setActive((prev) => (prev === idx ? prev : idx));
  });

  // Unmount the canvas when the section is fully off-screen (free the GPU).
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (!entry.isIntersecting) setSceneReady(false);
      },
      { rootMargin: "300px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const showCanvas = use3D && inView;
  const beat = BEATS[active];

  return (
    // Tall scroll track — 360vh gives the fly-through room to breathe.
    <div ref={rootRef} className="relative w-full" style={{ height: "360vh" }}>
      {/* Pinned cinematic stage */}
      <section
        aria-label="کاریکسو — بازار آنلاین خدمات ایران"
        className="sticky top-0 flex h-[100svh] w-full items-center justify-center overflow-hidden bg-[#050507]"
      >
        {/* Background: 3D canvas or poster */}
        <div className="absolute inset-0 z-0">
          {showCanvas ? (
            <div
              className={`absolute inset-0 transition-opacity duration-[1200ms] ${
                sceneReady ? "opacity-100" : "opacity-0"
              }`}
            >
              {Scene ? (
                <Scene
                  initialQuality={gpuQuality}
                  onReady={() => setSceneReady(true)}
                />
              ) : null}
            </div>
          ) : null}
          {(!showCanvas || !sceneReady) && <Poster />}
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
              initial="hidden"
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

            {/* Trust stats */}
            <div className="mt-9 flex flex-wrap gap-x-8 gap-y-4 border-t border-zinc-700/50 pt-6">
              {[
                { icon: Users, value: "۱۰۰۰+", label: "متخصص احراز هویت‌شده" },
                { icon: ShieldCheck, value: "۱۰۰٪", label: "پرداخت محافظت‌شده" },
              ].map((s) => (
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
            </div>
          </div>
        </div>

        {/* Progress rail + scroll hint */}
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-20 flex flex-col items-center gap-3">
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
