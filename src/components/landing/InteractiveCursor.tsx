"use client";

import { useEffect, useRef, useState } from "react";

type CursorVariant = "default" | "hover" | "canvas";
const INTERACTIVE_SELECTOR = "a, button, [role='button'], input, canvas";

const CURSOR_STYLES: Record<CursorVariant, React.CSSProperties> = {
  default: {
    transform: "scale(1)",
    backgroundColor: "rgba(96, 165, 250, 0.75)",
    borderColor: "rgba(255, 255, 255, 0.4)",
  },
  hover: {
    transform: "scale(1.6)",
    backgroundColor: "rgba(59, 130, 246, 0.4)",
    borderColor: "rgba(255, 255, 255, 0.4)",
  },
  canvas: {
    transform: "scale(2.5)",
    backgroundColor: "rgba(59, 130, 246, 0.25)",
    borderColor: "rgba(147, 197, 253, 0.8)",
  },
};

export function InteractiveCursor() {
  const cursorRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  const [isVisible, setIsVisible] = useState(false);
  const [cursorText, setCursorText] = useState("");
  const [cursorVariant, setCursorVariant] = useState<CursorVariant>("default");

  useEffect(() => {
    const finePointer = window.matchMedia("(pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || reducedMotion.matches) return;

    let mouseX = window.innerWidth / 2;
    let mouseY = window.innerHeight / 2;
    let cursorX = mouseX;
    let cursorY = mouseY;

    const writeCursorPosition = () => {
      cursorRef.current?.style.setProperty(
        "transform",
        `translate3d(${cursorX}px, ${cursorY}px, 0) translate(-50%, -50%)`
      );
    };

    const animate = () => {
      frameRef.current = 0;
      cursorX += (mouseX - cursorX) * 0.18;
      cursorY += (mouseY - cursorY) * 0.18;
      writeCursorPosition();

      if (Math.abs(mouseX - cursorX) > 0.35 || Math.abs(mouseY - cursorY) > 0.35) {
        frameRef.current = requestAnimationFrame(animate);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      mouseX = event.clientX;
      mouseY = event.clientY;
      setIsVisible(true);
      if (!frameRef.current) frameRef.current = requestAnimationFrame(animate);
    };

    const onPointerOver = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      const interactive = event.target.closest(INTERACTIVE_SELECTOR);
      if (!interactive) return;
      const isCanvas = interactive.tagName.toLowerCase() === "canvas";
      setCursorVariant(isCanvas ? "canvas" : "hover");
      setCursorText(isCanvas ? "SCROLL" : "");
    };

    const onPointerOut = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      const interactive = event.target.closest(INTERACTIVE_SELECTOR);
      if (interactive && event.relatedTarget instanceof Node && interactive.contains(event.relatedTarget)) return;
      setCursorVariant("default");
      setCursorText("");
    };

    const onPointerLeave = () => {
      setIsVisible(false);
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    };
    const onPointerEnter = () => {
      mouseX = window.innerWidth / 2;
      mouseY = window.innerHeight / 2;
      cursorX = mouseX;
      cursorY = mouseY;
      writeCursorPosition();
      setIsVisible(true);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerover", onPointerOver, { passive: true });
    document.addEventListener("pointerout", onPointerOut, { passive: true });
    window.addEventListener("blur", onPointerLeave);
    window.addEventListener("focus", onPointerEnter);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointerout", onPointerOut);
      window.removeEventListener("blur", onPointerLeave);
      window.removeEventListener("focus", onPointerEnter);
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, []);

  if (!isVisible) return null;

  return (
    <div
      ref={cursorRef}
      aria-hidden="true"
      className="fixed left-0 top-0 z-50 flex items-center justify-center pointer-events-none"
    >
      <div
        style={CURSOR_STYLES[cursorVariant]}
        className="flex h-4 w-4 items-center justify-center rounded-full border border-white/50 shadow-lg shadow-blue-500/20 backdrop-blur-xs transition-[transform,background-color,border-color] duration-200 ease-out"
      >
        {cursorText && (
          <span className="font-mono text-[7px] font-black uppercase tracking-widest text-white">
            {cursorText}
          </span>
        )}
      </div>
    </div>
  );
}

export default InteractiveCursor;
