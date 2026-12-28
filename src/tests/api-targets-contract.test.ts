import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// ─── CLIENT TARGET CONTRACT ──────────────────────────────────────────────────
// Every literal URL the client code navigates or fetches to must resolve to a
// real route. Handler-level tests import route modules directly, so they
// never exercise HTTP routing — a mistyped fetch path (e.g.
// `/api/specialists/me/invitations/respond` when the POST lives on
// `/api/specialists/me/invitations`) shipped a permanently-404 button while
// its disposable test stayed green. This scan closes that blind spot:
//   1. fetch()/apiFetch()/apiRequest() literals starting with /api must match
//      a real src/app/api/**/route.ts pattern;
//   2. href literals starting with / must match a page route or an API route
//      (the activity-log CSV export is an <a href> to an API route).
// Dynamic segments match positionally on either side: route `[id]` segments
// and client template `${...}` segments are both wildcards.

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

function segmentsOf(path: string): string[] {
  return path.split("/").filter(Boolean);
}

function isWildcard(segment: string): boolean {
  return (segment.startsWith("[") && segment.endsWith("]")) || segment.includes("${");
}

function matchesAny(patterns: string[][], path: string): boolean {
  const target = segmentsOf(path);
  return patterns.some(
    (pattern) =>
      pattern.length === target.length &&
      pattern.every((seg, i) => isWildcard(seg) || isWildcard(target[i]) || seg === target[i]),
  );
}

// Page patterns: src/app/**/page.tsx with route groups (… ) removed.
const pagePatterns: string[][] = [];
for (const file of walk("src/app")) {
  if (!file.endsWith("page.tsx")) continue;
  const rel = file.slice("src/app/".length, -"/page.tsx".length);
  const segs = segmentsOf(rel).filter((seg) => !(seg.startsWith("(") && seg.endsWith(")")));
  pagePatterns.push(segs);
}

// API patterns: src/app/api/**/route.ts.
const apiPatterns: string[][] = [];
for (const file of walk("src/app/api")) {
  if (!file.endsWith("route.ts")) continue;
  const rel = file.slice("src/app/api/".length, -"/route.ts".length);
  apiPatterns.push(["api", ...segmentsOf(rel)]);
}

const allPatterns = [...pagePatterns, ...apiPatterns];

// Client-side sources only: API route handlers and test fixtures legitimately
// mention paths that are not browser navigation/fetch targets.
const clientFiles = walk("src").filter(
  (file) =>
    !file.includes("/app/api/") &&
    !file.startsWith("src/tests/") &&
    !file.includes(".test."),
);

const FETCH_RE = /\b(?:fetch|apiFetch|apiRequest)\s*\(\s*(["'`])(\/api[^"'`]*)\1/g;
const HREF_RE = /\bhref\s*[:=]\s*(?:\{\s*)?(["'`])(\/[^"'`]*)\1/g;
const ASSET_RE = /\.(?:ico|png|jpe?g|svg|webp|xml|txt|json|pdf|woff2?|css)$/i;

function scan(re: RegExp, accept: (raw: string) => string | null): string[] {
  const bad: string[] = [];
  for (const file of clientFiles) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(re)) {
      const raw = match[2];
      const path = accept(raw);
      if (!path) continue;
      if (!matchesAny(allPatterns, path)) bad.push(`${file} -> ${raw.split(/[?#]/)[0]}`);
    }
  }
  return bad;
}

test("client fetch targets resolve to real API routes", () => {
  const bad = scan(FETCH_RE, (raw) => {
    const path = raw.split(/[?#]/)[0].replace(/\/$/, "") || "/";
    return path.startsWith("/api") ? path : null;
  });
  assert.deepEqual(bad, [], `unresolved fetch targets:\n${bad.join("\n")}`);
});

test("internal href targets resolve to a page or API route", () => {
  const bad = scan(HREF_RE, (raw) => {
    const path = raw.split(/[?#]/)[0];
    if (!path.startsWith("/") || path.startsWith("//")) return null;
    if (ASSET_RE.test(path)) return null; // public/ files and generated metadata
    return path === "" ? "/" : path;
  });
  assert.deepEqual(bad, [], `unresolved href targets:\n${bad.join("\n")}`);
});
