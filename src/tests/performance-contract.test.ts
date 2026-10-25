// ─── PERFORMANCE CONTRACT — idle work stays idle ───────────────────────────
// These deterministic checks guard the hottest paths without requiring a
// browser/GPU. Browser paint/FPS checks remain the e2e suite's responsibility.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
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
const scene = read("src/components/landing/heroIgloo/IglooScene.tsx");
const webgl = read("src/components/landing/heroCinematic/webgl.ts");
const smoothScroll = read("src/components/landing/SmoothScrollProvider.tsx");
const cursor = read("src/components/ui/PremiumCursor.tsx");
const home = read("src/components/landing/HomeClient.tsx");
const bento = read("src/components/landing/InteractiveBentoShowcase.tsx");
const feed = read("src/components/landing/LiveCommunityFeed.tsx");
const countUp = read("src/components/landing/CountUp.tsx");

console.log("\n⚡ Performance contracts");
console.log("=".repeat(58));

check(
  "the hero defers WebGL capability detection until browser idle",
  /requestIdleCallback/.test(hero) && /timeout:\s*1200/.test(hero)
);
check(
  "the Three.js scene is a true async chunk, not a preloaded next/dynamic import",
  /await import\("\.\/heroIgloo\/IglooScene"\)/.test(hero) &&
    !/import\s+dynamic\s+from/.test(hero) &&
    !/from\s+["']\.\/heroCinematic\/scene["']|from\s+["']\.\/heroIgloo\/journey["']/.test(hero)
);
check(
  "the WebGL probe releases its temporary context",
  /WEBGL_lose_context/.test(webgl) && /loseContext\(\)/.test(webgl)
);
check(
  "the scene starts with a device-budgeted quality and DPR",
  /initialGpuQuality/.test(hero) && /initialQuality/.test(scene) && /window\.devicePixelRatio/.test(scene) && /quality === 0 \|\| !hasWebGL/.test(hero)
);
check(
  "dust animation changes a uniform instead of rewriting the position buffer",
  /uniforms\.uTime\.value/.test(scene) &&
    !/getAttribute\("position"\)[\s\S]{0,180}\.setY\(/.test(scene) &&
    !/p\.needsUpdate\s*=\s*true/.test(scene)
);
check(
  "the FPS governor can downshift without exceeding the device's ceiling",
  /fps < 48/.test(scene) && /fps > 57/.test(scene) && /maxQuality/.test(scene)
);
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
  "the live activity ticker pauses on mobile, hidden tabs and reduced motion",
  /min-width:\s*640px/.test(feed) && /prefers-reduced-motion:\s*reduce/.test(feed) &&
    /visibilityState\s*!==\s*"visible"/.test(feed)
);
check(
  "server-rendered counters contain their real value (not zero placeholders)",
  /useState\(end\)/.test(countUp) && /setValue\(0\)/.test(countUp)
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
