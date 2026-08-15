"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { motion, useScroll, useSpring } from "framer-motion";
import {
  ArrowLeft,
  Sparkles,
  ChevronDown,
  ShieldCheck,
  Zap,
  Layers,
  Play,
  Pause,
  RotateCcw,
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
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [images, setImages] = useState<HTMLImageElement[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadPercent, setLoadPercent] = useState(0);
  const [currentProgress, setCurrentProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Generous 450vh container height gives plenty of scroll buffer so frames don't rush past
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });

  // Snappy yet smooth spring physics for instant responsive frame reaction
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 280,
    damping: 32,
    restDelta: 0.0005,
  });

  // Preload frames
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

  // Smooth dual-buffer canvas rendering with sub-frame alpha blending
  const renderCanvas = useCallback(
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
      // Map 0 -> 0.85 to all 10 frames, and hold the final frame 10 (m10) firmly from 0.85 -> 1.0
      const scaledProgress = Math.min(1, progress / 0.85);
      const exactPos = Math.max(0, Math.min(scaledProgress * maxIdx, maxIdx));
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

      // Draw base frame
      drawImageCover(baseImg, 1 - (blend > 0.01 && baseIdx !== nextIdx ? blend * 0.85 : 0));

      // Draw blended next frame for silky smooth transition
      if (blend > 0.01 && baseIdx !== nextIdx) {
        drawImageCover(nextImg, blend);
      }

      ctx.restore();
    },
    [images]
  );

  // Sync with scroll
  useEffect(() => {
    if (!isLoaded || isPlaying) return;

    const unsub = smoothProgress.on("change", (val) => {
      const clamped = Math.max(0, Math.min(val, 1));
      setCurrentProgress(clamped);
      renderCanvas(clamped);
    });

    renderCanvas(0);

    return () => unsub();
  }, [isLoaded, isPlaying, smoothProgress, renderCanvas]);

  // Autoplay mode loop (when user clicks play button)
  useEffect(() => {
    if (!isPlaying || !isLoaded || images.length === 0) return;

    let animId: number;
    let startTime = performance.now();
    const duration = 8000; // 8 seconds full cinematic loop

    const step = (now: number) => {
      const elapsed = (now - startTime) % duration;
      const prog = elapsed / duration;
      setCurrentProgress(prog);
      renderCanvas(prog);
      animId = requestAnimationFrame(step);
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [isPlaying, isLoaded, images.length, renderCanvas]);

  // Window resize handler
  useEffect(() => {
    const handleResize = () => {
      if (isLoaded) renderCanvas(currentProgress);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isLoaded, currentProgress, renderCanvas]);

  // Active milestone based on currentProgress
  const activeMilestone =
    MILESTONES.find(
      (m) => currentProgress >= m.range[0] && currentProgress <= m.range[1]
    ) || MILESTONES[0];

  // Calculate which frame number (1 to 10) is currently active
  const currentFrameNumber = Math.min(
    10,
    Math.max(1, Math.floor(Math.min(1, currentProgress / 0.85) * 9) + 1)
  );

  return (
    <div ref={containerRef} className="relative w-full h-[450vh] bg-[#050507]">
      {/* Sticky Fullscreen Frame Player - stays firmly locked on screen */}
      <div className="sticky top-0 w-full h-screen overflow-hidden flex items-center justify-center">
        {/* Canvas background */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* Cinematic Vignette + Glow Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#050507] via-transparent to-[#050507]/80 pointer-events-none" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(5,5,7,0.75)_100%)] pointer-events-none" />

        {/* Loading Bar Overlay */}
        {!isLoaded && (
          <div className="absolute inset-0 bg-[#050507]/95 z-30 flex flex-col items-center justify-center">
            <div className="relative mb-6">
              <div className="w-16 h-16 rounded-full border-2 border-blue-500/20 border-t-blue-400 animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center text-xs font-black tracking-widest text-blue-400">
                KX
              </div>
            </div>
            <div className="text-sm font-bold text-zinc-300 mb-3 tracking-wide">
              در حال آماده‌سازی تجربه تعاملی کاریکسو... {loadPercent}٪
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
            {/* Play/Pause Autoplay toggle */}
            <button
              onClick={() => setIsPlaying(!isPlaying)}
              className="flex items-center gap-1.5 text-xs font-mono text-zinc-300 bg-zinc-950/80 border border-zinc-800 px-3 py-1.5 rounded-full backdrop-blur-md hover:border-blue-500/40 transition-all"
            >
              {isPlaying ? <Pause size={12} className="text-amber-400" /> : <Play size={12} className="text-emerald-400" />}
              <span>{isPlaying ? "توقف پخش خودکار" : "پخش خودکار سینمایی"}</span>
            </button>
          </div>
        </div>

        {/* Floating Narrative Card & Hero Content Overlay */}
        <div className="absolute inset-0 max-w-6xl mx-auto px-4 sm:px-8 flex flex-col justify-end pb-10 sm:pb-14 z-20 pointer-events-none">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            {/* Main Interactive Story Card (Left on RTL) */}
            <div className="lg:col-span-7 pointer-events-auto">
              <motion.div
                key={activeMilestone.tag}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
                className="bg-zinc-950/85 border border-blue-500/25 backdrop-blur-xl rounded-3xl p-6 sm:p-8 shadow-2xl shadow-black/90 relative overflow-hidden"
              >
                {/* Glow accent */}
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
                  <span>سفر به آینده خدمات</span>
                  <span className="text-blue-400 font-bold">
                    {Math.round(currentProgress * 100)}%
                  </span>
                </div>

                <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 via-cyan-400 to-blue-500 rounded-full transition-all duration-75"
                    style={{ width: `${Math.max(4, currentProgress * 100)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mt-2">
                  <span className="text-emerald-400 font-bold">فریم {currentFrameNumber} از ۱۰</span>
                  <span className="text-zinc-400">به آرامی اسکرول کنید ↓</span>
                </div>
              </div>

              {/* Quick Jump down button */}
              <button
                onClick={() => {
                  const target = containerRef.current?.getBoundingClientRect().bottom;
                  if (target) {
                    window.scrollTo({
                      top: window.scrollY + target,
                      behavior: "smooth",
                    });
                  }
                }}
                className="flex items-center gap-2 text-xs text-zinc-400 hover:text-white px-4 py-2 rounded-xl bg-zinc-900/70 border border-zinc-800/80 backdrop-blur-sm transition-all group"
              >
                <span>عبور به بخش‌های بعدی</span>
                <ChevronDown size={14} className="group-hover:translate-y-0.5 transition-transform" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
export default HeroPortalSequence;
