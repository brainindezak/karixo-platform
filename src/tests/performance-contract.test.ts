// ─── PERFORMANCE CONTRACT — idle work stays idle ───────────────────────────
// These deterministic checks guard the hottest paths without requiring a
// browser/GPU. Browser paint/FPS checks remain the e2e suite's responsibility.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { advanceHeroCamera, heroPixelRatio } from "@/components/landing/heroIgloo/renderPolicy";
import { buildConstellation } from "@/components/landing/heroCinematic/scene";

let passed = 0;
let failed = 0;
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    passed++;
    console.log(`✅ ${name}`);
  } else {
    failed++;
    console.log(`❌ ${name}`, detail ?? "");
  }
}

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const hero = read("src/components/landing/HeroIgloo.tsx");
const scene = read("src/components/landing/heroIgloo/iglooRenderer.ts");
const smoothScroll = read("src/components/landing/SmoothScrollProvider.tsx");
const cursor = read("src/components/ui/PremiumCursor.tsx");
const landingCursor = read("src/components/landing/InteractiveCursor.tsx");
const marquee = read("src/components/landing/LandoMarquee.tsx");
const estimator = read("src/components/landing/InstantPriceEstimator.tsx");
const home = read("src/components/landing/HomeClient.tsx");
const trust = read("src/components/landing/TrustStatsBento.tsx");
const bento = read("src/components/landing/InteractiveBentoShowcase.tsx");
const feed = read("src/components/landing/LiveCommunityFeed.tsx");

console.log("\n⚡ Performance contracts");
console.log("=".repeat(58));

check(
  "the hero waits for load, viewport visibility and browser idle",
  /requestIdleCallback/.test(hero) && /document.readyState !== "complete"/.test(hero) && /IntersectionObserver/.test(hero)
);
check(
  "Three.js is a true async chunk and the renderer has no R3F runtime",
  /await import\("\.\/heroIgloo\/iglooRenderer"\)/.test(hero) &&
    !/import\s+dynamic\s+from|from\s+["']three["']/.test(hero) && !/@react-three\/fiber/.test(scene)
);
check(
  "only the real WebGL context is opened and it is explicitly released",
  /getContext\("webgl2"/.test(scene) && !/hasWebGL/.test(hero) && /loseContext\(\)/.test(scene)
);
check(
  "canvas keeps a hard bound even at 4K, without exceeding the device DPR",
  heroPixelRatio(3840, 2160, 3, 1) ** 2 * 3840 * 2160 <= 2_100_001 && heroPixelRatio(390, 800, 3, 0.35) < 1.25
);
let camera = 0;
for (let i = 0; i < 70; i++) camera = advanceHeroCamera(camera, 1, 16);
check("camera reaches exact rest and stops scheduling", camera === 1 && /if \(current !== goal\) schedule/.test(scene));
check("adaptive quality reduces pixels without rebuilding or re-uploading geometry",
  /resolutionScale \* 0.85/.test(scene) && /uTime.value = current/.test(scene) && !/needsUpdate\s*=/.test(scene));
check(
  "Lenis runs RAF only while it is smoothing a scroll and has no permanent loop",
  /lenis\.on\("virtual-scroll",\s*scheduleFrame\)/.test(smoothScroll) &&
    /lenis\.isScrolling === "smooth"/.test(smoothScroll) &&
    /prefers-reduced-motion: reduce/.test(smoothScroll) &&
    !/function raf\([^)]*\)[\s\S]*requestAnimationFrame\(raf\)/.test(smoothScroll)
);
check(
  "the custom cursor RAF wakes on pointer movement and stops at rest",
  /if \(!raf\) raf = requestAnimationFrame\(animate\)/.test(cursor) &&
    /if \(Math\.abs\(mouseX - cursorX\) > 0\.35[\s\S]*?raf = requestAnimationFrame\(animate\)/.test(cursor) &&
    cursor.indexOf("if (!raf)") < cursor.indexOf('window.addEventListener("mousemove')
);
check(
  "homepage data loading no longer updates the whole page from the hero",
  !/fetch\("\/api\/explore\/specialists"\)/.test(home) && !/setSpecialists/.test(home)
);
check(
  "featured-specialist data waits until its section approaches the viewport",
  /IntersectionObserver/.test(bento) && /rootMargin:\s*"600px 0px"/.test(bento) &&
    /AbortController/.test(bento)
);
check(
  "the fake activity ticker is not rendered or animated without a live event source",
  /return null/.test(feed) && !/setInterval|requestAnimationFrame|framer-motion|TXN-/.test(feed) &&
    !/LiveCommunityFeed/.test(home)
);
check(
  "landing cursor uses delegated pointer events without MutationObserver rescans",
  /pointermove/.test(landingCursor) && /pointerover/.test(landingCursor) &&
    !/MutationObserver|querySelectorAll/.test(landingCursor)
);
check(
  "homepage marquee is static rather than a permanent animation loop",
  !/framer-motion|animate=|requestAnimationFrame|setInterval/.test(marquee)
);
check(
  "homepage price guidance carries no client-side synthetic benchmark table",
  !/CATEGORY_PRICE_RANGES|baseMin|avgOffers|useState/.test(estimator)
);
check(
  "the landing composition and trust block remain server-rendered",
  !/^\"use client\"/m.test(home) && !/^\"use client\"/m.test(trust) && !/CountUp/.test(home)
);

const options = { count: 360, radius: 8.6, linkDist: 3, maxLinksPerNode: 3, seed: 11 };
const start = performance.now();
const first = buildConstellation(options);
const elapsedMs = performance.now() - start;
const second = buildConstellation(options);
check("hero constellation generates inside a generous 250ms main-thread budget", elapsedMs < 250, elapsedMs);
check("hero geometry stays finite and has one position per requested node", first.positions.length === 360 * 3 && first.positions.every(Number.isFinite));
check("hero web geometry is finite and connected as line pairs", first.linePositions.length % 6 === 0 && first.linePositions.every(Number.isFinite));
check(
  "procedural scene data remains deterministic across visits",
  first.positions.every((value, index) => value === second.positions[index]) &&
    first.linePositions.every((value, index) => value === second.linePositions[index])
);

console.log("=".repeat(58));
console.log(failed === 0 ? `🎉 PERFORMANCE: ${passed}/${passed + failed} PASSED\n` : `⚠️ ${failed} FAILED, ${passed} passed\n`);
if (failed > 0) process.exit(1);
