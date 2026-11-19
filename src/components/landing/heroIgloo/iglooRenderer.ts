import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Fog, LineBasicMaterial, LineSegments,
  PerspectiveCamera, Points, PointsMaterial, Scene, ShaderMaterial, Sprite, SpriteMaterial,
  Vector3, WebGLRenderer,
} from "three";
import { buildConstellation, makeGlowTexture, PALETTE } from "../heroCinematic/scene";
import { buildCameraJourney, easeJourney, makeRng } from "./journey";
import { advanceHeroCamera, heroPixelRatio } from "./renderPolicy";

const nodeVertex = `
          attribute float aSize;
          attribute float aPhase;
          uniform float uTime;
          varying vec3 vColor;
          void main() {
            vColor = color;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            float pulse = 0.72 + 0.28 * sin(uTime * 1.7 + aPhase);
            gl_PointSize = min(120.0, aSize * pulse * (320.0 / max(0.3, -mv.z)));
            gl_Position = projectionMatrix * mv;
          }
        `;
const nodeFragment = `
          uniform sampler2D uTex;
          varying vec3 vColor;
          void main() {
            vec4 t = texture2D(uTex, gl_PointCoord);
            if (t.a < 0.02) discard;
            gl_FragColor = vec4(vColor, t.a);
          }
        `;
const dustVertex = `
          attribute float aSpd;
          attribute float aPhase;
          uniform float uTime;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            p.y = mod(p.y + 8.0 + uTime * aSpd, 16.0) - 8.0;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vAlpha = 0.62 + 0.38 * sin(uTime * 0.8 + aPhase);
            gl_PointSize = 0.35 * (320.0 / max(1.0, -mv.z)) * vAlpha;
            gl_Position = projectionMatrix * mv;
          }
        `;
const dustFragment = `
          uniform sampler2D uTex;
          uniform vec3 uColor;
          varying float vAlpha;
          void main() {
            vec4 sprite = texture2D(uTex, gl_PointCoord);
            if (sprite.a < 0.02) discard;
            gl_FragColor = vec4(uColor, sprite.a * vAlpha * 0.5);
          }
        `;

const additive = { transparent: true, depthWrite: false, blending: AdditiveBlending } as const;

function geometry(positions: Float32Array, attributes: Record<string, Float32Array> = {}) {
  const g = new BufferGeometry().setAttribute("position", new BufferAttribute(positions, 3));
  for (const [name, values] of Object.entries(attributes)) {
    g.setAttribute(name, new BufferAttribute(values, name === "color" ? 3 : 1));
  }
  return g;
}

export type HeroRenderer = { seek: (progress: number) => void; dispose: () => void };

/** The sole WebGL context is the actual renderer. Defensive setup and teardown
 * leave the HTML/CSS poster intact on denied, lost or invalid contexts. */
export function mountIgloo(
  canvas: HTMLCanvasElement,
  { quality, initialProgress, onReady, onFailure }: {
    quality: number; initialProgress: number; onReady: () => void; onFailure: () => void;
  },
): HeroRenderer {
  const context = canvas.getContext("webgl2", {
    alpha: false, antialias: quality >= 0.8, powerPreference: "low-power",
    stencil: false, failIfMajorPerformanceCaveat: true,
  });
  if (!context) throw new Error("Hero WebGL unavailable");
  const releaseContext = () => {
    if (!context.isContextLost()) context.getExtension("WEBGL_lose_context")?.loseContext();
  };
  const cleanups: (() => void)[] = [releaseContext];
  let frame = 0;
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (frame) cancelAnimationFrame(frame);
    for (const cleanup of cleanups.reverse()) cleanup();
  }
  try {
    const renderer = new WebGLRenderer({ canvas, context });
    cleanups.push(() => renderer.dispose());
    const scene = new Scene();
    scene.background = new Color(PALETTE.bg);
    scene.fog = new Fog(PALETTE.bg, 8, 34);
    const camera = new PerspectiveCamera(60, 1, 0.1, 120);
    const { path, look } = buildCameraJourney();
    const position = new Vector3();
    const target = new Vector3();
    const glow = makeGlowTexture();
    const uTime = { value: 0 };
    cleanups.push(() => glow.dispose());
    const data = buildConstellation({
      count: Math.round(150 + 210 * quality), radius: 8.6, linkDist: 3, maxLinksPerNode: 3, seed: 11,
    });

    const nodes = new Points(geometry(data.positions, { color: data.colors, aSize: data.sizes, aPhase: data.phases }),
      new ShaderMaterial({ ...additive, vertexColors: true, uniforms: { uTime, uTex: { value: glow } },
        vertexShader: nodeVertex, fragmentShader: nodeFragment }));
    const web = new LineSegments(geometry(data.linePositions, { color: data.lineColors }),
      new LineBasicMaterial({ ...additive, opacity: 0.42, vertexColors: true }));
    const count = Math.round(90 * quality);
    const dustPos = new Float32Array(count * 3), speed = new Float32Array(count), phase = new Float32Array(count);
    const rng = makeRng(909);
    for (let i = 0; i < count; i++) {
      dustPos[i * 3] = (rng() - 0.5) * 26;
      dustPos[i * 3 + 1] = (rng() - 0.5) * 16;
      dustPos[i * 3 + 2] = (rng() - 0.5) * 26;
      speed[i] = 0.15 + rng() * 0.35;
      phase[i] = rng() * Math.PI * 2;
    }
    const dust = new Points(geometry(dustPos, { aSpd: speed, aPhase: phase }), new ShaderMaterial({ ...additive,
      uniforms: { uTime, uTex: { value: glow }, uColor: { value: new Color(PALETTE.sky) } },
      vertexShader: dustVertex, fragmentShader: dustFragment }));
    const streaks = new Float32Array(220 * 3);
    const random = makeRng(4242);
    for (let i = 0; i < streaks.length; i += 3) {
      const a = random() * Math.PI * 2;
      const r = 1.5 + random() * 6;
      streaks[i] = Math.cos(a) * r;
      streaks[i + 1] = (random() - 0.5) * 10;
      streaks[i + 2] = Math.sin(a) * r - 4 - random() * 10;
    }
    const warp = new Points(geometry(streaks), new PointsMaterial({ ...additive,
      color: PALETTE.sky, map: glow, size: 0.5, opacity: 0 }));
    for (const layer of [nodes, web, dust, warp]) {
      layer.frustumCulled = false;
      scene.add(layer);
      cleanups.push(() => { layer.geometry.dispose(); layer.material.dispose(); });
    }
    const outer = new Sprite(new SpriteMaterial({ ...additive, map: glow, color: PALETTE.blue, opacity: 0.55 }));
    const inner = new Sprite(new SpriteMaterial({ ...additive, map: glow, color: "#ffffff", opacity: 0.95 }));
    scene.add(outer, inner);
    cleanups.push(() => { outer.material.dispose(); inner.material.dispose(); });

    let current = easeJourney(initialProgress);
    let goal = current;
    let last = 0, ready = false, resized = true;
    let resolutionScale = 1, slowFrames = 0, width = 0, height = 0;
    const fail = () => { dispose(); onFailure(); };
    function schedule() {
      if (!disposed && !frame && document.visibilityState !== "hidden") frame = requestAnimationFrame(draw);
    }
    function draw(now: number) {
      frame = 0;
      if (disposed || document.visibilityState === "hidden") return;
      if (context!.isContextLost()) { fail(); return; }
      const elapsed = last ? now - last : 16;
      last = now;
      try {
        // Fixed geometry: on sustained slow scroll frames only the pixel count
        // falls. No React updates, re-uploads, or resolution oscillation.
        if (ready && elapsed > 25 && elapsed < 120) slowFrames++;
        else slowFrames = Math.max(0, slowFrames - 1);
        if (slowFrames >= 12 && resolutionScale > 0.72) {
          resolutionScale = Math.max(0.72, resolutionScale * 0.85);
          resized = true;
          slowFrames = 0;
        }
        if (resized) {
          const w = canvas.clientWidth, h = canvas.clientHeight;
          if (!w || !h) { last = 0; return; }
          renderer.setDrawingBufferSize(w, h, heroPixelRatio(w, h, window.devicePixelRatio, quality) * resolutionScale);
          width = w; height = h;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          resized = false;
        }
        current = advanceHeroCamera(current, goal, elapsed);
        // Animate the same layers while the camera flies, not on a permanent clock.
        uTime.value = current * 11;
        path.getPointAt(current, position);
        look.getPointAt(current, target);
        camera.position.copy(position);
        camera.lookAt(target);
        dust.rotation.y = uTime.value * 0.02;
        const pulse = 1 + Math.sin(uTime.value * 0.9) * 0.07;
        inner.scale.setScalar(2.6 * pulse);
        outer.scale.setScalar(7.5 * pulse);
        warp.material.opacity = Math.max(0, (current - 0.6) / 0.4) * 0.5;
        warp.visible = warp.material.opacity > 0.01;
        renderer.render(scene, camera);
        if (!ready) { ready = true; onReady(); }
        if (current !== goal) schedule();
        else { last = 0; slowFrames = 0; }
      } catch { fail(); }
    }
    const resize = () => {
      if (canvas.clientWidth === width && canvas.clientHeight === height && !resized) return;
      resized = true;
      schedule();
    };
    const windowResize = () => { resized = true; schedule(); };
    const visibility = () => {
      if (document.visibilityState === "hidden") {
        if (frame) cancelAnimationFrame(frame);
        frame = 0; last = 0;
      } else if (!ready || resized || goal !== current) schedule();
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(canvas);
    window.addEventListener("resize", windowResize, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    canvas.addEventListener("webglcontextlost", fail);
    cleanups.push(() => {
      observer?.disconnect();
      window.removeEventListener("resize", windowResize);
      document.removeEventListener("visibilitychange", visibility);
      canvas.removeEventListener("webglcontextlost", fail);
    });
    schedule();
    return { dispose, seek(progress) {
      goal = easeJourney(progress);
      if (goal !== current) schedule();
    } };
  } catch (error) { dispose(); throw error; }
}
