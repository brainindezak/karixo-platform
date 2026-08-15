"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Sparkles,
  ChevronDown,
  ShieldCheck,
  Zap,
  Layers,
  Play,
  Pause,
  CheckCircle2,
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
    tag: "START THE JOURNEY // آغاز مسیر",
    title: "ورود به پورتال تخصصی کاریکسو",
    description: "فضایی مدرن برای پیوند مستقیم کارفرمایان با ماهرترین متخصصان کشور.",
    icon: Sparkles,
  },
  {
    range: [0.25, 0.50],
    tag: "DISCOVER TALENTS // کشف برترین‌ها",
    title: "بیش از ۱۰۰۰+ متخصص احراز هویت شده",
    description: "سوابق، امتیازها و نمونه‌کارهای واقعی را قبل از انتخاب مقایسه کنید.",
    icon: Layers,
  },
  {
    range: [0.50, 0.75],
    tag: "100% ESCROW // امنیت مالی کامل",
    title: "پرداخت امن در صندوق امانت کاریکسو",
    description: "وجه شما تا زمان رضایت کامل از کیفیت پروژه، محفوظ و امن باقی می‌ماند.",
    icon: ShieldCheck,
  },
  {
    range: [0.75, 1.0],
    tag: "KARIXO ECOSYSTEM // زیست‌بوم کاریکسو",
    title: "هر کاری، متخصص خودش را دارد",
    description: "از فنی و مهندسی تا دیجیتال و نظافت؛ همه‌چیز سریع، شفاف و تضمین‌شده.",
    icon: Zap,
  },
];

export function HeroPortalSequence() {
  const heroRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [images, setImages] = useState<HTMLImageElement[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadPercent, setLoadPercent] = useState(0);

  // Exact target progress (0 to 1) controlled by wheel
  const targetProgressRef = useRef(0);
  const currentProgressRef = useRef(0);
  const [displayProgress, setDisplayProgress] = useState(0);
  const [isFinished, setIsFinished] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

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

  // Canvas drawing routine
  const drawCanvas = useCallback(
    (progress: number) => {
      const canvas = canvasRef.current;
      if (!canvas || images.length === 0) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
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
      const blend = exactPos - baseIdx;

      const baseImg = images[baseIdx] || images[0];
      const nextImg = images[nextIdx] || baseImg;

      const drawImageCover = (img: HTMLImageElement, alpha: number) => {
        if (!img || alpha <= 0.001) return;
        ctx.globalAlpha = alpha;

        const imgRatio = img.width / img.height;
        const screenRatio = width / height;

        let drawW = width;
        let drawH = height;
        let offX = 0;
        let offY = 0;

        if (screenRatio > imgRatio) {
          drawW = width;
          drawH = width / imgRatio;
          offY = (height - drawH) / 2;
        } else {
          drawH = height;
          drawW = height * imgRatio;
          offX = (width - drawW) / 2;
        }

        ctx.drawImage(img, offX, offY, drawW, drawH);
      };

      drawImageCover(baseImg, 1 - (blend > 0.01 && baseIdx !== nextIdx ? blend * 0.85 : 0));

      if (blend > 0.01 && baseIdx !== nextIdx) {
        drawImageCover(nextImg, blend);
      }

      ctx.restore();
    },
    [images]
  );

  // RAF loop for smooth 120fps progress interpolation
  useEffect(() => {
    if (!isLoaded) return;

    let animId: number;

    const loop = () => {
      const diff = targetProgressRef.current - currentProgressRef.current;
      if (Math.abs(diff) > 0.0001) {
        currentProgressRef.current += diff * 0.14;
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

  // Master Wheel & Scroll Intercept Lock
  useEffect(() => {
    // Initial state at top of page: stop Lenis so document doesn't scroll until finished
    if (window.__lenis && targetProgressRef.current < 0.99) {
      window.__lenis.stop();
    }

    const handleWheel = (e: WheelEvent) => {
      const scrollY = window.scrollY || window.pageYOffset;
      const isAtTop = scrollY <= 15;

      // Scrolling DOWN
      if (e.deltaY > 0) {
        if (isAtTop && targetProgressRef.current < 0.999) {
          e.preventDefault();
          e.stopPropagation();

          // Stop Lenis while in sequence
          if (window.__lenis) window.__lenis.stop();

          // Advance frames (approx 8-10 wheel ticks to complete full journey)
          targetProgressRef.current = Math.min(
            1,
            targetProgressRef.current + Math.abs(e.deltaY) * 0.0015
          );

          // If reached the final frame, resume Lenis for subsequent scroll
          if (targetProgressRef.current >= 0.999) {
            targetProgressRef.current = 1;
            setIsFinished(true);
            setTimeout(() => {
              if (window.__lenis) window.__lenis.start();
            }, 100);
          }
        } else if (isAtTop && targetProgressRef.current >= 0.999) {
          // Finished! Let Lenis and standard scroll proceed to next section
          if (window.__lenis) window.__lenis.start();
        }
      }
      // Scrolling UP
      else if (e.deltaY < 0) {
        if (isAtTop) {
          if (targetProgressRef.current > 0.001) {
            e.preventDefault();
            e.stopPropagation();
            if (window.__lenis) window.__lenis.stop();

            targetProgressRef.current = Math.max(
              0,
              targetProgressRef.current - Math.abs(e.deltaY) * 0.0015
            );
            setIsFinished(false);
          }
        }
      }
    };

    // Touch support for mobile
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
        // Swiping UP (scrolling down)
        if (isAtTop && targetProgressRef.current < 0.999) {
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
          if (window.__lenis) window.__lenis.stop();

          targetProgressRef.current = Math.min(
            1,
            targetProgressRef.current + deltaY * 0.0045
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
        // Swiping DOWN (scrolling up)
        if (isAtTop && targetProgressRef.current > 0.001) {
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
          if (window.__lenis) window.__lenis.stop();

          targetProgressRef.current = Math.max(
            0,
            targetProgressRef.current + deltaY * 0.0045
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
  }, []);

  // Autoplay handler
  useEffect(() => {
    if (!isPlaying || !isLoaded) return;

    let animId: number;
    let startTime = performance.now();
    const duration = 7000;

    const step = (now: number) => {
      const elapsed = (now - startTime) % duration;
      const prog = elapsed / duration;
      targetProgressRef.current = prog;
      animId = requestAnimationFrame(step);
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [isPlaying, isLoaded]);

  // Window resize handler
  useEffect(() => {
    const handleResize = () => {
      if (isLoaded) drawCanvas(currentProgressRef.current);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isLoaded, drawCanvas]);

  // Active milestone
  const activeMilestone =
    MILESTONES.find(
      (m) => displayProgress >= m.range[0] && displayProgress <= m.range[1]
    ) || MILESTONES[0];

  const currentFrameNumber = Math.min(
    10,
    Math.max(1, Math.round(displayProgress * 9) + 1)
  );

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
      className="relative w-full h-screen min-h-[600px] max-h-[1080px] bg-[#050507] overflow-hidden select-none"
    >
      {/* Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full object-cover"
      />

      {/* Cinematic Vignette */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#050507] via-transparent to-[#050507]/80 pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(5,5,7,0.75)_100%)] pointer-events-none" />

      {/* Loading Overlay */}
      {!isLoaded && (
        <div className="absolute inset-0 bg-[#050507]/95 z-30 flex flex-col items-center justify-center">
          <div className="relative mb-6">
            <div className="w-16 h-16 rounded-full border-2 border-blue-500/20 border-t-blue-400 animate-spin" />
            <div className="absolute inset-0 flex items-center justify-center text-xs font-black tracking-widest text-blue-400 font-mono">
              KX
            </div>
          </div>
          <div className="text-sm font-bold text-zinc-300 mb-3 tracking-wide">
            در حال بارگذاری تجربه تعاملی کاریکسو... {loadPercent}٪
          </div>
          <div className="w-56 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-600 via-cyan-400 to-blue-500 transition-all duration-200"
              style={{ width: `${loadPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* HUD Top Bar */}
      <div className="absolute top-6 left-0 right-0 max-w-6xl mx-auto px-4 sm:px-8 flex items-center justify-between z-20 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <span className="px-3 py-1 rounded-full bg-zinc-950/80 border border-blue-500/30 text-[11px] font-mono tracking-wider text-blue-400 backdrop-blur-md">
            KARIXO // NEXT-GEN MARKETPLACE
          </span>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="flex items-center gap-1.5 text-xs font-mono text-zinc-300 bg-zinc-950/80 border border-zinc-800 px-3 py-1.5 rounded-full backdrop-blur-md hover:border-blue-500/40 transition-all cursor-pointer"
          >
            {isPlaying ? <Pause size={12} className="text-amber-400" /> : <Play size={12} className="text-emerald-400" />}
            <span>{isPlaying ? "توقف پخش" : "پخش خودکار"}</span>
          </button>
        </div>
      </div>

      {/* Floating Narrative Card & Hero Content Overlay */}
      <div className="absolute inset-0 max-w-6xl mx-auto px-4 sm:px-8 flex flex-col justify-end pb-8 sm:pb-12 z-20 pointer-events-none">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
          {/* Main Story Card */}
          <div className="lg:col-span-7 pointer-events-auto">
            <motion.div
              key={activeMilestone.tag}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="bg-zinc-950/85 border border-blue-500/25 backdrop-blur-xl rounded-3xl p-6 sm:p-8 shadow-2xl shadow-black/90 relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/10 rounded-full blur-2xl pointer-events-none" />

              <div className="flex items-center gap-2 mb-3">
                <div className="p-1.5 rounded-lg bg-blue-500/15 text-blue-400">
                  <activeMilestone.icon size={16} />
                </div>
                <span className="text-xs font-mono tracking-widest text-blue-400 font-bold uppercase">
                  {activeMilestone.tag}
                </span>
              </div>

              <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-white mb-3 leading-tight">
                {activeMilestone.title}
              </h2>

              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed mb-6 max-w-xl">
                {activeMilestone.description}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <Link href="/explore">
                  <Button size="lg" className="cta-shine rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold px-6 shadow-lg shadow-blue-600/30 text-xs sm:text-sm">
                    کاوش در بازار خدمات
                    <ArrowLeft size={16} className="mr-1.5" />
                  </Button>
                </Link>
                <Link href="/client/create-request">
                  <Button size="lg" variant="outline" className="rounded-2xl border-zinc-700 hover:bg-zinc-800/60 text-zinc-200 backdrop-blur-md text-xs sm:text-sm">
                    ثبت رایگان پروژه
                  </Button>
                </Link>
              </div>
            </motion.div>
          </div>

          {/* Scrubber Progress HUD & Frame Indicator */}
          <div className="lg:col-span-5 flex flex-col items-end gap-3 pointer-events-auto">
            <div className="bg-zinc-950/85 border border-zinc-800/90 backdrop-blur-md rounded-2xl p-4 w-full sm:w-72 shadow-xl">
              <div className="flex items-center justify-between text-xs font-mono text-zinc-400 mb-2">
                <span>سفر به دنیای خدمات</span>
                <span className="text-blue-400 font-bold font-mono">
                  {Math.round(displayProgress * 100)}%
                </span>
              </div>

              <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 via-cyan-400 to-blue-500 rounded-full transition-all duration-75"
                  style={{ width: `${Math.max(4, displayProgress * 100)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mt-2">
                <span className="text-emerald-400 font-bold">فریم {currentFrameNumber} از ۱۰</span>
                <span className={isFinished ? "text-cyan-300 font-bold animate-pulse" : "text-zinc-400"}>
                  {isFinished ? "پایان فریم‌ها • اسکرول کنید ↓" : "اسکرول کنید ↓"}
                </span>
              </div>
            </div>

            {/* Unlock & Scroll Button */}
            <button
              onClick={unlockAndScrollDown}
              className={`flex items-center gap-2 text-xs px-4 py-2.5 rounded-xl border backdrop-blur-md transition-all group cursor-pointer ${
                isFinished
                  ? "bg-blue-600/30 border-blue-500/50 text-white shadow-lg shadow-blue-500/20"
                  : "bg-zinc-900/80 border-zinc-800/80 text-zinc-400 hover:text-white"
              }`}
            >
              <span>{isFinished ? "ورود به بخش‌های سایت" : "رد کردن و ورود به سایت"}</span>
              <ChevronDown size={14} className="group-hover:translate-y-0.5 transition-transform" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
export default HeroPortalSequence;
