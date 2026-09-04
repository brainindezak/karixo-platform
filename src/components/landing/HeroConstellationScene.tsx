"use client";

// ─── KARIXO HERO — "صورت فلکی کاریکسو" (WebGL constellation) ─────────────────
// A single continuous GPU particle field whose formation is driven by the
// hero's scroll progress (0 → 1). One story, four beats:
//   0.00–0.26  Ignition   — scattered nebula converges into the brand «K».
//   0.30–0.56  Network    — the K disperses into a living constellation of
//                            specialist nodes; connective lines fade in.
//   0.56–0.74  Trust      — a protected-exchange core brightens at the centre.
//   0.74–1.00  Marketplace— the camera pulls back, the whole network settles.
//
// Everything is one THREE.Points draw + one LineSegments draw. Positions for
// the three key formations (scatter / K / sphere) live in vertex attributes and
// are interpolated in the shader, so morphing costs nothing on the CPU. Scroll
// progress is read from a ref inside useFrame and damped toward, so the motion
// stays smooth and never janks with the raw scroll signal.

import React, { useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

export interface HeroSceneConfig {
  /** particle count — tuned per device class */
  count: number;
  /** max device pixel ratio for the renderer */
  maxDpr: number;
  /** number of connective line segments in the network beat */
  lineCount: number;
  /** enable subtle pointer parallax (desktop only) */
  parallax: boolean;
}

// Deterministic PRNG (mulberry32). Using a seeded generator instead of
// Math.random keeps geometry generation a PURE function of `count` — stable
// across re-renders and compliant with React 19's purity rules — while still
// producing an organic, non-repeating-looking distribution.
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLOR_DEEP = new THREE.Color("#2563eb"); // brand accent
const COLOR_BRIGHT = new THREE.Color("#60a5fa"); // bright accent (text-safe)
const COLOR_VIOLET = new THREE.Color("#7c3aed"); // logo violet sheen
const COLOR_CORE = new THREE.Color("#cfe4ff"); // hot core / bloom

// ─── Formation generators ───────────────────────────────────────────────────

/** Fibonacci sphere with mild radius jitter — the "network" constellation. */
function makeSphere(count: number, radius: number, rng: () => number): Float32Array {
  const arr = new Float32Array(count * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    const jitter = 0.82 + rng() * 0.28;
    const rad = radius * jitter;
    arr[i * 3] = Math.cos(theta) * r * rad;
    arr[i * 3 + 1] = y * rad;
    arr[i * 3 + 2] = Math.sin(theta) * r * rad;
  }
  return arr;
}

/** A dispersed nebula shell — the starting scatter. */
function makeScatter(count: number, rng: () => number): Float32Array {
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = rng();
    const v = rng();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const rad = 6.5 + rng() * 7.5;
    arr[i * 3] = Math.sin(phi) * Math.cos(theta) * rad;
    arr[i * 3 + 1] = Math.cos(phi) * rad * 0.7;
    arr[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rad - 2.0;
  }
  return arr;
}

/** Procedural Karixo «K» point cloud (bar + two arms), centered, depth-aware. */
function makeK(count: number, rng: () => number): Float32Array {
  const arr = new Float32Array(count * 3);
  const SX = 1.75;
  const SY = 1.7;
  const DEPTH = 0.22;

  // Weighted regions: vertical bar, upper arm, lower arm.
  const barEnd = Math.floor(count * 0.42);
  const upEnd = barEnd + Math.floor(count * 0.29);

  const barX0 = -0.72;
  const barX1 = -0.42;
  const joinX = -0.42;
  const joinY = 0.02;
  const upTip = { x: 0.78, y: 1.0 };
  const lowTip = { x: 0.78, y: -1.0 };
  const armThick = 0.16;

  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    if (i < barEnd) {
      // vertical bar
      x = barX0 + rng() * (barX1 - barX0);
      y = -1.0 + rng() * 2.0;
    } else if (i < upEnd) {
      // upper diagonal arm
      const t = rng();
      const bx = joinX + (upTip.x - joinX) * t;
      const by = joinY + (upTip.y - joinY) * t;
      const off = (rng() - 0.5) * armThick;
      x = bx + off;
      y = by + off * 0.4;
    } else {
      // lower diagonal arm
      const t = rng();
      const bx = joinX + (lowTip.x - joinX) * t;
      const by = joinY + (lowTip.y - joinY) * t;
      const off = (rng() - 0.5) * armThick;
      x = bx + off;
      y = by - off * 0.4;
    }
    arr[i * 3] = x * SX;
    arr[i * 3 + 1] = y * SY;
    arr[i * 3 + 2] = (rng() - 0.5) * DEPTH * 2;
  }
  return arr;
}

// ─── The particle field ─────────────────────────────────────────────────────

function Constellation({
  config,
  progressRef,
  pointerRef,
}: {
  config: HeroSceneConfig;
  progressRef: React.MutableRefObject<number>;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
}) {
  const { count, lineCount, parallax } = config;
  const groupRef = useRef<THREE.Group>(null);
  const pointsMat = useRef<THREE.ShaderMaterial>(null);
  const lineMat = useRef<THREE.LineBasicMaterial>(null);
  const { size } = useThree();

  // Damped state (kept in refs so it survives re-renders without re-allocating).
  const damped = useRef({ p: 0, camZ: 5.4, camX: 0, camY: 0 });

  const geo = useMemo(() => {
    const rng = makeRng(0x9e3779b9 ^ count);
    const scatter = makeScatter(count, rng);
    const kShape = makeK(count, rng);
    const sphere = makeSphere(count, 2.35, rng);

    const rand = new Float32Array(count);
    const sizes = new Float32Array(count);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      rand[i] = rng();
      // a few "hero" particles are noticeably larger
      sizes[i] = (rng() < 0.08 ? 3.4 : 1.4) + rng() * 1.3;
      seed[i] = rng() * Math.PI * 2;
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(scatter, 3));
    g.setAttribute("aK", new THREE.BufferAttribute(kShape, 3));
    g.setAttribute("aSphere", new THREE.BufferAttribute(sphere, 3));
    g.setAttribute("aRand", new THREE.BufferAttribute(rand, 1));
    g.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    return g;
  }, [count]);

  // Connective lines built on the sphere formation (short-range neighbours).
  const lineGeo = useMemo(() => {
    const rng = makeRng(0x1b873593 ^ lineCount);
    const sphere = geo.getAttribute("aSphere") as THREE.BufferAttribute;
    const n = sphere.count;
    const positions: number[] = [];
    let made = 0;
    let guard = 0;
    const maxGuard = lineCount * 40;
    while (made < lineCount && guard < maxGuard) {
      guard++;
      const a = Math.floor(rng() * n);
      const b = Math.floor(rng() * n);
      if (a === b) continue;
      const ax = sphere.getX(a);
      const ay = sphere.getY(a);
      const az = sphere.getZ(a);
      const bx = sphere.getX(b);
      const by = sphere.getY(b);
      const bz = sphere.getZ(b);
      const d = Math.hypot(ax - bx, ay - by, az - bz);
      if (d > 1.15) continue; // only near neighbours
      positions.push(ax, ay, az, bx, by, bz);
      made++;
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(positions), 3)
    );
    return lg;
  }, [geo, lineCount]);

  // Explicit GPU resource disposal on unmount — prevents buffer/VRAM leaks
  // when the SPA navigates away from the landing page.
  React.useEffect(() => {
    return () => {
      geo.dispose();
      lineGeo.dispose();
    };
  }, [geo, lineGeo]);

  const uniforms = useMemo(
    () => ({
      uScatterToK: { value: 0 },
      uKtoSphere: { value: 0 },
      uTrust: { value: 0 },
      uReveal: { value: 0 },
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uColorDeep: { value: COLOR_DEEP.clone() },
      uColorBright: { value: COLOR_BRIGHT.clone() },
      uColorViolet: { value: COLOR_VIOLET.clone() },
      uColorCore: { value: COLOR_CORE.clone() },
    }),
    []
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const d = damped.current;

    // Frame-rate independent damping toward the raw scroll progress.
    const k = 1 - Math.pow(0.0016, dt); // ~ smooth, ~0.12/frame @60
    d.p += (progressRef.current - d.p) * k;
    const p = d.p;

    const smoothstep = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };

    const scatterToK = smoothstep(0.0, 0.26, p);
    const kToSphere = smoothstep(0.3, 0.56, p);
    const trust = smoothstep(0.54, 0.7, p) * (1 - smoothstep(0.84, 1.0, p));
    const reveal = smoothstep(0.72, 1.0, p);

    if (pointsMat.current) {
      const u = pointsMat.current.uniforms;
      u.uScatterToK.value = scatterToK;
      u.uKtoSphere.value = kToSphere;
      u.uTrust.value = trust;
      u.uReveal.value = reveal;
      u.uTime.value = state.clock.elapsedTime;
    }
    if (lineMat.current) {
      // Lines only read once particles have mostly reached the sphere.
      const vis = smoothstep(0.42, 0.6, p) * (0.55 + 0.45 * (1 - reveal * 0.5));
      lineMat.current.opacity = vis * 0.5;
    }

    if (groupRef.current) {
      const g = groupRef.current;
      // Gentle continuous rotation + a scroll-linked sweep.
      g.rotation.y = state.clock.elapsedTime * 0.045 + p * 0.9;
      g.rotation.x = Math.sin(state.clock.elapsedTime * 0.15) * 0.06 + p * 0.12;
      const s = 0.9 + kToSphere * 0.1 + reveal * 0.06;
      g.scale.setScalar(s);
    }

    // Camera dolly: push in as the K forms, pull back for the reveal.
    const cam = state.camera;
    let targetZ = 5.4;
    targetZ -= scatterToK * 0.5; // push in on ignition
    targetZ += kToSphere * 1.35; // pull out into the network
    targetZ += reveal * 1.15; // final pull-back reveal
    let targetX = 0;
    let targetY = 0;
    if (parallax) {
      targetX = pointerRef.current.x * 0.5;
      targetY = pointerRef.current.y * 0.32;
    }
    const ck = 1 - Math.pow(0.004, dt);
    d.camZ += (targetZ - d.camZ) * ck;
    d.camX += (targetX - d.camX) * ck;
    d.camY += (targetY - d.camY) * ck;
    cam.position.set(d.camX, d.camY, d.camZ);
    cam.lookAt(0, 0, 0);
  });

  // keep pixel-ratio uniform in sync (affects perspective point sizing)
  React.useEffect(() => {
    if (pointsMat.current) {
      pointsMat.current.uniforms.uPixelRatio.value = Math.min(
        typeof window !== "undefined" ? window.devicePixelRatio : 1,
        config.maxDpr
      );
    }
  }, [size, config.maxDpr]);

  return (
    <group ref={groupRef}>
      <points geometry={geo}>
        <shaderMaterial
          ref={pointsMat}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          depthTest={false}
          blending={THREE.AdditiveBlending}
          vertexShader={VERT}
          fragmentShader={FRAG}
        />
      </points>
      <lineSegments geometry={lineGeo}>
        <lineBasicMaterial
          ref={lineMat}
          color={COLOR_BRIGHT}
          transparent
          opacity={0}
          depthWrite={false}
          depthTest={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>
    </group>
  );
}

const VERT = /* glsl */ `
  attribute vec3 aK;
  attribute vec3 aSphere;
  attribute float aRand;
  attribute float aSize;
  attribute float aSeed;

  uniform float uScatterToK;
  uniform float uKtoSphere;
  uniform float uTrust;
  uniform float uReveal;
  uniform float uTime;
  uniform float uPixelRatio;

  varying float vMix;
  varying float vGlow;

  void main() {
    // scatter -> K -> sphere
    vec3 pK = mix(position, aK, uScatterToK);
    vec3 p = mix(pK, aSphere, uKtoSphere);

    // organic idle drift (subtle, larger while scattered)
    float driftAmp = mix(0.10, 0.03, uKtoSphere);
    p.x += sin(uTime * 0.6 + aSeed) * driftAmp * aRand;
    p.y += cos(uTime * 0.5 + aSeed * 1.3) * driftAmp * aRand;
    p.z += sin(uTime * 0.4 + aSeed * 0.7) * driftAmp * aRand;

    // trust beat: inner particles get pulled slightly toward the core & pulse
    float distC = length(p);
    float inner = smoothstep(1.9, 0.2, distC);
    float pulse = 0.5 + 0.5 * sin(uTime * 2.2 + aSeed);
    p *= 1.0 - uTrust * inner * 0.10 * pulse;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // perspective-correct point size
    float base = aSize * (1.0 + uScatterToK * 0.25);
    gl_PointSize = base * uPixelRatio * (300.0 / -mvPosition.z);

    // colour + glow varyings
    vMix = clamp(aRand * 0.6 + uKtoSphere * 0.3, 0.0, 1.0);
    vGlow = uTrust * inner * (0.6 + 0.4 * pulse) + uReveal * 0.15;
  }
`;

const FRAG = /* glsl */ `
  precision highp float;

  uniform vec3 uColorDeep;
  uniform vec3 uColorBright;
  uniform vec3 uColorViolet;
  uniform vec3 uColorCore;

  varying float vMix;
  varying float vGlow;

  void main() {
    // soft circular sprite
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    float alpha = smoothstep(0.5, 0.02, d);
    if (alpha <= 0.001) discard;

    vec3 col = mix(uColorDeep, uColorBright, vMix);
    col = mix(col, uColorViolet, smoothstep(0.6, 1.0, vMix) * 0.5);
    // hot core for the trust beat / reveal
    col = mix(col, uColorCore, clamp(vGlow, 0.0, 1.0));

    float intensity = 0.85 + vGlow * 0.8;
    gl_FragColor = vec4(col * intensity, alpha);
  }
`;

// ─── Public canvas wrapper ──────────────────────────────────────────────────

export default function HeroConstellationScene({
  config,
  progressRef,
  pointerRef,
  active = true,
  onReady,
}: {
  config: HeroSceneConfig;
  progressRef: React.MutableRefObject<number>;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  /** When false the render loop is paused (hero scrolled off-screen). */
  active?: boolean;
  onReady?: () => void;
}) {
  return (
    <Canvas
      className="!absolute inset-0"
      dpr={[1, config.maxDpr]}
      // Pause the entire rAF loop when the hero is not on screen → zero GPU/CPU
      // cost while the user reads the rest of the page (and on battery).
      frameloop={active ? "always" : "never"}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
        failIfMajorPerformanceCaveat: false,
      }}
      camera={{ position: [0, 0, 5.4], fov: 52, near: 0.1, far: 100 }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        onReady?.();
      }}
    >
      <Constellation
        config={config}
        progressRef={progressRef}
        pointerRef={pointerRef}
      />
    </Canvas>
  );
}
