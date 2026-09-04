// ─── KARIXO HERO (igloo-style) — scroll bridge + camera journey ─────────────
// A module-level scroll bus lets the DOM scroll value reach the R3F render loop
// WITHOUT triggering React re-renders on every scroll tick: the DOM writes
// `scrollBus.current` from a framer-motion event, the scene reads it inside
// useFrame and eases toward it. This is what makes the fly-through buttery.

import * as THREE from "three";

export const scrollBus = { current: 0 };
/** Eased camera-flight progress (0→1), written by the scene, read by effects. */
export const progressBus = { current: 0 };

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Deterministic PRNG (mulberry32) — pure, seedable, no Math.random. */
export function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Cinematic camera path: starts far outside the network looking in, then dives
 * THROUGH the web of light toward the glowing core — an igloo.inc-style flight.
 * Sampled by eased scroll progress (0 → 1).
 */
export function buildCameraJourney() {
  const path = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0.0, 2.4, 25.0), // 0.00 — wide establishing shot
      new THREE.Vector3(-4.2, 3.4, 16.5), // ~0.25 — bank left, approach
      new THREE.Vector3(3.6, -1.2, 9.2), //  ~0.50 — dive through the web
      new THREE.Vector3(-2.0, 0.8, 4.6), //  ~0.75 — sweep toward core
      new THREE.Vector3(0.0, 0.0, 2.7), //   1.00 — intimate core reveal
    ],
    false,
    "catmullrom",
    0.5
  );

  // Where the camera looks — mostly the core, with a gentle lead so turns feel
  // motivated rather than locked.
  const look = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, 0.5, 0),
      new THREE.Vector3(0.6, 0.2, -1),
      new THREE.Vector3(-0.4, -0.2, -1.5),
      new THREE.Vector3(0.2, 0.0, -1),
      new THREE.Vector3(0, 0, -0.5),
    ],
    false,
    "catmullrom",
    0.5
  );

  return { path, look };
}

/** Ease the raw scroll a touch so beats breathe (smoothstep). */
export function easeJourney(p: number): number {
  const x = clamp01(p);
  return x * x * (3 - 2 * x);
}
