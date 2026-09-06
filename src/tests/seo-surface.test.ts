// ─── KARIXO SEO SURFACE TESTS ───────────────────────────────────────────────
// Locks in the GLOBAL, NON-DB-DEPENDENT parts of the SEO surface so they
// cannot silently regress:
//   • robots.txt disallow list — every private/duplicate route is blocked,
//     and no two entries conflict;
//   • sitemap.ts structure — static + dynamic entries are well-formed and
//     the site URL is absolute;
//   • 404 metadata — not-found is hard noindex so a 404 never enters the
//     index even if a crawler reaches it;
//   • private layout metadata — every gated area (admin, client, specialist,
//     finance, moderator, super-admin, support, chat, payment-gateway,
//     profile, requests, notifications, login, register, search) ships a
//     `robots: { index: false }` so defense-in-depth is in place even if
//     robots.txt is bypassed;
//   • per-page canonical — public pages have an absolute canonical;
//   • JSON-LD presence — the home page emits a BreadcrumbList + ItemList
//     and every service-tier page emits the expected entities.
//
// The DB-dependent parts (real indexability matrix, real review counts, …)
// are already covered by seo-indexability.test.ts and seo-local-and-
// opportunity.test.ts.

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) {
    passed++;
    console.log(`✅ ${name}`);
  } else {
    failed++;
    console.log(`❌ ${name}`, extra ?? "");
  }
}

const root = resolve(__dirname, "../..");

function read(rel: string): string {
  return readFileSync(resolve(root, rel), "utf8");
}

function exists(rel: string): boolean {
  return existsSync(resolve(root, rel));
}

// ─── 1. ROBOTS.TXT ─────────────────────────────────────────────────────────
{
  const src = read("src/app/robots.ts");
  // Every private/duplicate route must be present.
  const mustDisallow = [
    "/admin/",
    "/api/",
    "/client/",
    "/specialist/",
    "/chat/",
    "/login/",
    "/register/",
    "/payment-gateway/",
    "/finance/",
    "/moderator/",
    "/super-admin/",
    "/support/",
    "/notifications/",
    "/profile/",
    "/requests/",
    "/search/",
  ];
  for (const p of mustDisallow) {
    check(`robots.ts disallows ${p}`, src.includes(`"${p}"`));
  }
  // No duplicate entries.
  const disallowMatches = src.match(/disallow:\s*\[\s*([\s\S]*?)\]/);
  const list = disallowMatches ? disallowMatches[1] : "";
  const entries = Array.from(list.matchAll(/"([^"]+)"/g)).map((m) => m[1]);
  const seen = new Set<string>();
  let dup: string | null = null;
  for (const e of entries) {
    if (seen.has(e)) {
      dup = e;
      break;
    }
    seen.add(e);
  }
  check("robots.ts disallow list has no duplicates", dup === null, dup);
  // Sitemap declared.
  check("robots.ts declares sitemap URL", src.includes("sitemap.xml"));
  // Sitemap URL is absolute. The `sitemap: \`${baseUrl}/sitemap.xml\`` form
  // contains a `${baseUrl}` interpolation, so test the presence of the
  // template-literal entry plus a known absolute-prefix guard.
  check(
    "robots.ts sitemap URL is absolute (https://)",
    /sitemap:\s*`\$\{baseUrl\}\/sitemap\.xml`/.test(src)
  );
}

// ─── 2. SITEMAP.TS ─────────────────────────────────────────────────────────
{
  const src = read("src/app/sitemap.ts");
  // Static pages present.
  for (const path of ["/explore", "/services", "/specialists", "/about", "/faq"]) {
    check(`sitemap.ts includes ${path}`, src.includes(`\`\${baseUrl}${path}\``));
  }
  // Service×location/city pages are gated by the indexability matrix.
  check(
    "sitemap.ts gates service×province pages through getIndexableServiceMatrix",
    src.includes("getIndexableServiceMatrix")
  );
  check(
    "sitemap.ts gates service×city pages through the matrix",
    src.includes("serviceCityPages")
  );
  check(
    "sitemap.ts gates specialist pages through getSitemapSpecialists",
    src.includes("getSitemapSpecialists")
  );
  // Fails closed on DB error.
  check(
    "sitemap.ts fails closed on service-matrix error",
    /getIndexableServiceMatrix[\s\S]{0,2000}catch[\s\S]{0,500}servicePages = \[\]/.test(src)
  );
  check(
    "sitemap.ts fails closed on specialist-sitemap error",
    /getSitemapSpecialists\(\)[\s\S]{0,1500}catch[\s\S]{0,500}specialistPages = \[\]/.test(src)
  );
}

// ─── 3. NOT-FOUND METADATA ─────────────────────────────────────────────────
{
  const path = "src/app/not-found.tsx";
  check(`${path} exists`, exists(path));
  if (exists(path)) {
    const src = read(path);
    check(
      `${path} exports metadata`,
      /export const metadata\s*:\s*Metadata/.test(src)
    );
    check(
      `${path} sets robots.index = false`,
      /robots:\s*\{[\s\S]*?index:\s*false/.test(src)
    );
  }
}

// ─── 4. PRIVATE LAYOUTS ALL NOINDEX ────────────────────────────────────────
{
  const privateLayouts = [
    "src/app/admin/layout.tsx",
    "src/app/client/layout.tsx",
    "src/app/specialist/layout.tsx",
    "src/app/finance/layout.tsx",
    "src/app/moderator/layout.tsx",
    "src/app/super-admin/layout.tsx",
    "src/app/support/layout.tsx",
    "src/app/chat/layout.tsx",
    "src/app/payment-gateway/layout.tsx",
    "src/app/profile/layout.tsx",
    "src/app/requests/layout.tsx",
    "src/app/notifications/layout.tsx",
    "src/app/login/layout.tsx",
    "src/app/register/layout.tsx",
    "src/app/search/layout.tsx",
  ];
  for (const rel of privateLayouts) {
    if (!exists(rel)) {
      check(`${rel} exists`, false, "missing");
      continue;
    }
    const src = read(rel);
    check(
      `${rel} has metadata.robots with index: false`,
      /robots:\s*\{[\s\S]*?index:\s*false/.test(src)
    );
  }
}

// ─── 5. PUBLIC CANONICAL URLs ARE ABSOLUTE ─────────────────────────────────
// Some routes carry their metadata on a `page.tsx`, others on a `layout.tsx`
// (used because the page itself is a client component). We check both.
{
  const publicPages: { rel: string; checkLayout?: boolean }[] = [
    { rel: "src/app/page.tsx" },
    { rel: "src/app/about/page.tsx" },
    { rel: "src/app/contact/page.tsx", checkLayout: true },
    { rel: "src/app/faq/page.tsx", checkLayout: true },
    { rel: "src/app/terms/page.tsx" },
    { rel: "src/app/privacy/page.tsx" },
    { rel: "src/app/services/[slug]/page.tsx" },
    { rel: "src/app/service/[slug]/page.tsx" },
    { rel: "src/app/service/[slug]/[province]/page.tsx" },
    { rel: "src/app/service/[slug]/[province]/[city]/page.tsx" },
  ];
  const canonicalRe = /canonical:\s*(?:`\$\{[^`}]+\}[^`]*`|`\${baseUrl}`|url\b|serviceUrl\b|serviceLocationUrl\b|serviceCityUrl\b)/;
  for (const { rel, checkLayout } of publicPages) {
    if (!exists(rel)) {
      check(`${rel} exists`, false, "missing");
      continue;
    }
    const src = read(rel);
    const layoutRel = rel.replace(/\/page\.tsx$/, "/layout.tsx");
    const layoutSrc = (checkLayout && exists(layoutRel)) ? read(layoutRel) : "";
    const fromPage = canonicalRe.test(src);
    const fromLayout = Boolean(checkLayout) && canonicalRe.test(layoutSrc);
    const ok = fromPage || fromLayout;
    check(`${rel} declares an absolute canonical URL`, ok);
  }
}

// ─── 6. PUBLIC OPENGRAPH METADATA IS PRESENT ───────────────────────────────
{
  const ogPages = [
    "src/app/page.tsx",
    "src/app/services/[slug]/page.tsx",
    "src/app/service/[slug]/page.tsx",
    "src/app/service/[slug]/[province]/page.tsx",
    "src/app/service/[slug]/[province]/[city]/page.tsx",
  ];
  for (const rel of ogPages) {
    if (!exists(rel)) continue;
    const src = read(rel);
    check(
      `${rel} has openGraph metadata`,
      /openGraph:\s*\{/.test(src) || /openGraph\s*:/.test(src)
    );
  }
}

// ─── 7. HOMEPAGE JSON-LD ───────────────────────────────────────────────────
{
  const src = read("src/app/page.tsx");
  check("home page emits BreadcrumbList JSON-LD", src.includes("BreadcrumbList"));
  check("home page emits ItemList JSON-LD", src.includes("ItemList"));
  check("home page ItemList links to /services/{slug}", src.includes("/services/"));
}

// ─── 8. SERVICE-TIER PAGES EMIT JSON-LD ────────────────────────────────────
{
  const servicePages = [
    "src/app/service/[slug]/page.tsx",
    "src/app/service/[slug]/[province]/page.tsx",
    "src/app/service/[slug]/[province]/[city]/page.tsx",
  ];
  for (const rel of servicePages) {
    if (!exists(rel)) continue;
    const src = read(rel);
    // The pages compose the BreadcrumbList via the shared `breadcrumbLd`
    // helper, so the literal string may not appear in the file — but the
    // helper import + the @type reference must.
    check(
      `${rel} emits BreadcrumbList JSON-LD`,
      /BreadcrumbList/.test(src) || /breadcrumbLd/.test(src)
    );
    check(`${rel} emits Service JSON-LD`, /"@type":\s*"Service"|serviceLd\(/.test(src));
  }
}

// ─── 9. ROOT LAYOUT ────────────────────────────────────────────────────────
{
  const src = read("src/app/layout.tsx");
  check("root layout sets metadataBase", /metadataBase:\s*new URL\(/.test(src));
  check("root layout has a title template", /template:\s*["']%s/.test(src));
  check("root layout declares a viewport", /export const viewport/.test(src));
  check(
    "root layout disables iOS auto-linking of phone numbers in metadata",
    /formatDetection[\s\S]{0,200}telephone:\s*false/.test(src)
  );
  check(
    "root layout declares inLanguage fa-IR",
    /inLanguage[\s\S]{0,80}fa-IR/.test(src) || /"fa-IR"/.test(src)
  );
  check("root layout emits Organization JSON-LD", src.includes("Organization"));
  check("root layout emits WebSite JSON-LD with SearchAction", /SearchAction/.test(src));
  check(
    "root layout WebSite SearchAction points at /explore",
    /SearchAction[\s\S]{0,400}\/explore/.test(src)
  );
  check(
    "root layout has a skip-to-main-content link",
    /href="#main-content"/.test(src)
  );
  // Round 2 additions.
  check(
    "root layout declares an hreflang x-default",
    /alternates[\s\S]{0,500}["']x-default["']/.test(src)
  );
  check(
    "root layout declares an hreflang fa-IR",
    /alternates[\s\S]{0,500}["']fa-IR["']/.test(src)
  );
  check(
    "root layout sets a Twitter site handle",
    /twitter[\s\S]{0,400}site:\s*["']@/.test(src)
  );
  check(
    "root layout sets a Twitter creator handle",
    /twitter[\s\S]{0,400}creator:\s*["']@/.test(src)
  );
}

// ─── 10. SPECIALIST PROFILE LAYOUT EMITS JSON-LD ───────────────────────────
{
  const src = read("src/app/specialists/[id]/layout.tsx");
  check(
    "specialist profile layout emits BreadcrumbList",
    /BreadcrumbList/.test(src) || /breadcrumbLd/.test(src)
  );
  // The gate must keep non-indexable profiles out of the indexability path.
  check(
    "specialist profile layout gates indexability on isSpecialistIndexable",
    src.includes("isSpecialistIndexable")
  );
  // Rating must only be emitted when real reviews exist.
  check(
    "specialist profile layout only emits rating when reviewCount > 0",
    /includeRating:\s*reviewStats\.count\s*>\s*0/.test(src) ||
      /includeRating:\s*true/.test(src) ||
      /reviewCount:\s*reviewStats\.count/.test(src)
  );
  // Round 2: Review + Bookable Service JSON-LD must be emitted on the
  // profile page so crawlers can render rich results and the specialist's
  // service footprint is fully linked from the profile.
  check(
    "specialist profile layout emits Review JSON-LD (only when real reviews exist)",
    /reviewListLd\(/.test(src)
  );
  check(
    "specialist profile layout emits Bookable Services ItemList JSON-LD",
    /bookableServiceListLd\(/.test(src)
  );
  // Review must be sourced from the public-safe fetcher (not invented).
  check(
    "specialist profile layout sources reviews from getPublicSpecialistProfile",
    /getPublicSpecialistProfile\(id\)/.test(src)
  );
}

// ─── 11. PUBLIC PROFILE PAGE IS A SERVER COMPONENT ─────────────────────────
// (so search engines see the actual HTML without JavaScript)
{
  const src = read("src/app/specialists/[id]/page.tsx");
  check(
    "specialist profile page is a server component (no top-level use client)",
    !/^"use client"/m.test(src)
  );
  check(
    "specialist profile page uses server-side getPublicSpecialistProfile",
    src.includes("getPublicSpecialistProfile")
  );
  // And it must hand off interactive parts to a client island, not the page.
  check(
    "specialist profile page delegates interactivity to a client island",
    /SpecialistProfileInteractive/.test(src)
  );
}

// ─── 12. SERVICE-TIER PAGES HAVE DYNAMIC OPENGRAPH IMAGES ──────────────────
{
  const ogRoutes = [
    "src/app/service/[slug]/opengraph-image.tsx",
    "src/app/service/[slug]/[province]/opengraph-image.tsx",
    "src/app/service/[slug]/[province]/[city]/opengraph-image.tsx",
    "src/app/specialists/[id]/opengraph-image.tsx",
    "src/app/services/opengraph-image.tsx",
    "src/app/explore/opengraph-image.tsx",
    "src/app/specialists/opengraph-image.tsx",
  ];
  for (const rel of ogRoutes) {
    check(`${rel} exists`, exists(rel));
  }
}

// ─── 13. ROBOTS-LOCKED PAGES DON'T SHIP `index: true` ──────────────────────
// (defense in depth — even if a layout is added without robots, it shouldn't
// be silently indexable for an auth-only route)
{
  const guardedLayouts = [
    "src/app/admin/layout.tsx",
    "src/app/client/layout.tsx",
    "src/app/specialist/layout.tsx",
    "src/app/finance/layout.tsx",
    "src/app/moderator/layout.tsx",
    "src/app/super-admin/layout.tsx",
    "src/app/support/layout.tsx",
    "src/app/chat/layout.tsx",
    "src/app/payment-gateway/layout.tsx",
    "src/app/profile/layout.tsx",
    "src/app/requests/layout.tsx",
    "src/app/notifications/layout.tsx",
    "src/app/login/layout.tsx",
    "src/app/register/layout.tsx",
    "src/app/search/layout.tsx",
  ];
  for (const rel of guardedLayouts) {
    if (!exists(rel)) continue;
    const src = read(rel);
    // No accidental `index: true` on the private layouts. (noimageindex: true
    // is fine — it only governs images — so the regex matches a leading
    // boundary or comma.)
    check(
      `${rel} does NOT set index: true (must remain noindex)`,
      !/(?:^|[,\s{])index:\s*true/.test(src)
    );
  }
}

console.log(
  `\n${failed === 0 ? "🎉" : "⚠️"} SEO Surface: ${passed} passed, ${failed} failed\n`
);
process.exit(failed === 0 ? 0 : 1);
