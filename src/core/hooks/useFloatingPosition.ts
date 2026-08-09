"use client";

// ─── KARIXO FLOATING POSITION ──────────────────────────────────────────────
// Computes a fixed-position box anchored to a trigger element:
//   - width always equals the trigger's width
//   - opens downward by default, flips upward when there isn't enough room
//   - height is clamped into the 300–350px "sweet spot" (never more than
//     PREFERRED_MAX_HEIGHT, shrinks further only if the viewport is tight)
//   - recalculates on scroll (capture phase, so nested scroll containers
//     such as a Modal/Drawer body are also tracked) and on resize
//
// This is the single source of truth for "where does the dropdown go" so
// every picker in the project positions itself identically.

import { useCallback, useLayoutEffect, useState, type RefObject } from "react";

export interface FloatingPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  placement: "bottom" | "top";
}

const GAP = 6;
const VIEWPORT_MARGIN = 8;
/** Sits inside the requested 300–350px range. */
const PREFERRED_MAX_HEIGHT = 320;
const MIN_USABLE_HEIGHT = 160;

export function useFloatingPosition(
  triggerRef: RefObject<HTMLElement | null>,
  open: boolean
): FloatingPosition | null {
  const [position, setPosition] = useState<FloatingPosition | null>(null);

  const recalculate = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;

    const spaceBelow = viewportHeight - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;

    const openBelow = spaceBelow >= MIN_USABLE_HEIGHT || spaceBelow >= spaceAbove;
    const available = openBelow ? spaceBelow : spaceAbove;
    const maxHeight = Math.max(120, Math.min(PREFERRED_MAX_HEIGHT, available));

    const left = Math.min(
      Math.max(VIEWPORT_MARGIN, rect.left),
      Math.max(VIEWPORT_MARGIN, viewportWidth - rect.width - VIEWPORT_MARGIN)
    );

    setPosition({
      left,
      width: rect.width,
      maxHeight,
      placement: openBelow ? "bottom" : "top",
      top: openBelow ? rect.bottom + GAP : undefined,
      bottom: openBelow ? undefined : viewportHeight - rect.top + GAP,
    });
  }, [triggerRef]);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    recalculate();
    window.addEventListener("resize", recalculate);
    // capture:true so scrolling inside a Modal/Drawer's own scroll container
    // (not just window scroll) also triggers a reposition.
    window.addEventListener("scroll", recalculate, true);

    return () => {
      window.removeEventListener("resize", recalculate);
      window.removeEventListener("scroll", recalculate, true);
    };
  }, [open, recalculate]);

  return position;
}
