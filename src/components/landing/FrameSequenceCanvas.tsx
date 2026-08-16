"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import { motion, useScroll, useTransform, useSpring } from "framer-motion";

export interface FrameSequenceCanvasProps {
  /**
   * List of image URLs in sequential order (frame 1 to frame N)
   */
  frames: string[];
  /**
   * Mode of playback:
   * - "scroll": scrubbed via container scroll progress
   * - "autoplay": continuously plays at `fps`
   * - "hover": scrubs based on cursor position
   */
  mode?: "scroll" | "autoplay" | "hover";
  /**
   * Target frame rate for autoplay mode (default: 30)
   */
  fps?: number;
  /**
   * Fit mode for canvas rendering: "cover" | "contain"
   */
  fit?: "cover" | "contain";
  /**
   * Priority: whether to eager-load all frames immediately
   */
  priority?: boolean;
  /**
   * Custom aspect ratio for container (e.g. "16/9", "4/5", "1/1")
   */
  aspectRatio?: string;
  /**
   * Overlay content or slot rendered on top of the canvas
   */
  children?: React.ReactNode;
  /**
   * Additional CSS classes for the container
   */
  className?: string;
  /**
   * Callback with loading progress (0 to 100)
   */
  onProgress?: (percent: number) => void;
  /**
   * Callback when all frames have loaded
   */
  onLoaded?: () => void;
}

export function FrameSequenceCanvas({
  frames,
  mode = "scroll",
  fps = 30,
  fit = "cover",
  aspectRatio,
  children,
  className = "",
  onProgress,
  onLoaded,
}: FrameSequenceCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [images, setImages] = useState<HTMLImageElement[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadPercent, setLoadPercent] = useState(0);
  const [activeFrameIndex, setActiveFrameIndex] = useState(0);

  // Framer motion scroll binding for "scroll" mode
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end start"],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 200,
    damping: 30,
    restDelta: 0.001,
  });

  // Preload all frames into memory
  useEffect(() => {
    if (!frames || frames.length === 0) return;

    let isMounted = true;
    const loadedImages: HTMLImageElement[] = new Array(frames.length);
    let loadedCount = 0;

    frames.forEach((src, index) => {
      const img = new Image();
      img.src = src;
      img.onload = () => {
        if (!isMounted) return;
        loadedImages[index] = img;
        loadedCount += 1;
        const pct = Math.round((loadedCount / frames.length) * 100);
        setLoadPercent(pct);
        if (onProgress) onProgress(pct);

        if (loadedCount === frames.length) {
          setImages(loadedImages);
          setIsLoaded(true);
          if (onLoaded) onLoaded();
        }
      };
      img.onerror = () => {
        if (!isMounted) return;
        loadedCount += 1;
        const pct = Math.round((loadedCount / frames.length) * 100);
        setLoadPercent(pct);
        if (loadedCount === frames.length) {
          setImages(loadedImages.filter(Boolean));
          setIsLoaded(true);
          if (onLoaded) onLoaded();
        }
      };
    });

    return () => {
      isMounted = false;
    };
  }, [frames, onProgress, onLoaded]);

  // Render a specific frame onto the canvas
  const drawFrame = useCallback(
    (frameIdx: number) => {
      const canvas = canvasRef.current;
      if (!canvas || images.length === 0) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Find the closest available loaded image
      const clampedIndex = Math.max(0, Math.min(frameIdx, images.length - 1));
      let img = images[clampedIndex];
      if (!img) {
        // Fallback search
        for (let i = clampedIndex - 1; i >= 0; i--) {
          if (images[i]) {
            img = images[i];
            break;
          }
        }
      }
      if (!img) return;

      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      const displayWidth = canvas.clientWidth;
      const displayHeight = canvas.clientHeight;

      if (canvas.width !== displayWidth * dpr || canvas.height !== displayHeight * dpr) {
        canvas.width = displayWidth * dpr;
        canvas.height = displayHeight * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, displayWidth, displayHeight);

      // Calculate object-fit cover / contain
      const imgRatio = img.width / img.height;
      const containerRatio = displayWidth / displayHeight;

      let drawWidth = displayWidth;
      let drawHeight = displayHeight;
      let offsetX = 0;
      let offsetY = 0;

      if (fit === "cover") {
        if (containerRatio > imgRatio) {
          drawWidth = displayWidth;
          drawHeight = displayWidth / imgRatio;
          offsetY = (displayHeight - drawHeight) / 2;
        } else {
          drawHeight = displayHeight;
          drawWidth = displayHeight * imgRatio;
          offsetX = (displayWidth - drawWidth) / 2;
        }
      } else {
        // contain
        if (containerRatio > imgRatio) {
          drawHeight = displayHeight;
          drawWidth = displayHeight * imgRatio;
          offsetX = (displayWidth - drawWidth) / 2;
        } else {
          drawWidth = displayWidth;
          drawHeight = displayWidth / imgRatio;
          offsetY = (displayHeight - drawHeight) / 2;
        }
      }

      ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
      ctx.restore();
    },
    [images, fit]
  );

  // Scroll mode listener
  useEffect(() => {
    if (mode !== "scroll" || !isLoaded || images.length === 0) return;

    const unsubscribe = smoothProgress.on("change", (latest) => {
      const frameIndex = Math.round(latest * (images.length - 1));
      setActiveFrameIndex(frameIndex);
      drawFrame(frameIndex);
    });

    return () => unsubscribe();
  }, [mode, isLoaded, images.length, smoothProgress, drawFrame]);

  // Autoplay mode loop
  useEffect(() => {
    if (mode !== "autoplay" || !isLoaded || images.length === 0) return;

    let animId: number;
    let lastTime = performance.now();
    let currentIdx = 0;
    const interval = 1000 / fps;

    const loop = (now: number) => {
      const delta = now - lastTime;
      if (delta >= interval) {
        lastTime = now - (delta % interval);
        currentIdx = (currentIdx + 1) % images.length;
        setActiveFrameIndex(currentIdx);
        drawFrame(currentIdx);
      }
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [mode, isLoaded, images.length, fps, drawFrame]);

  // Initial draw when loaded
  useEffect(() => {
    if (isLoaded && images.length > 0) {
      drawFrame(activeFrameIndex);
    }
  }, [isLoaded, images, activeFrameIndex, drawFrame]);

  // Resize listener
  useEffect(() => {
    const handleResize = () => {
      if (isLoaded && images.length > 0) {
        drawFrame(activeFrameIndex);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isLoaded, images, activeFrameIndex, drawFrame]);

  // Mouse hover scrubber handler
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mode !== "hover" || !isLoaded || images.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const progress = x / rect.width;
    const frameIndex = Math.round(progress * (images.length - 1));
    setActiveFrameIndex(frameIndex);
    drawFrame(frameIndex);
  };

  return (
    <div
      ref={containerRef}
      // Pointer parallax is decorative progressive enhancement; the canvas is
      // aria-hidden and no information is conveyed by the mouse position.
      role="presentation"
      onMouseMove={handleMouseMove}
      className={`relative w-full overflow-hidden select-none ${className}`}
      style={{ aspectRatio }}
    >
      {/* Canvas */}
      <canvas
        aria-hidden="true"
        ref={canvasRef}
        className="w-full h-full block object-center"
      />

      {/* Loading Skeleton / Pulse indicator */}
      {!isLoaded && frames.length > 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/80 backdrop-blur-md z-10">
          <div className="w-12 h-12 rounded-full border-2 border-blue-500/20 border-t-blue-500 animate-spin mb-3" />
          <p className="text-xs text-zinc-400 font-medium dir-rtl">
            در حال بارگذاری فریم‌ها... {loadPercent}%
          </p>
          <div className="w-36 h-1 bg-zinc-800 rounded-full mt-2 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-all duration-150"
              style={{ width: `${loadPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Children overlay slot */}
      {children}
    </div>
  );
}
export default FrameSequenceCanvas;
