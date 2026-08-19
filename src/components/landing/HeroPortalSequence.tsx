"use client";

import React, { useEffect, useRef, useState, useCallback, useSyncExternalStore } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  ChevronDown,
  ShieldCheck,
  Zap,
  Layers,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

const FRAME_PATHS = [
  "/landing/frames/m1.webp",
  "/landing/frames/m2.webp",
  "/landing/frames/m3.webp",
  "/landing/frames/m4.webp",
  "/landing/frames/m5.webp",
  "/landing/frames/m6.webp",
  "/landing/frames/m7.webp",
  "/landing/frames/m8.webp",
  "/landing/frames/m9.webp",
  "/landing/frames/m10.webp",
];

const MILESTONES = [
  {
    range: [0, 0.25],
    tag: "آغاز مسیر",
    title: "ورود به پورتال تخصصی کاریکسو",
    description: "فضایی مدرن و امن برای ارتباط مستقیم کارفرمایان با ماهرترین متخصصان سراسر کشور.",
    icon: Sparkles,
  },
  {
    range: [0.25, 0.50],
    tag: "متخصصان برتر",
    title: "بیش از ۱۰۰۰+ متخصص احراز هویت شده",
    description: "سوابق کاری، امتیازهای واقعی و نمونه‌کارها را پیش از انتخاب مقایسه کنید.",
    icon: Layers,
  },
  {
    range: [0.50, 0.75],
    tag: "امنیت مالی ۱۰۰٪",
    title: "پرداخت امن در صندوق امانت کاریکسو",
    description: "مبلغ پروژه تا زمان رضایت کامل از کیفیت کار، در حساب امانت محفوظ و تضمین‌شده می‌ماند.",
    icon: ShieldCheck,
  },
  {
    range: [0.75, 1.0],
    tag: "کاریکسو",
    title: "هر کاری، متخصص خودش را دارد",
    description: "از خدمات فنی و تاسیساتی تا پروژه‌های ساختمانی و دیجیتال؛ همه‌چیز سریع، شفاف و مطمئن.",
    icon: Zap,
  },
];

// Atmospheric floating depth particles
const PARTICLES = Array.from({ length: 32 }, (_, i) => ({
  x: (i * 37) % 100,
  y: (i * 53) % 100,
  z: ((i * 19) % 80) / 100 + 0.2,
  size: ((i * 11) % 3) + 1.2,
  opacity: ((i * 13) % 40) / 100 + 0.15,
}));

/** True on touch/coarse-pointer devices (phones & tablets). */
function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "ontouchstart" in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia?.("(pointer: coarse)").matches === true
  );
}

/** Pointer type has no external store — subscribe is a stable no-op. */
const subscribeToPointerType = () => () => {};

// ─── Image fit math (exported for tests) ─────────────────────────────────
// Pure, dependency-free mirrors of CSS `object-fit`. The mobile fix relies on
// contain semantics inside a 16:9 stage: the whole frame is always visible.

export interface ImageFitMetrics {
  drawWidth: number;
  drawHeight: number;
  offsetX: number;
  offsetY: number;
}

/** object-fit: contain — entire image visible, letterboxed, centered. */
export function computeContainFit(
  imgW: number,
  imgH: number,
  viewW: number,
  viewH: number
): ImageFitMetrics {
  if (!imgW || !imgH || !viewW || !viewH) {
    return { drawWidth: 0, drawHeight: 0, offsetX: 0, offsetY: 0 };
  }

  const imgRatio = imgW / imgH;
  const viewRatio = viewW / viewH;

  if (viewRatio > imgRatio) {
    const drawH = viewH;
    const drawW = viewH * imgRatio;
    return {
      drawWidth: drawW,
      drawHeight: drawH,
      offsetX: (viewW - drawW) / 2,
      offsetY: 0,
    };
  }

  const drawW = viewW;
  const drawH = viewW / imgRatio;
  return {
    drawWidth: drawW,
    drawHeight: drawH,
    offsetX: 0,
    offsetY: (viewH - drawH) / 2,
  };
}

/** object-fit: cover — fills the view, cropping the overflowing axis. */
export function computeCoverFit(
  imgW: number,
  imgH: number,
  viewW: number,
  viewH: number
): ImageFitMetrics {
  if (!imgW || !imgH || !viewW || !viewH) {
    return { drawWidth: 0, drawHeight: 0, offsetX: 0, offsetY: 0 };
  }

  const imgRatio = imgW / imgH;
  const viewRatio = viewW / viewH;

  if (viewRatio > imgRatio) {
    const drawW = viewW;
    const drawH = viewW / imgRatio;
    return {
      drawWidth: drawW,
      drawHeight: drawH,
      offsetX: 0,
      offsetY: (viewH - drawH) / 2,
    };
  }

  const drawH = viewH;
  const drawW = viewH * imgRatio;
  return {
    drawWidth: drawW,
    drawHeight: drawH,
    offsetX: (viewW - drawW) / 2,
    offsetY: 0,
  };
}

export function HeroPortalSequence() {
  const heroRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [images, setImages] = useState<HTMLImageElement[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadPercent, setLoadPercent] = useState(0);

  const targetProgressRef = useRef(0);
  const currentProgressRef = useRef(0);
  const [displayProgress, setDisplayProgress] = useState(0);
  const [isFinished, setIsFinished] = useState(false);

  // Touch devices never get the desktop scroll-jack: instead the sequence
  // auto-plays once loaded and the page scrolls natively (no lock, no jank).
  //
  // Hydration-safe device detection via useSyncExternalStore: the server
  // snapshot is `false` (matching the SSR layout) and the client snapshot
  // reflects the real pointer type, so phones swap to the mobile layout right
  // after mount with no hydration mismatch. The frame-loading overlay covers
  // the brief moment before the mobile layout settles.
  const isTouch = useSyncExternalStore(
    subscribeToPointerType,
    isTouchDevice,
    () => false
  );

  // Preload all 10 frames into memory
  useEffect(() => {
    let isMounted = true;
    const loadedImages: HTMLImageElement[] = new Array(FRAME_PATHS.length);
    let count = 0;

    FRAME_PATHS.forEach((src, idx) => {
      const img = new Image();
      img.src = src;
      img.onload = () => {
        if (!isMounted) return;
        loadedImages[idx] = img;
        count++;
        setLoadPercent(Math.round((count / FRAME_PATHS.length) * 100));
        if (count === FRAME_PATHS.length) {
          setImages(loadedImages);
          setIsLoaded(true);
        }
      };
      img.onerror = () => {
        if (!isMounted) return;
        img.src = src.replace(".webp", ".png");
        img.onload = () => {
          if (!isMounted) return;
          loadedImages[idx] = img;
          count++;
          setLoadPercent(Math.round((count / FRAME_PATHS.length) * 100));
          if (count === FRAME_PATHS.length) {
            setImages(loadedImages);
            setIsLoaded(true);
          }
        };
      };
    });

    return () => {
      isMounted = false;
    };
  }, []);

  // Smoothstep easing helper for fluid S-curve blending
  const smoothstep = (t: number) => t * t * (3 - 2 * t);

  // Cinematic canvas drawing routine with Camera Dolly Zoom and Light Atmospheric Depth
  const drawCanvas = useCallback(
    (progress: number) => {
      const canvas = canvasRef.current;
      if (!canvas || images.length === 0) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr =
        typeof window !== "undefined"
          ? Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2)
          : 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const maxIdx = images.length - 1;
      const exactPos = Math.max(0, Math.min(progress * maxIdx, maxIdx));
      const baseIdx = Math.floor(exactPos);
      const nextIdx = Math.min(baseIdx + 1, maxIdx);
      const rawBlend = exactPos - baseIdx;
      const blend = smoothstep(rawBlend);

      const baseImg = images[baseIdx] || images[0];
      const nextImg = images[nextIdx] || baseImg;

      // Draw a frame with the correct fit semantics:
      //   - Desktop (full-bleed viewport stage): object-cover with the subtle
      //     cinematic dolly zoom.
      //   - Touch (16:9 stage that matches the frame aspect ratio):
      //     object-contain so the WHOLE frame is always visible — never
      //     cropped, never over-zoomed. This is what previously made the
      //     mobile hero look blown-up and misaligned: cover-fit of a 16:9
      //     frame inside a tall portrait viewport cropped ~75% of the image.
      const drawImageFitted = (img: HTMLImageElement, alpha: number, scaleMultiplier: number) => {
        if (!img || alpha <= 0.001) return;
        ctx.globalAlpha = alpha;

        const base = isTouch
          ? computeContainFit(img.width, img.height, width, height)
          : computeCoverFit(img.width, img.height, width, height);

        const drawW = base.drawWidth * scaleMultiplier;
        const drawH = base.drawHeight * scaleMultiplier;
        const offX = (width - drawW) / 2;
        const offY = (height - drawH) / 2;

        ctx.drawImage(img, offX, offY, drawW, drawH);
      };

      // Desktop keeps the dolly zoom (1.00 -> 1.04 / 1.045 -> 1.00) for the
      // seamless spatial continuation. Touch pins the scale to exactly 1 so
      // the contain-fit frame is never enlarged or clipped.
      const baseScale = isTouch ? 1 : 1.0 + blend * 0.045;
      const nextScale = isTouch ? 1 : 1.045 - (1 - blend) * 0.045;

      drawImageFitted(baseImg, 1 - blend, baseScale);

      if (blend > 0.001 && baseIdx !== nextIdx) {
        drawImageFitted(nextImg, blend, nextScale);
      }

      // Draw atmospheric 3D motion particles for organic spatial depth.
      // On touch devices we halve the count and skip the (expensive) canvas
      // shadow-blur pass to keep the animation smooth at 60fps.
      const particleSet = isTouch ? PARTICLES.slice(0, 16) : PARTICLES;
      const globalDrift = progress * 150;
      for (let i = 0; i < particleSet.length; i++) {
        const p = particleSet[i];
        const particleY = (p.y * height) / 100 - (globalDrift * p.z) % height;
        const wrappedY = particleY < 0 ? particleY + height : particleY;
        const particleX = (p.x * width) / 100 + Math.sin(progress * 4 + p.z * 10) * 15;

        ctx.beginPath();
        ctx.arc(particleX, wrappedY, p.size * (0.8 + p.z * 0.5), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(147, 197, 253, ${p.opacity * (0.4 + blend * 0.6)})`;
        if (!isTouch) {
          ctx.shadowColor = "#60a5fa";
          ctx.shadowBlur = 8;
        }
        ctx.fill();
        if (!isTouch) ctx.shadowBlur = 0;
      }

      // Subtle center light sweep during frame shifts
      if (blend > 0.1 && blend < 0.9) {
        const sweepAlpha = Math.sin(blend * Math.PI) * 0.12;
        const grad = ctx.createRadialGradient(width / 2, height / 2, 20, width / 2, height / 2, width * 0.6);
        grad.addColorStop(0, `rgba(96, 165, 250, ${sweepAlpha})`);
        grad.addColorStop(1, "rgba(5, 5, 7, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      ctx.restore();
    },
    [images, isTouch]
  );

  // RAF loop for ultra-smooth 120fps progress interpolation (Sub-frame interpolation)
  useEffect(() => {
    if (!isLoaded) return;

    let animId: number;

    const loop = () => {
      const diff = targetProgressRef.current - currentProgressRef.current;
      if (Math.abs(diff) > 0.0001) {
        // High-precision lerp for cinematic motion feel
        currentProgressRef.current += diff * 0.085;
        setDisplayProgress(currentProgressRef.current);
        drawCanvas(currentProgressRef.current);

        if (currentProgressRef.current >= 0.985) {
          setIsFinished(true);
        } else {
          setIsFinished(false);
        }
      }
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    drawCanvas(0);

    return () => cancelAnimationFrame(animId);
  }, [isLoaded, drawCanvas]);

  // Auto-play the sequence on touch devices once the frames are ready, so the
  // cinematic intro still happens but never blocks native scrolling.
  useEffect(() => {
    if (!isLoaded || !isTouch) return;

    let rafId: number;
    const startTime = performance.now();
    const DURATION_MS = 2800;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / DURATION_MS);
      targetProgressRef.current = t;
      if (t >= 1) {
        setIsFinished(true);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isLoaded, isTouch]);

  // Master Wheel & Scroll Intercept Lock — desktop (fine-pointer) only. Touch
  // devices rely on native scrolling; intercepting `touchmove` here is what
  // made the hero feel broken on mobile and, via `preventDefault`, could lock
  // the page when scrolling toward the Escrow / Estimator sections.
  useEffect(() => {
    if (isTouch) return;

    if (window.__lenis && targetProgressRef.current < 0.99) {
      window.__lenis.stop();
    }

    const handleWheel = (e: WheelEvent) => {
      const scrollY = window.scrollY || window.pageYOffset;
      const isAtTop = scrollY <= 15;

      if (e.deltaY > 0) {
        if (isAtTop && targetProgressRef.current < 0.999) {
          e.preventDefault();
          e.stopPropagation();

          if (window.__lenis) window.__lenis.stop();

          targetProgressRef.current = Math.min(
            1,
            targetProgressRef.current + Math.abs(e.deltaY) * 0.0012
          );

          if (targetProgressRef.current >= 0.999) {
            targetProgressRef.current = 1;
            setIsFinished(true);
            setTimeout(() => {
              if (window.__lenis) window.__lenis.start();
            }, 100);
          }
        } else if (isAtTop && targetProgressRef.current >= 0.999) {
          if (window.__lenis) window.__lenis.start();
        }
      } else if (e.deltaY < 0) {
        if (isAtTop) {
          if (targetProgressRef.current > 0.001) {
            e.preventDefault();
            e.stopPropagation();
            if (window.__lenis) window.__lenis.stop();

            targetProgressRef.current = Math.max(
              0,
              targetProgressRef.current - Math.abs(e.deltaY) * 0.0012
            );
            setIsFinished(false);
          }
        }
      }
    };

    let touchStartY = 0;
    const handleTouchStart = (e: TouchEvent) => {
      touchStartY = e.touches[0].clientY;
    };

    const handleTouchMove = (e: TouchEvent) => {
      const scrollY = window.scrollY || window.pageYOffset;
      const isAtTop = scrollY <= 15;
      const currentY = e.touches[0].clientY;
      const deltaY = touchStartY - currentY;

      if (deltaY > 0) {
        if (isAtTop && targetProgressRef.current < 0.999) {
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
          if (window.__lenis) window.__lenis.stop();

          targetProgressRef.current = Math.min(
            1,
            targetProgressRef.current + deltaY * 0.0035
          );
          touchStartY = currentY;

          if (targetProgressRef.current >= 0.999) {
            targetProgressRef.current = 1;
            setIsFinished(true);
            setTimeout(() => {
              if (window.__lenis) window.__lenis.start();
            }, 100);
          }
        }
      } else if (deltaY < 0) {
        if (isAtTop && targetProgressRef.current > 0.001) {
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
          if (window.__lenis) window.__lenis.stop();

          targetProgressRef.current = Math.max(
            0,
            targetProgressRef.current + deltaY * 0.0035
          );
          touchStartY = currentY;
          setIsFinished(false);
        }
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: false, capture: true });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: false, capture: true });

    return () => {
      window.removeEventListener("wheel", handleWheel, { capture: true });
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove, { capture: true });
      if (window.__lenis) window.__lenis.start();
    };
  }, [isTouch]);

  // Window resize handler
  useEffect(() => {
    const handleResize = () => {
      if (isLoaded) drawCanvas(currentProgressRef.current);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isLoaded, drawCanvas]);

  const activeMilestone =
    MILESTONES.find(
      (m) => displayProgress >= m.range[0] && displayProgress <= m.range[1]
    ) || MILESTONES[0];

  const unlockAndScrollDown = () => {
    targetProgressRef.current = 1;
    setIsFinished(true);
    if (window.__lenis) window.__lenis.start();

    const heroHeight = heroRef.current?.clientHeight || window.innerHeight;
    window.scrollTo({
      top: heroHeight + 10,
      behavior: "smooth",
    });
  };

  return (
    <div
      ref={heroRef}
      className={`relative w-full bg-[#050507] overflow-hidden select-none font-sans ${
        isTouch ? "" : "h-[100dvh] min-h-[600px] max-h-[1080px]"
      }`}
    >
      {/* ── Frame stage ─────────────────────────────────────────────── */}
      {/* Touch: a responsive 16:9 stage whose aspect ratio matches the
          frames, so the canvas draws them with object-contain semantics —
          the entire frame is visible, never cropped or over-zoomed, exactly
          like the landonnorris mobile pattern. Desktop: full-bleed
          viewport stage with the cinematic cover fit. */}
      <div className={isTouch ? "relative w-full aspect-video" : "absolute inset-0"}>
        {/* Canvas */}
        <canvas
          aria-hidden="true"
          ref={canvasRef}
          className="absolute inset-0 w-full h-full"
        />

        {/* Cinematic Vignette */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#050507] via-transparent to-[#050507]/80 pointer-events-none" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(5,5,7,0.75)_100%)] pointer-events-none" />

        {/* Clean, Elegant Loading Overlay */}
        {!isLoaded && (
          <div className="absolute inset-0 bg-[#050507] z-30 flex flex-col items-center justify-center">
            <div className="w-12 h-12 rounded-full border-2 border-blue-500/20 border-t-blue-500 animate-spin mb-4" />
            <div className="text-sm font-bold text-zinc-300 mb-2">
              کاریکسو
            </div>
            <div className="text-xs text-zinc-500">
              در حال آماده‌سازی... {loadPercent}٪
            </div>
          </div>
        )}

        {/* Top subtle brand pill */}
        <div
          className={`absolute left-0 right-0 max-w-6xl mx-auto px-4 sm:px-8 z-20 pointer-events-none flex items-center ${
            isTouch ? "top-3 justify-center" : "top-6 justify-between"
          }`}
        >
          <div className="flex items-center gap-2 pointer-events-auto">
            <span className="px-3.5 py-1.5 rounded-full bg-zinc-950/80 border border-blue-500/30 text-xs font-bold text-blue-400 backdrop-blur-md">
              کاریکسو • بازار آنلاین خدمات
            </span>
          </div>
        </div>
      </div>

      {/* ── Floating Narrative Card & Hero Content Overlay ────────────── */}
      {/* Touch: lives in normal document flow BELOW the frame stage, so it
          can never cover or misalign the animation. Desktop: cinematic
          bottom overlay inside the locked viewport stage. */}
      <div
        className={
          isTouch
            ? "relative z-20 mx-auto w-full max-w-6xl px-4 pt-5 pb-8 sm:px-8 sm:pb-12"
            : "absolute inset-0 max-w-6xl mx-auto px-4 sm:px-8 flex flex-col justify-end pb-8 sm:pb-12 z-20 pointer-events-none"
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-end">
          {/* Main Story Card */}
          <div className="lg:col-span-8 pointer-events-auto">
            <motion.div
              key={activeMilestone.tag}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="bg-zinc-950/85 border border-blue-500/25 backdrop-blur-xl rounded-3xl p-5 sm:p-8 shadow-2xl shadow-black/90 relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/10 rounded-full blur-2xl pointer-events-none" />

              <div className="flex items-center gap-2 mb-2.5 sm:mb-3">
                <div className="p-1.5 rounded-lg bg-blue-500/15 text-blue-400">
                  <activeMilestone.icon size={16} />
                </div>
                <span className="text-xs text-blue-400 font-bold">
                  {activeMilestone.tag}
                </span>
              </div>

              <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-white mb-2 sm:mb-3 leading-tight">
                {activeMilestone.title}
              </h2>

              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed mb-4 sm:mb-6 max-w-xl">
                {activeMilestone.description}
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                <Link href="/explore" className="block">
                  <Button size="lg" className="w-full sm:w-auto cta-shine rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold px-6 shadow-lg shadow-blue-600/30 text-xs sm:text-sm">
                    مشاهده بازار خدمات
                    <ArrowLeft size={16} className="mr-1.5" />
                  </Button>
                </Link>
                <Link href="/client/create-request" className="block">
                  <Button size="lg" variant="outline" className="w-full sm:w-auto rounded-2xl border-zinc-700 hover:bg-zinc-800/60 text-zinc-200 backdrop-blur-md text-xs sm:text-sm">
                    ثبت رایگان پروژه
                  </Button>
                </Link>
              </div>
            </motion.div>
          </div>

          {/* Minimalist Scroll Guide & Action */}
          <div className="lg:col-span-4 flex flex-col items-stretch sm:items-end gap-3 pointer-events-auto">
            <button
              onClick={unlockAndScrollDown}
              className={`flex items-center justify-center sm:justify-between gap-2 text-xs px-4 py-3 rounded-2xl border backdrop-blur-md transition-all group cursor-pointer ${
                isFinished
                  ? "bg-blue-600/30 border-blue-500/50 text-white shadow-lg shadow-blue-500/20 font-bold"
                  : "bg-zinc-900/80 border-zinc-800/80 text-zinc-300 hover:text-white"
              }`}
            >
              <span>{isFinished ? "ورود به بخش‌های سایت" : "اسکرول کنید یا کلیک کنید ↓"}</span>
              <ChevronDown size={14} className="group-hover:translate-y-0.5 transition-transform" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
export default HeroPortalSequence;
