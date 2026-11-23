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
//   • The official brand mark (KarixoLogo) floating in a light frosted-glass
//     panel with a sheen sweep + mirrored reflection, subtle float motion and
//     pointer parallax — no fake product sample, no invented stats.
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
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { KarixoLogo, KARIXO_LOGO_SRC } from "@/components/ui/KarixoLogo";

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

// ── Official brand mark inside a light frosted-glass panel ────────────────
function BrandGlassLockup() {
  return (
    <figure className="relative mx-auto w-full max-w-[330px] select-none sm:max-w-[380px]">
      {/* Glow halo behind the glass */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-14 -z-10 rounded-full bg-[radial-gradient(circle_at_50%_42%,rgba(37,99,235,0.38),transparent_66%)] blur-3xl"
      />

      {/* Frosted-glass panel */}
      <div className="logo-glass relative overflow-hidden rounded-[2rem] border border-white/15 bg-gradient-to-br from-white/[0.16] via-white/[0.07] to-white/[0.02] shadow-[0_48px_100px_-32px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
        {/* Hairline top highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-l from-transparent via-white/70 to-transparent"
        />
        {/* Glass sheen sweeping across periodically */}
        <div
          aria-hidden="true"
          className="logo-sheen pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/[0.14] to-transparent"
        />

        <div className="relative px-7 py-10 sm:px-10 sm:py-12">
          <KarixoLogo
            size={172}
            withWordmark
            stacked
            showTagline
            priority
            className="mx-auto"
          />
        </div>
      </div>

      {/* Mirrored reflection, faded and blurred */}
      <div aria-hidden="true" className="logo-reflection pointer-events-none relative mx-auto -mt-2 h-[52px] w-[208px] overflow-hidden sm:w-[228px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={KARIXO_LOGO_SRC}
          alt=""
          aria-hidden="true"
          width={208}
          height={52}
          className="logo-reflection-img mx-auto h-[192px] w-[192px] -scale-y-100 opacity-[0.28] blur-[3px]"
        />
      </div>
    </figure>
  );
}

export function Hero() {
  const reduce = useReducedMotion();
  const visualRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  // Pointer parallax on the brand lockup — rAF-throttled and idle-stopped.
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
          >
            <div ref={visualRef} className="w-full max-w-md will-change-transform">
              <BrandGlassLockup />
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
