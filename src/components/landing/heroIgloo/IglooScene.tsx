"use client";

// ─── KARIXO HERO (igloo-style) — scroll-driven cinematic fly-through ─────────
// The camera flies along a Catmull-Rom curve as the user scrolls, diving from a
// wide establishing shot THROUGH a web of luminous specialist-nodes toward a
// glowing platform core. Depth fog, additive halos (cheap fake bloom), drifting
// light-dust and a subtle warp-streak near the end give it the igloo.inc feel.
//
// Dependencies: ONLY `three` + `@react-three/fiber` (both declared deps). We
// deliberately avoid `@react-three/drei` — it was never a declared dependency,
// so relying on it would break a clean `npm ci` deploy. The few drei helpers we
// needed (adaptive quality, dust, dpr cap) are re-implemented inline below.
//
// Performance: all geometry is built once into static buffers. The frame loop
// only (a) eases the camera along the precomputed curve toward the scroll value
// and (b) animates a couple of uniforms. A lightweight FPS monitor drops node
// count / DPR on weak GPUs; the parent unmounts the canvas off-screen.

import { useMemo, useRef, useState, useCallback } from "react";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import * as THREE from "three";
import {
  buildConstellation,
  makeGlowTexture,
  PALETTE,
  type ConstellationData,
} from "../heroCinematic/scene";
import { scrollBus, progressBus, easeJourney, buildCameraJourney, makeRng } from "./journey";

// ── Node halos — Points cloud, round soft sprite, additive blend. ───────────
function Nodes({ data, glow }: { data: ConstellationData; glow: THREE.Texture }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
    g.setAttribute("color", new THREE.BufferAttribute(data.colors, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(data.sizes, 1));
    g.setAttribute("aPhase", new THREE.BufferAttribute(data.phases, 1));
    return g;
  }, [data]);

  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uTex: { value: glow } }),
    [glow]
  );

  useFrame((s) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = s.clock.elapsedTime;
  });

  return (
    <points geometry={geom} frustumCulled={false}>
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexColors
        vertexShader={`
          attribute float aSize;
          attribute float aPhase;
          uniform float uTime;
          varying vec3 vColor;
          void main() {
            vColor = color;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            float pulse = 0.72 + 0.28 * sin(uTime * 1.7 + aPhase);
            gl_PointSize = aSize * pulse * (320.0 / -mv.z);
            gl_Position = projectionMatrix * mv;
          }
        `}
        fragmentShader={`
          uniform sampler2D uTex;
          varying vec3 vColor;
          void main() {
            vec4 t = texture2D(uTex, gl_PointCoord);
            if (t.a < 0.02) discard;
            gl_FragColor = vec4(vColor, t.a);
          }
        `}
      />
    </points>
  );
}

// ── Web of light between nodes. ─────────────────────────────────────────────
function Web({ data }: { data: ConstellationData }) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(data.linePositions, 3));
    g.setAttribute("color", new THREE.BufferAttribute(data.lineColors, 3));
    return g;
  }, [data]);
  return (
    <lineSegments geometry={geom} frustumCulled={false}>
      <lineBasicMaterial
        vertexColors
        transparent
        opacity={0.42}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </lineSegments>
  );
}

// ── Drifting light-dust (replaces drei <Sparkles/>). ────────────────────────
function Dust({ glow, quality }: { glow: THREE.Texture; quality: number }) {
  const ref = useRef<THREE.Points>(null);
  const count = Math.round(90 * quality);
  const geom = useMemo(() => {
    const rng = makeRng(909);
    const pos = new Float32Array(count * 3);
    const spd = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() - 0.5) * 26;
      pos[i * 3 + 1] = (rng() - 0.5) * 16;
      pos[i * 3 + 2] = (rng() - 0.5) * 26;
      spd[i] = 0.15 + rng() * 0.35;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSpd", new THREE.BufferAttribute(spd, 1));
    return g;
  }, [count]);

  useFrame((s, delta) => {
    const p = geom.getAttribute("position") as THREE.BufferAttribute;
    const spd = geom.getAttribute("aSpd") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + spd.getX(i) * delta;
      if (y > 8) y = -8;
      p.setY(i, y);
    }
    p.needsUpdate = true;
    if (ref.current) ref.current.rotation.y = s.clock.elapsedTime * 0.02;
  });

  return (
    <points ref={ref} geometry={geom} frustumCulled={false}>
      <pointsMaterial
        map={glow}
        color={PALETTE.sky}
        size={0.35}
        sizeAttenuation
        transparent
        opacity={0.5}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

// ── Glowing platform core (billboarded sprite pair for depth). ──────────────
function Core({ glow }: { glow: THREE.Texture }) {
  const inner = useRef<THREE.Sprite>(null);
  const outer = useRef<THREE.Sprite>(null);
  useFrame((s) => {
    const k = 1 + Math.sin(s.clock.elapsedTime * 0.9) * 0.07;
    if (inner.current) inner.current.scale.setScalar(2.6 * k);
    if (outer.current) outer.current.scale.setScalar(7.5 * k);
  });
  return (
    <group>
      <sprite ref={outer}>
        <spriteMaterial
          map={glow}
          color={PALETTE.blue}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          opacity={0.55}
        />
      </sprite>
      <sprite ref={inner}>
        <spriteMaterial
          map={glow}
          color={"#ffffff"}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          opacity={0.95}
        />
      </sprite>
    </group>
  );
}

// ── Warp streaks that intensify as we dive toward the core (end of scroll). ─
function Warp({ glow }: { glow: THREE.Texture }) {
  const ref = useRef<THREE.Points>(null);
  const matRef = useRef<THREE.PointsMaterial>(null);
  const geom = useMemo(() => {
    const N = 220;
    const rng = makeRng(4242);
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = rng() * Math.PI * 2;
      const r = 1.5 + rng() * 6;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = (rng() - 0.5) * 10;
      pos[i * 3 + 2] = Math.sin(a) * r - 4 - rng() * 10;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  useFrame(() => {
    const p = progressBus.current;
    const a = THREE.MathUtils.clamp((p - 0.6) / 0.4, 0, 1);
    if (matRef.current) matRef.current.opacity = a * 0.5;
    if (ref.current) ref.current.visible = a > 0.02;
  });
  return (
    <points ref={ref} geometry={geom} frustumCulled={false} visible={false}>
      <pointsMaterial
        ref={matRef}
        map={glow}
        color={PALETTE.sky}
        size={0.5}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        opacity={0}
      />
    </points>
  );
}

// ── Camera fly-through driven by the scroll bus. ────────────────────────────
function FlyCamera() {
  const { path, look } = useMemo(() => buildCameraJourney(), []);
  const eased = useRef(0);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const tgt = useMemo(() => new THREE.Vector3(), []);
  const lookAt = useMemo(() => new THREE.Vector3(), []);

  useFrame((state: RootState, delta) => {
    const raw = easeJourney(scrollBus.current);
    eased.current += (raw - eased.current) * Math.min(1, delta * 3.2);
    progressBus.current = eased.current;

    const cam = state.camera;
    path.getPointAt(THREE.MathUtils.clamp(eased.current, 0, 1), pos);
    look.getPointAt(THREE.MathUtils.clamp(eased.current, 0, 1), lookAt);

    const t = state.clock.elapsedTime;
    const px = state.pointer.x * 0.6;
    const py = state.pointer.y * 0.4;
    cam.position.set(
      pos.x + Math.sin(t * 0.25) * 0.25 + px,
      pos.y + Math.cos(t * 0.2) * 0.2 + py,
      pos.z
    );
    tgt.lerp(lookAt, 0.1);
    cam.lookAt(tgt);
  });
  return null;
}

// ── Lightweight FPS monitor → adjusts quality + DPR (replaces drei). ────────
function QualityGovernor({ onQuality }: { onQuality: (q: number) => void }) {
  const { gl } = useThree();
  const acc = useRef({ t: 0, frames: 0, q: 1, cooldown: 0 });

  useFrame((_s, delta) => {
    const a = acc.current;
    a.t += delta;
    a.frames += 1;
    a.cooldown -= delta;
    if (a.t >= 1) {
      const fps = a.frames / a.t;
      a.t = 0;
      a.frames = 0;
      if (a.cooldown <= 0) {
        let next = a.q;
        if (fps < 40 && a.q > 0.5) next = Math.max(0.5, a.q - 0.25);
        else if (fps > 55 && a.q < 1) next = Math.min(1, a.q + 0.25);
        if (next !== a.q) {
          a.q = next;
          a.cooldown = 2; // avoid oscillation
          // Scale the renderer DPR with quality (cap 1.8, floor 1).
          const dpr = THREE.MathUtils.lerp(1, 1.8, next);
          gl.setPixelRatio(Math.min(dpr, window.devicePixelRatio || 1));
          onQuality(next);
        }
      }
    }
  });
  return null;
}

function SceneContents({
  quality,
  onQuality,
}: {
  quality: number;
  onQuality: (q: number) => void;
}) {
  const count = Math.round(THREE.MathUtils.lerp(150, 360, quality));
  const glow = useMemo(() => makeGlowTexture(), []);
  const data = useMemo(
    () =>
      buildConstellation({
        count,
        radius: 8.6,
        linkDist: 3.0,
        maxLinksPerNode: 3,
        seed: 11,
      }),
    [count]
  );

  return (
    <>
      <color attach="background" args={[PALETTE.bg]} />
      <fog attach="fog" args={[PALETTE.bg, 8, 34]} />
      <FlyCamera />
      <QualityGovernor onQuality={onQuality} />
      <group>
        <Core glow={glow} />
        <Web data={data} />
        <Nodes data={data} glow={glow} />
        <Warp glow={glow} />
        <Dust glow={glow} quality={quality} />
      </group>
    </>
  );
}

export default function IglooScene({ onReady }: { onReady?: () => void }) {
  const [quality, setQuality] = useState(1);
  const handleCreated = useCallback(() => onReady?.(), [onReady]);

  return (
    <Canvas
      dpr={[1, 1.8]}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        stencil: false,
      }}
      camera={{ position: [0, 2.4, 25], fov: 60, near: 0.1, far: 120 }}
      onCreated={handleCreated}
      style={{ width: "100%", height: "100%", display: "block" }}
    >
      <SceneContents quality={quality} onQuality={setQuality} />
    </Canvas>
  );
}
