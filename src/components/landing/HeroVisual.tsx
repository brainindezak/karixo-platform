"use client";

// ─── KARIXO LIVE NETWORK ──────────────────────────────────────────────────
// An abstract, living network that visualises how a real service flows
// through the marketplace:
//
//   مشتری → درخواست → متخصص → پرداخت امن → تکمیل خدمت
//
// Implementation notes:
//   - 100% inline SVG + Framer Motion. No external assets.
//   - Uses the existing KARIXO design-system tokens.
//   - The existing KarixoLogo remains at the centre.
//   - The centre logo container intentionally uses a transparent,
//     softly-tinted surface so it blends naturally with the landing hero.
//   - Desktop gets a max 5° parallax tilt; disabled on touch / coarse
//     pointers and when the user prefers reduced motion.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useReducedMotion,
  AnimatePresence,
} from "framer-motion";
import { KarixoLogo } from "@/components/ui/KarixoLogo";

/** SVG viewBox is a square so the visual scales cleanly at any size. */
const VIEW = 400;

type NodeKind =
  | "client"
  | "request"
  | "specialist"
  | "payment"
  | "done"
  | "relay";

interface NetworkNode {
  id: string;
  x: number;
  y: number;
  r: number;
  kind: NodeKind;
  label?: string;
}

/** Accent colour per node kind — all from the design system. */
const NODE_COLOR: Record<NodeKind, string> = {
  client: "#3b82f6",
  request: "#3b82f6",
  specialist: "#f59e0b",
  payment: "#22c55e",
  done: "#22c55e",
  relay: "#3f3f46",
};

// The five story nodes are laid out around the centre logo.
const NODES: NetworkNode[] = [
  { id: "client", x: 72, y: 108, r: 7, kind: "client", label: "مشتری" },
  { id: "request", x: 196, y: 46, r: 6, kind: "request", label: "درخواست" },
  {
    id: "specialist",
    x: 330,
    y: 122,
    r: 7,
    kind: "specialist",
    label: "متخصص",
  },
  {
    id: "payment",
    x: 306,
    y: 288,
    r: 7,
    kind: "payment",
    label: "پرداخت امن",
  },
  {
    id: "done",
    x: 118,
    y: 320,
    r: 7,
    kind: "done",
    label: "تکمیل خدمت",
  },

  // Ambient relay nodes
  { id: "r1", x: 40, y: 214, r: 3.5, kind: "relay" },
  { id: "r2", x: 132, y: 176, r: 3, kind: "relay" },
  { id: "r3", x: 268, y: 68, r: 3, kind: "relay" },
  { id: "r4", x: 366, y: 208, r: 3.5, kind: "relay" },
  { id: "r5", x: 214, y: 344, r: 3, kind: "relay" },
  { id: "r6", x: 258, y: 216, r: 3, kind: "relay" },
  { id: "r7", x: 146, y: 250, r: 3, kind: "relay" },
];

const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));

/** Static mesh — the calm infrastructure layer behind everything. */
const MESH_LINKS: [string, string][] = [
  ["client", "r2"],
  ["r2", "request"],
  ["request", "r3"],
  ["r3", "specialist"],
  ["specialist", "r4"],
  ["r4", "payment"],
  ["payment", "r6"],
  ["r6", "r7"],
  ["r7", "done"],
  ["done", "r5"],
  ["r5", "payment"],
  ["client", "r1"],
  ["r1", "done"],
  ["r2", "r7"],
  ["r6", "specialist"],
];

/** The repeating service story. */
const STORY_PATH: string[] = [
  "client",
  "request",
  "specialist",
  "payment",
  "done",
];

/** Live activity ticker copy. */
const ACTIVITY_EVENTS = [
  { text: "درخواست جدید ثبت شد", color: "#3b82f6" },
  { text: "متخصص پیشنهاد ارسال کرد", color: "#f59e0b" },
  { text: "پرداخت امن انجام شد", color: "#22c55e" },
  { text: "خدمت تکمیل شد", color: "#22c55e" },
];

/** Seconds each story edge stays lit. */
const STEP_DURATION = 1.5;

/** Pause after the full story before it loops again. */
const CYCLE_GAP = 1.2;

const CYCLE_LENGTH = STORY_PATH.length * STEP_DURATION + CYCLE_GAP;

function useIsFinePointer() {
  const [isFine, setIsFine] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mq = window.matchMedia("(pointer: fine)");

    const update = () => setIsFine(mq.matches);

    update();

    mq.addEventListener("change", update);

    return () => mq.removeEventListener("change", update);
  }, []);

  return isFine;
}

export function HeroVisual() {
  const prefersReducedMotion = useReducedMotion();
  const isFinePointer = useIsFinePointer();
  const containerRef = useRef<HTMLDivElement>(null);

  // Parallax is opt-in: desktop pointers only, and never with reduced motion.
  const parallaxEnabled = isFinePointer && !prefersReducedMotion;

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);

  const springConfig = {
    stiffness: 60,
    damping: 20,
    mass: 0.6,
  };

  const smoothX = useSpring(pointerX, springConfig);
  const smoothY = useSpring(pointerY, springConfig);

  // Hard-capped at 5 degrees.
  const rotateY = useTransform(smoothX, [-0.5, 0.5], [-5, 5]);
  const rotateX = useTransform(smoothY, [-0.5, 0.5], [5, -5]);

  const handlePointerMove = (
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (!parallaxEnabled || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();

    pointerX.set(
      (event.clientX - rect.left) / rect.width - 0.5
    );

    pointerY.set(
      (event.clientY - rect.top) / rect.height - 0.5
    );
  };

  const resetPointer = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  // Rotating activity ticker.
  const [eventIndex, setEventIndex] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion) return;

    const timer = setInterval(() => {
      setEventIndex(
        (i) => (i + 1) % ACTIVITY_EVENTS.length
      );
    }, 7000);

    return () => clearInterval(timer);
  }, [prefersReducedMotion]);

  // Pre-compute story edges once.
  const storyEdges = useMemo(
    () =>
      STORY_PATH.slice(0, -1).map((from, i) => ({
        from: NODE_BY_ID.get(from)!,
        to: NODE_BY_ID.get(STORY_PATH[i + 1])!,
        step: i,
      })),
    []
  );

  const activeEvent = ACTIVITY_EVENTS[eventIndex];

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetPointer}
      className="relative mx-auto aspect-square w-full max-w-[420px]"
      style={{ perspective: 1000 }}
    >
      <motion.div
        className="relative h-full w-full"
        style={
          parallaxEnabled
            ? {
                rotateX,
                rotateY,
                transformStyle: "preserve-3d",
              }
            : undefined
        }
      >
        {/* Soft ambient glow behind the whole network */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[18%] rounded-full bg-accent/10 blur-3xl"
        />

        {/* ── The network itself ─────────────────────────────────────── */}
        <svg
          viewBox={`0 0 ${VIEW} ${VIEW}`}
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label="شبکه زنده کاریکسو: جریان یک خدمت از ثبت درخواست تا تکمیل"
        >
          <defs>
            {/* Gradient used by the travelling pulse */}
            <radialGradient id="karixoPulse">
              <stop
                offset="0%"
                stopColor="#fafafa"
                stopOpacity="0.9"
              />
              <stop
                offset="60%"
                stopColor="#3b82f6"
                stopOpacity="0.5"
              />
              <stop
                offset="100%"
                stopColor="#3b82f6"
                stopOpacity="0"
              />
            </radialGradient>
          </defs>

          {/* Static mesh links */}
          <g stroke="#27272a" strokeWidth="1">
            {MESH_LINKS.map(([a, b]) => {
              const from = NODE_BY_ID.get(a)!;
              const to = NODE_BY_ID.get(b)!;

              return (
                <line
                  key={`${a}-${b}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                />
              );
            })}
          </g>

          {/* Story edges */}
          <g fill="none" strokeLinecap="round">
            {storyEdges.map(({ from, to, step }) => {
              const delay = step * STEP_DURATION;

              return (
                <motion.line
                  key={`story-${from.id}-${to.id}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={NODE_COLOR[to.kind]}
                  strokeWidth="1.75"
                  initial={{
                    pathLength: 0,
                    opacity: 0,
                  }}
                  animate={
                    prefersReducedMotion
                      ? {
                          pathLength: 1,
                          opacity: 0.35,
                        }
                      : {
                          pathLength: [0, 1, 1, 0],
                          opacity: [0, 0.75, 0.75, 0],
                        }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : {
                          duration: CYCLE_LENGTH,
                          times: [
                            delay / CYCLE_LENGTH,
                            (delay +
                              STEP_DURATION * 0.55) /
                              CYCLE_LENGTH,
                            (delay +
                              STEP_DURATION * 1.4) /
                              CYCLE_LENGTH,
                            (delay +
                              STEP_DURATION * 1.9) /
                              CYCLE_LENGTH,
                          ],
                          repeat: Infinity,
                          ease: "easeInOut",
                        }
                  }
                />
              );
            })}
          </g>

          {/* Travelling pulse */}
          {!prefersReducedMotion &&
            storyEdges.map(({ from, to, step }) => {
              const delay = step * STEP_DURATION;

              return (
                <motion.circle
                  key={`pulse-${from.id}-${to.id}`}
                  r="7"
                  fill="url(#karixoPulse)"
                  initial={{
                    cx: from.x,
                    cy: from.y,
                    opacity: 0,
                  }}
                  animate={{
                    cx: [from.x, to.x],
                    cy: [from.y, to.y],
                    opacity: [0, 1, 1, 0],
                  }}
                  transition={{
                    duration: STEP_DURATION,
                    delay,
                    repeat: Infinity,
                    repeatDelay:
                      CYCLE_LENGTH - STEP_DURATION,
                    ease: "easeInOut",
                    opacity: {
                      times: [0, 0.15, 0.85, 1],
                    },
                  }}
                />
              );
            })}

          {/* Nodes */}
          <g>
            {NODES.map((node, i) => {
              const color = NODE_COLOR[node.kind];
              const isStory = node.kind !== "relay";
              const storyStep = STORY_PATH.indexOf(
                node.id
              );

              return (
                <g key={node.id}>
                  {/* Halo */}
                  {isStory && !prefersReducedMotion && (
                    <motion.circle
                      cx={node.x}
                      cy={node.y}
                      r={node.r}
                      fill={color}
                      initial={{
                        scale: 1,
                        opacity: 0,
                      }}
                      animate={{
                        scale: [1, 2.6, 1],
                        opacity: [0, 0.25, 0],
                      }}
                      style={{
                        transformOrigin: `${node.x}px ${node.y}px`,
                      }}
                      transition={{
                        duration:
                          STEP_DURATION * 1.2,
                        delay:
                          Math.max(storyStep, 0) *
                          STEP_DURATION,
                        repeat: Infinity,
                        repeatDelay:
                          CYCLE_LENGTH -
                          STEP_DURATION * 1.2,
                        ease: "easeOut",
                      }}
                    />
                  )}

                  {/* Node dot */}
                  <motion.circle
                    cx={node.x}
                    cy={node.y}
                    r={node.r}
                    fill={
                      isStory
                        ? "#18181b"
                        : color
                    }
                    stroke={color}
                    strokeWidth={
                      isStory ? 2 : 1
                    }
                    initial={{
                      opacity: isStory ? 1 : 0.5,
                    }}
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : {
                            opacity: isStory
                              ? [0.85, 1, 0.85]
                              : [0.35, 0.6, 0.35],
                          }
                    }
                    transition={{
                      duration:
                        3 + (i % 4) * 0.5,
                      repeat: Infinity,
                      ease: "easeInOut",
                      delay: i * 0.25,
                    }}
                  />
                </g>
              );
            })}
          </g>
        </svg>

        {/* ── Story labels ───────────────────────────────────────────── */}
        {NODES.filter((n) => n.label).map(
          (node, i) => {
            const isLeftSide =
              node.x < VIEW / 2;

            return (
              <motion.div
                key={`label-${node.id}`}
                className="pointer-events-none absolute"
                style={{
                  top: `${(node.y / VIEW) * 100}%`,
                  left: `${(node.x / VIEW) * 100}%`,
                  transform: `translate(${
                    isLeftSide
                      ? "-50%"
                      : "-50%"
                  }, -220%)`,
                }}
                initial={{
                  opacity: 0,
                  y: 4,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                transition={{
                  delay: 0.3 + i * 0.12,
                  duration: 0.5,
                }}
              >
                <span
                  className="whitespace-nowrap rounded-full border border-border
                    bg-surface/90 px-2.5 py-1 text-[10px]
                    font-medium text-text-secondary backdrop-blur-sm"
                >
                  {node.label}
                </span>
              </motion.div>
            );
          }
        )}

        {/* ── Centre logo ────────────────────────────────────────────── */}
        <motion.div
          className="absolute inset-[34%] flex items-center justify-center"
          animate={
            prefersReducedMotion
              ? undefined
              : { y: [0, -6, 0] }
          }
          transition={{
            duration: 6,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        >
          {/* Soft logo glow.
              Kept subtle so it blends with the landing background. */}
          <motion.div
            aria-hidden="true"
            className="absolute inset-[-8%] rounded-full bg-accent/10 blur-3xl"
            animate={
              prefersReducedMotion
                ? undefined
                : {
                    opacity: [0.45, 0.7, 0.45],
                    scale: [0.98, 1.05, 0.98],
                  }
            }
            transition={{
              duration: 5,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          />

          {/* Logo surface.
              IMPORTANT:
              No opaque bg-surface here.
              The transparent/soft surface lets the logo visually merge
              with the actual landing-page background. */}
          <motion.div
            className="relative flex h-full w-full items-center justify-center
              rounded-full border border-white/[0.08]
              bg-white/[0.025]
              shadow-[0_0_50px_rgba(59,130,246,0.12)]
              backdrop-blur-[2px]"
            animate={
              prefersReducedMotion
                ? undefined
                : {
                    scale: [0.98, 1.02, 0.98],
                  }
            }
            transition={{
              duration: 5,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          >
            <KarixoLogo
              size={140}
              withWordmark={false}
              className="h-[70%] w-[70%] justify-center [&_svg]:h-full [&_svg]:w-full"
            />
          </motion.div>
        </motion.div>
      </motion.div>

      {/* ── Live activity ticker ────────────────────────────────────── */}
      <div className="absolute inset-x-0 -bottom-2 flex justify-center">
        <div
          className="flex h-8 items-center gap-2 rounded-full border border-border
            bg-surface/90 px-3 backdrop-blur-sm"
        >
          <span className="relative flex h-1.5 w-1.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
          </span>

          <AnimatePresence mode="wait">
            <motion.span
              key={eventIndex}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{
                duration: 0.45,
                ease: "easeInOut",
              }}
              className="whitespace-nowrap text-[11px] text-text-secondary"
              style={{
                color: activeEvent.color,
              }}
            >
              {activeEvent.text}
            </motion.span>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}