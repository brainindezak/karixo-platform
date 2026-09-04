// ─── KARIXO HERO — "Trust Constellation" geometry & palette ─────────────────
// Pure math helpers (no React, no three side-effects at import) so the scene is
// deterministic, testable, and cheap. Everything is precomputed once and fed to
// static buffers — the render loop only rotates/drifts, it never rebuilds.

import * as THREE from "three";

/** Brand palette (deep space + Karixo blues, a few violet / emerald accents). */
export const PALETTE = {
  bg: "#050507",
  blue: "#2563eb",
  bright: "#60a5fa",
  sky: "#93c5fd",
  violet: "#7c3aed",
  emerald: "#34d399",
} as const;

export interface ConstellationData {
  /** Flat xyz positions of every node. */
  positions: Float32Array;
  /** Per-node rgb (halo tint). */
  colors: Float32Array;
  /** Per-node halo size. */
  sizes: Float32Array;
  /** Line segment positions (pairs of xyz). */
  linePositions: Float32Array;
  /** Line segment colors (matched to endpoints, faded). */
  lineColors: Float32Array;
  /** Per-node twinkle phase (radians) so pulses are desynchronised. */
  phases: Float32Array;
  /** Indices of the brighter "active deal" nodes that pulse. */
  activeIdx: number[];
  count: number;
}

/** Deterministic pseudo-random so the layout is stable across renders. */
function mulberry32(seed: number) {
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
 * Build a spherical-shell constellation: nodes on a Fibonacci sphere (even,
 * organic distribution) with slight radial jitter, then connect near neighbours
 * into a glowing web. All work happens once.
 */
export function buildConstellation(opts: {
  count: number;
  radius: number;
  linkDist: number;
  maxLinksPerNode: number;
  seed?: number;
}): ConstellationData {
  const { count, radius, linkDist, maxLinksPerNode } = opts;
  const rand = mulberry32(opts.seed ?? 1337);

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const activeIdx: number[] = [];

  const golden = Math.PI * (3 - Math.sqrt(5)); // golden angle
  const cBlue = new THREE.Color(PALETTE.blue);
  const cBright = new THREE.Color(PALETTE.bright);
  const cSky = new THREE.Color(PALETTE.sky);
  const cViolet = new THREE.Color(PALETTE.violet);
  const cEmerald = new THREE.Color(PALETTE.emerald);

  const pts: THREE.Vector3[] = [];

  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2; // 1 → -1
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    const jitter = 0.86 + rand() * 0.28; // organic radial variation
    const rad = radius * jitter;
    const x = Math.cos(theta) * r * rad;
    const z = Math.sin(theta) * r * rad;
    const yy = y * rad;
    positions[i * 3] = x;
    positions[i * 3 + 1] = yy;
    positions[i * 3 + 2] = z;
    pts.push(new THREE.Vector3(x, yy, z));

    // Colour weighting: mostly Karixo blues, a sprinkle of violet/emerald
    // "verified / active" accents.
    const roll = rand();
    let col: THREE.Color;
    let size: number;
    if (roll > 0.93) {
      col = cEmerald.clone(); // active deal
      size = 0.55 + rand() * 0.25;
      activeIdx.push(i);
    } else if (roll > 0.82) {
      col = cViolet.clone();
      size = 0.4 + rand() * 0.2;
    } else if (roll > 0.5) {
      col = cBright.clone().lerp(cSky, rand() * 0.5);
      size = 0.34 + rand() * 0.22;
    } else {
      col = cBlue.clone().lerp(cBright, rand() * 0.6);
      size = 0.28 + rand() * 0.2;
    }
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
    sizes[i] = size;
    phases[i] = rand() * Math.PI * 2;
  }

  // Build the web: connect each node to its nearest neighbours within linkDist.
  const linePos: number[] = [];
  const lineCol: number[] = [];
  const seen = new Set<string>();
  const lineTint = new THREE.Color(PALETTE.bright);

  for (let i = 0; i < count; i++) {
    // Gather candidates with distances.
    const cand: { j: number; d: number }[] = [];
    for (let j = 0; j < count; j++) {
      if (j === i) continue;
      const d = pts[i].distanceTo(pts[j]);
      if (d < linkDist) cand.push({ j, d });
    }
    cand.sort((a, b) => a.d - b.d);
    let links = 0;
    for (const c of cand) {
      if (links >= maxLinksPerNode) break;
      const key = i < c.j ? `${i}_${c.j}` : `${c.j}_${i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      links++;
      // Endpoints.
      linePos.push(
        positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2],
        positions[c.j * 3], positions[c.j * 3 + 1], positions[c.j * 3 + 2]
      );
      // Closer links glow a touch brighter.
      const a = 1 - c.d / linkDist;
      const g = lineTint.clone().multiplyScalar(0.35 + a * 0.5);
      lineCol.push(g.r, g.g, g.b, g.r, g.g, g.b);
    }
  }

  return {
    positions,
    colors,
    sizes,
    linePositions: new Float32Array(linePos),
    lineColors: new Float32Array(lineCol),
    phases,
    activeIdx,
    count,
  };
}

/** Radial soft-glow sprite texture (fake bloom, no post pass). */
export function makeGlowTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(
    size / 2, size / 2, 0,
    size / 2, size / 2, size / 2
  );
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.2, "rgba(255,255,255,0.85)");
  g.addColorStop(0.45, "rgba(180,210,255,0.35)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Lightweight WebGL capability probe (SSR-safe). */
export function hasWebGL(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    return !!(
      c.getContext("webgl2") ||
      c.getContext("webgl") ||
      c.getContext("experimental-webgl")
    );
  } catch {
    return false;
  }
}
