"use client";

// ─── KARIXO HERO — Aura Studio ──────────────────────────────────────────────
// A full-viewport editorial hero, rebuilt from scratch after the legacy
// WebGL scroll-fly-through (iglooRenderer + constellation) was retired.
//
// Design intent:
//   • Pure CSS/HTML — zero canvas, zero WebGL, zero heavy GPU resources.
//     The hero paints instantly on first frame and stays lightweight on
//     low-power/mobile devices.
//   • Cinematic background: layered aurora orbs + fine grid + grain, animated
//     with GPU-friendly transforms only.
//   • A layered product mockup (glass cards) floating with subtle motion and
//     pointer parallax — itself illustrative, explicitly labelled as sample.
//   • CSS-only entrance animations (opacity+translateY, pure CSS/HTML) —
//     content is never hidden for SSR/crawlers waiting on React hydration.
//   • Reduced motion: everything static, no particles, no parallax.

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ShieldCheck,
  Users,
  Sparkles,
  BadgeCheck,
  ChevronDown,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

// ── Grain texture (SVG feTurbulence, inline data URI — zero network cost) ──
const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.5'/></svg>\")";

function AuroraBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* Base */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(110% 80% at 74% -10%, rgba(37,99,235,0.28), transparent 62%)," +
            "radial-gradient(90% 70% at 8% 108%, rgba(124,58,237,0.22), transparent 62%)," +
            "linear-gradient(180deg, #06070c 0%, #080a12 55%, #050507 100%)",
        }}
      />
      {/* Aurora orbs — transform-only animation, cheap on any device */}
      <div className="aurora-orb absolute -top-[28%] right-[-14%] h-[64svh] w-[64svh] rounded-full bg-[radial-gradient(circle,rgba(37,99,235,0.42),transparent_64%)] blur-[90px] motion-reduce:animate-none" />
      <div className="aurora-orb-delayed absolute -bottom-[34%] left-[-18%] h-[70svh] w-[70svh] rounded-full bg-[radial-gradient(circle,rgba(14,165,233,0.30),transparent_66%)] blur-[110px] motion-reduce:animate-none" />
      <div className="aurora-orb-slower absolute left-[34%] top-[38%] h-[46svh] w-[46svh] rounded-full bg-[radial-gradient(circle,rgba(124,58,237,0.26),transparent_64%)] blur-[100px] motion-reduce:animate-none" />

      {/* Fine grid — fades with distance */}
      <div
        className="absolute inset-0 opacity-[0.55]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(148,163,184,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.07) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
          maskImage: "radial-gradient(ellipse 90% 70% at 50% 40%, black 40%, transparent 90%)",
          WebkitMaskImage: "radial-gradient(ellipse 90% 70% at 50% 40%, black 40%, transparent 90%)",
        }}
      />

      {/* Grain */}
      <div
        className="absolute inset-0 opacity-[0.05] mix-blend-screen"
        style={{ backgroundImage: GRAIN }}
      />

      {/* Floor fade into the next section */}
      <div
        className="absolute inset-x-0 bottom-0 h-40"
        style={{ background: "linear-gradient(to top, #050507 0%, transparent 100%)" }}
      />
    </div>
  );
}

// ── Product mockup (illustrative — explicitly labelled) ─────────────────────
function AvatarChip({ initial, tone }: { initial: string; tone: string }) {
  return (
    <span
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 text-[11px] font-bold text-white shadow-lg ${tone}`}
    >
      {initial}
    </span>
  );
}

function MockupCards() {
  return (
    <div className="relative mx-auto w-full max-w-md select-none">
      {/* Behind-stack depth */}
      <div
        aria-hidden="true"
        className="absolute -inset-3 -rotate-3 rounded-[2rem] border border-white/5 bg-white/[0.03]"
      />
      {/* Glow */}
      <div
        aria-hidden="true"
        className="absolute -inset-14 -z-10 rounded-full bg-[radial-gradient(circle_at_center,rgba(37,99,235,0.34),transparent_68%)] blur-3xl"
      />

      {/* Main glass card */}
      <div className="mockup-main relative rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.10] to-white/[0.03] p-5 shadow-[0_40px_80px_-24px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/15 px-3 py-1 text-[11px] font-bold text-accent-bright">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-bright opacity-80 motion-reduce:animate-none" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-accent-bright" />
            </span>
            درخواست جدید
          </span>
          <span className="text-[10px] font-medium text-zinc-500">نمونه</span>
        </div>

        <div className="mb-4 flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500/30 to-sky-500/20 text-accent-bright ring-1 ring-blue-400/20">
            <Sparkles size={20} />
          </span>
          <div>
            <p className="text-base font-bold leading-snug text-white sm:text-lg">تعمیر پکیج منازل</p>
            <p className="mt-1 text-xs text-zinc-400">شرق تهران • فاصله: ۲.۵ کیلومتر</p>
          </div>
        </div>

        <div className="border-t border-white/[0.06] pt-4">
          <div className="flex items-center gap-3">
            <span className="flex" dir="rtl" aria-hidden="true">
              <AvatarChip initial="ع" tone="bg-gradient-to-br from-blue-500 to-indigo-600 ring-2 ring-[#0a0a12]" />
              <span className="ms-[-10px]"><AvatarChip initial="م" tone="bg-gradient-to-br from-sky-400 to-cyan-600 ring-2 ring-[#0a0a12]" /></span>
              <span className="ms-[-10px]"><AvatarChip initial="ح" tone="bg-gradient-to-br from-violet-500 to-fuchsia-600 ring-2 ring-[#0a0a12]" /></span>
            </span>
            <span className="text-[11px] font-medium text-zinc-400">۳ کارشناس در حال بررسی</span>
          </div>
        </div>
      </div>

      {/* Floating verification chip — top left */}
      <div className="mockup-float-a absolute -start-3 top-6 flex items-center gap-2 rounded-2xl border border-emerald-400/25 bg-emerald-950/80 px-3.5 py-2.5 shadow-xl backdrop-blur-md sm:-start-7">
        <BadgeCheck size={18} className="text-emerald-400" />
        <div className="leading-tight">
          <p className="text-[10px] font-semibold text-emerald-300">احراز هویت‌شده</p>
          <p className="text-[9px] text-emerald-500/80">پروفایل رسمی</p>
        </div>
      </div>

      {/* Floating settlement chip — bottom right */}
      <div className="mockup-float-b absolute -bottom-5 end-4 flex items-center gap-2.5 rounded-2xl border border-sky-400/25 bg-zinc-950/85 px-4 py-3 shadow-xl backdrop-blur-md sm:-bottom-7 sm:end-0">
        <CheckCircle2 size={20} className="text-sky-400" />
        <div className="leading-tight">
          <p className="text-[10px] font-bold text-white">تسویه پس از تأیید کیفیت</p>
          <p className="text-[9px] text-zinc-500">وضعیت مالی قابل پیگیری</p>
        </div>
      </div>
    </div>
  );
}

export function Hero() {
  const reduce = useReducedMotion();
  const visualRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  // Pointer parallax on the product mockup — rAF-throttled and idle-stopped.
  // Only on fine pointers, never under reduced motion, fully cleaned up.
  useEffect(() => {
    if (reduce) return;
    const fine = window.matchMedia("(pointer: fine)").matches;
    if (!fine) return;

    let raf = 0;
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;

    const apply = () => {
      const dx = tx - cx;
      const dy = ty - cy;
      if (Math.abs(dx) < 0.35 && Math.abs(dy) < 0.35) {
        raf = 0;
        return;
      }
      cx += dx * 0.11;
      cy += dy * 0.11;
      const el = visualRef.current;
      if (el) el.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;
      raf = requestAnimationFrame(apply);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      tx = ((e.clientX - rect.left) / rect.width - 0.5) * 18;
      ty = ((e.clientY - rect.top) / rect.height - 0.5) * 14;
      if (!raf) raf = requestAnimationFrame(apply);
    };

    const section = sectionRef.current;
    const visual = visualRef.current;
    section?.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      section?.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
      if (visual) visual.style.transform = "";
    };
  }, [reduce]);

  return (
    <section
      ref={sectionRef}
      aria-label="کاریکسو — بازار آنلاین خدمات ایران"
      className="relative flex min-h-[100svh] w-full flex-col overflow-hidden bg-[#050507]"
    >
      <AuroraBackdrop />

      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 items-center px-5 sm:px-8 lg:px-12">
        <div className="grid w-full grid-cols-1 gap-12 py-24 md:py-28 lg:grid-cols-[1.02fr_0.98fr] lg:gap-16">
          {/* ── Content column ─────────────────────────────────────────── */}
          <div className="relative flex flex-col justify-center text-center lg:text-start">
            {/* Badge */}
            <div className="hero-in" style={{ animationDelay: "60ms" }}>
              <span className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-4 py-2 text-xs font-bold text-accent-bright backdrop-blur-md">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-bright opacity-70 motion-reduce:animate-none" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-accent-bright" />
                </span>
                بازار آنلاین خدمات ایران
              </span>
            </div>

            {/* Headline */}
            <h1
              className="hero-in mt-6 text-4xl font-black leading-[1.12] tracking-tight text-white sm:text-5xl lg:text-[3.6rem] xl:text-[4.2rem] lg:leading-[1.08]"
              style={{ animationDelay: "160ms" }}
            >
              هر کاری،
              <br />
              <span className="bg-gradient-to-l from-sky-300 via-accent-bright to-violet-400 bg-clip-text text-transparent">
                متخصص
              </span>{" "}
              خودش را دارد
            </h1>

            {/* Supporting copy */}
            <p
              className="hero-in mx-auto mt-6 max-w-xl text-base leading-relaxed text-zinc-300 sm:text-lg lg:mx-0"
              style={{ animationDelay: "280ms" }}
            >
              بازار آنلاین خدمات ایران؛ جایی که کارفرما و متخصص، مستقیم و بی‌واسطه
              به هم می‌رسند — خدمات، صلاحیت‌ها و وضعیت قابل پیگیری هر معامله را
              روی یک پلتفرم واحد ببینید.
            </p>

            {/* CTAs */}
            <div className="hero-in mx-auto mt-9 flex w-full max-w-xl flex-col items-stretch gap-3 sm:flex-row sm:items-center lg:mx-0" style={{ animationDelay: "400ms" }}>
              <Link href="/explore" className="block" aria-label="مشاهده بازار خدمات">
                <Button
                  size="lg"
                  className="cta-shine w-full rounded-2xl bg-accent px-7 font-bold text-white shadow-lg shadow-accent/30 transition-colors hover:bg-accent-hover sm:w-auto"
                >
                  مشاهده بازار خدمات
                  <ArrowLeft size={16} className="mr-1.5" />
                </Button>
              </Link>
              <Link href="/client/create-request" className="block" aria-label="ثبت رایگان پروژه">
                <Button
                  size="lg"
                  variant="outline"
                  className="w-full rounded-2xl border-zinc-600 text-zinc-100 backdrop-blur-md transition-colors hover:bg-zinc-800/60 sm:w-auto"
                >
                  ثبت رایگان پروژه
                </Button>
              </Link>
            </div>

            {/* Facts row */}
            <div
              className="hero-in mx-auto mt-11 flex flex-wrap items-center justify-center gap-x-9 gap-y-4 border-t border-zinc-700/50 pt-7 lg:mx-0 lg:justify-start"
              style={{ animationDelay: "520ms" }}
            >
              <span className="flex items-center gap-2.5">
                <span className="rounded-xl bg-accent/12 p-2 text-accent-bright">
                  <Users size={18} />
                </span>
                <span className="text-sm font-medium text-zinc-200">فهرست متخصصان فعال</span>
              </span>
              <span className="flex items-center gap-2.5">
                <span className="rounded-xl bg-accent/12 p-2 text-accent-bright">
                  <ShieldCheck size={18} />
                </span>
                <span className="text-sm font-medium text-zinc-200">احراز هویت‌شده</span>
              </span>
            </div>
          </div>

          {/* ── Visual column ─────────────────────────────────────────────── */}
          <div
            className="hero-visual relative flex items-center justify-center lg:justify-end"
            aria-hidden="true"
          >
            <div ref={visualRef} className="w-full max-w-md will-change-transform">
              <MockupCards />
            </div>
          </div>
        </div>
      </div>

      {/* Scroll cue — functional anchor to the featured section */}
      <div className="relative z-10 flex justify-center pb-6 motion-reduce:hidden">
        <a
          href="#home-featured-specialists"
          className="group inline-flex items-center gap-2 rounded-full border border-zinc-700/70 bg-zinc-950/60 px-4 py-2 text-[11px] font-medium text-zinc-400 backdrop-blur-md transition-colors hover:border-accent/40 hover:text-accent-bright"
        >
          آشنایی بیشتر با بازار خدمات
          <ChevronDown size={13} className="animate-bounce motion-reduce:animate-none transition-transform group-hover:translate-y-0.5" />
        </a>
      </div>
    </section>
  );
}

export default Hero;
