"use client";

// ─── KARIXO HERO — Cinematic 3D scene ("Trust Constellation") ───────────────
// A living network of luminous specialist-nodes orbiting a glowing core,
// woven together by threads of light. The camera drifts slowly on an orbit and
// responds gently to the pointer for parallax depth. Cinematic fog gives real
// depth; additive halos fake bloom cheaply (no post-processing pass).
//
// Performance: geometry is built ONCE and uploaded to static buffers; the frame
// loop only rotates the group and animates cheap uniforms. PerformanceMonitor
// auto-drops node count / pixel ratio if the device struggles, and the parent
// pauses the loop entirely when the hero scrolls out of view.

import { useMemo, useRef, useState, useCallback } from "react";
import { Canvas, useFrame, type RootState } from "@react-three/fiber";
import { PerformanceMonitor, AdaptiveDpr, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import {
  buildConstellation,
  makeGlowTexture,
  PALETTE,
  type ConstellationData,
} from "./scene";

// ── Node halos — a Points cloud with a soft round sprite + additive blend. ──
function Nodes({ data, glow }: { data: ConstellationData; glow: THREE.Texture }) {
  const ref = useRef<THREE.Points>(null);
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
    () => ({ uTime: { value: 0 }, uTex: { value: glow }, uScale: { value: 1 } }),
    [glow]
  );

  useFrame((state) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      // Keep point size roughly constant in screen space across DPRs.
      matRef.current.uniforms.uScale.value = state.viewport.height;
    }
  });

  return (
    <points ref={ref} geometry={geom} frustumCulled={false}>
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={`
          attribute float aSize;
          attribute float aPhase;
          uniform float uTime;
          uniform float uScale;
          varying vec3 vColor;
          void main() {
            vColor = color;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            // Gentle twinkle.
            float pulse = 0.75 + 0.25 * sin(uTime * 1.6 + aPhase);
            gl_PointSize = aSize * pulse * (300.0 / -mv.z);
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
        vertexColors
      />
    </points>
  );
}

// ── The web of light between nodes. ─────────────────────────────────────────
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
        opacity={0.5}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </lineSegments>
  );
}

// ── Glowing platform core at the centre. ────────────────────────────────────
function Core({ glow }: { glow: THREE.Texture }) {
  const ref = useRef<THREE.Sprite>(null);
  useFrame((s) => {
    if (ref.current) {
      const k = 1 + Math.sin(s.clock.elapsedTime * 0.9) * 0.06;
      ref.current.scale.setScalar(6.5 * k);
    }
  });
  return (
    <sprite ref={ref}>
      <spriteMaterial
        map={glow}
        color={PALETTE.bright}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        opacity={0.9}
      />
    </sprite>
  );
}

// ── Rotating group + cinematic camera drift & pointer parallax. ─────────────
function Rig({ children }: { children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const target = useRef({ x: 0, y: 0 });

  useFrame((state: RootState, delta) => {
    const t = state.clock.elapsedTime;
    if (group.current) {
      // Slow, continuous self-rotation — the "living network".
      group.current.rotation.y += delta * 0.05;
      group.current.rotation.x = Math.sin(t * 0.12) * 0.12;
    }
    // Pointer parallax (very gentle), eased toward the target.
    const px = state.pointer.x * 1.6;
    const py = state.pointer.y * 1.0;
    target.current.x += (px - target.current.x) * 0.04;
    target.current.y += (py - target.current.y) * 0.04;
    // Slow orbital camera breathing on top of the parallax. Read the camera
    // from the frame state (not a render-time closure) so it is only touched
    // inside the imperative loop.
    const cam = state.camera;
    const orbit = t * 0.06;
    cam.position.x = Math.sin(orbit) * 2.2 + target.current.x;
    cam.position.y = 1.2 + target.current.y;
    cam.position.z = 15 + Math.cos(orbit) * 1.2;
    cam.lookAt(0, 0, 0);
  });

  return <group ref={group}>{children}</group>;
}

function SceneContents({ quality }: { quality: number }) {
  // Node budget scales with the resolved quality (1 = full, down to ~0.45).
  const count = Math.round(THREE.MathUtils.lerp(120, 320, quality));
  const glow = useMemo(() => makeGlowTexture(), []);
  const data = useMemo(
    () =>
      buildConstellation({
        count,
        radius: 8.2,
        linkDist: 3.1,
        maxLinksPerNode: 3,
        seed: 7,
      }),
    [count]
  );

  return (
    <>
      <color attach="background" args={[PALETTE.bg]} />
      <fog attach="fog" args={[PALETTE.bg, 12, 30]} />
      <Rig>
        <Core glow={glow} />
        <Web data={data} />
        <Nodes data={data} glow={glow} />
        <Sparkles
          count={Math.round(60 * quality)}
          scale={[22, 14, 22]}
          size={2.2}
          speed={0.3}
          opacity={0.5}
          color={PALETTE.sky}
        />
      </Rig>
    </>
  );
}

export default function HeroCinematicScene({
  onReady,
}: {
  onReady?: () => void;
}) {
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
        depth: true,
      }}
      camera={{ position: [0, 1.2, 15], fov: 55, near: 0.1, far: 100 }}
      onCreated={handleCreated}
      style={{ width: "100%", height: "100%", display: "block" }}
    >
      <PerformanceMonitor
        onIncline={() => setQuality((q) => Math.min(1, q + 0.15))}
        onDecline={() => setQuality((q) => Math.max(0.45, q - 0.2))}
      >
        <SceneContents quality={quality} />
      </PerformanceMonitor>
      <AdaptiveDpr pixelated />
    </Canvas>
  );
}
