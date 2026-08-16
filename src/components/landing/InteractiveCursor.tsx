"use client";

import React, { useEffect, useState } from "react";
import { motion, useSpring } from "framer-motion";

export function InteractiveCursor() {
  const [isVisible, setIsVisible] = useState(false);
  const [cursorText, setCursorText] = useState("");
  const [cursorVariant, setCursorVariant] = useState<"default" | "hover" | "canvas">("default");

  const springConfig = { damping: 28, stiffness: 350, mass: 0.5 };
  const cursorX = useSpring(-100, springConfig);
  const cursorY = useSpring(-100, springConfig);

  useEffect(() => {
    // Only enable on fine pointer (desktop mouse)
    if (typeof window === "undefined" || !window.matchMedia("(pointer: fine)").matches) {
      return;
    }

    const moveCursor = (e: MouseEvent) => {
      cursorX.set(e.clientX);
      cursorY.set(e.clientY);
      if (!isVisible) setIsVisible(true);
    };

    const handleMouseLeave = () => setIsVisible(false);
    const handleMouseEnter = () => setIsVisible(true);

    const handleElementsHover = () => {
      const interactiveEls = document.querySelectorAll("a, button, [role='button'], input, canvas");
      interactiveEls.forEach((el) => {
        el.addEventListener("mouseenter", () => {
          if (el.tagName.toLowerCase() === "canvas") {
            setCursorVariant("canvas");
            setCursorText("SCROLL");
          } else {
            setCursorVariant("hover");
            setCursorText("");
          }
        });
        el.addEventListener("mouseleave", () => {
          setCursorVariant("default");
          setCursorText("");
        });
      });
    };

    window.addEventListener("mousemove", moveCursor);
    document.addEventListener("mouseleave", handleMouseLeave);
    document.addEventListener("mouseenter", handleMouseEnter);

    handleElementsHover();
    const observer = new MutationObserver(handleElementsHover);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.removeEventListener("mousemove", moveCursor);
      document.removeEventListener("mouseleave", handleMouseLeave);
      document.removeEventListener("mouseenter", handleMouseEnter);
      observer.disconnect();
    };
  }, [cursorX, cursorY, isVisible]);

  if (!isVisible) return null;

  return (
    <motion.div
      className="fixed top-0 left-0 pointer-events-none z-50 flex items-center justify-center -translate-x-1/2 -translate-y-1/2"
      style={{
        x: cursorX,
        y: cursorY,
      }}
    >
      <motion.div
        animate={{
          scale: cursorVariant === "canvas" ? 2.5 : cursorVariant === "hover" ? 1.6 : 1,
          backgroundColor:
            cursorVariant === "canvas"
              ? "rgba(59, 130, 246, 0.25)"
              : cursorVariant === "hover"
              ? "rgba(59, 130, 246, 0.4)"
              : "rgba(96, 165, 250, 0.75)",
          borderColor:
            cursorVariant === "canvas"
              ? "rgba(147, 197, 253, 0.8)"
              : "rgba(255, 255, 255, 0.4)",
        }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="w-4 h-4 rounded-full border border-white/50 backdrop-blur-xs flex items-center justify-center shadow-lg shadow-blue-500/20"
      >
        {cursorText && (
          <span className="text-[7px] font-mono font-black text-white tracking-widest uppercase">
            {cursorText}
          </span>
        )}
      </motion.div>
    </motion.div>
  );
}
export default InteractiveCursor;
