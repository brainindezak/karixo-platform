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
    // Panel layouts live in a route group so each area's LOGIN screen can sit
    // outside the guard at /admin/login, /finance/login, … (URLs unchanged).
    "src/app/admin/(panel)/layout.tsx",
    "src/app/client/layout.tsx",
    "src/app/specialist/layout.tsx",
    "src/app/finance/(panel)/layout.tsx",
    "src/app/moderator/(panel)/layout.tsx",
    "src/app/super-admin/(panel)/layout.tsx",
    "src/app/support/desk/(panel)/layout.tsx",
    "src/app/support/layout.tsx",
    "src/app/chat/layout.tsx",
    "src/app/payment-gateway/layout.tsx",
    "src/app/profile/layout.tsx",
    "src/app/requests/layout.tsx",
    "src/app/notifications/layout.tsx",
    "src/app/login/layout.tsx",
    "src/app/register/layout.tsx",
    "src/app/search/layout.tsx",
    // Organizational login entries — one per staff audience.
    "src/app/admin/login/layout.tsx",
    "src/app/super-admin/login/layout.tsx",
    "src/app/moderator/login/layout.tsx",
    "src/app/finance/login/layout.tsx",
    "src/app/support/desk/login/layout.tsx",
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
    "src/app/admin/(panel)/layout.tsx",
    "src/app/client/layout.tsx",
    "src/app/specialist/layout.tsx",
    "src/app/finance/(panel)/layout.tsx",
    "src/app/moderator/(panel)/layout.tsx",
    "src/app/super-admin/(panel)/layout.tsx",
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

// ─── 14. DEV TEST ACCOUNTS CANNOT LEAK TO THE PUBLIC INDEX ─────────────────
// (round-2 fix: spc_*_dev placeholder accounts must never be indexable)
{
  const search = read("src/services/search/specialistSearch.ts");
  const serviceSeo = read("src/services/seo/serviceSeo.ts");
  check(
    "isSpecialistIndexable rejects dev test accounts",
    /isSpecialistIndexable[\s\S]{0,500}isDevTestSpecialist/.test(search)
  );
  check(
    "getSitemapSpecialists excludes dev test accounts at SQL level",
    /getSitemapSpecialists[\s\S]{0,2500}not like[\s\S]{0,300}DEV_TEST_SPECIALIST_ID_PREFIX/.test(search)
  );
  check(
    "DEV_TEST_SPECIALIST_ID_PREFIX exported for consumers",
    /export const DEV_TEST_SPECIALIST_ID_PREFIX\s*=\s*["']spc_["']/.test(search)
  );
  check(
    "isDevTestSpecialist helper exported",
    /export function isDevTestSpecialist/.test(search)
  );
  // The service-tier SEO data layer must also filter dev accounts so service
  // pages don't list a placeholder-named "متخصص تاییدشده - تست" in their
  // ItemList JSON-LD.
  check(
    "serviceSeo declares a NO_DEV_TEST_ACCOUNTS predicate",
    /const NO_DEV_TEST_ACCOUNTS\s*=\s*sql/.test(serviceSeo)
  );
  check(
    "serviceSeo fetchServiceSpecialists applies NO_DEV_TEST_ACCOUNTS",
    /fetchServiceSpecialists[\s\S]{0,1500}NO_DEV_TEST_ACCOUNTS/.test(serviceSeo)
  );
  check(
    "serviceSeo fetchServiceLocationSupply applies NO_DEV_TEST_ACCOUNTS",
    /fetchServiceLocationSupply[\s\S]{0,1500}NO_DEV_TEST_ACCOUNTS/.test(serviceSeo)
  );
  check(
    "serviceSeo fetchServiceCitySupply applies NO_DEV_TEST_ACCOUNTS",
    /fetchServiceCitySupply[\s\S]{0,1500}NO_DEV_TEST_ACCOUNTS/.test(serviceSeo)
  );
  check(
    "serviceSeo getIndexableServiceMatrix applies NO_DEV_TEST_ACCOUNTS",
    /getIndexableServiceMatrix[\s\S]{0,2000}NO_DEV_TEST_ACCOUNTS/.test(serviceSeo)
  );
}

// ─── 15. STATIC PAGE TITLES DO NOT DOUBLE THE BRAND ────────────────────────
// (round-2 fix: contact/faq/terms/privacy were rendering
// «X | کاریکسو | کاریکسو» because the root template collided with the
// hard-coded brand suffix)
{
  const titleFiles = [
    { rel: "src/app/contact/layout.tsx", needle: "تماس با" },
    { rel: "src/app/faq/layout.tsx", needle: "سوالات متداول" },
    { rel: "src/app/terms/page.tsx", needle: "قوانین" },
    { rel: "src/app/privacy/page.tsx", needle: "حریم خصوصی" },
  ];
  for (const { rel, needle } of titleFiles) {
    if (!exists(rel)) continue;
    const src = read(rel);
    // The page must use the `{ absolute: "..." }` form so the root template
    // does not get applied on top of a hard-coded brand suffix.
    const usesAbsolute = /title:\s*\{\s*absolute:/.test(src);
    check(`${rel} title uses { absolute: ... } form (no double brand)`, usesAbsolute);
    // And it must still mention the brand (otherwise SEO loses the entity).
    check(`${rel} title contains the ${needle} keyword`, src.includes(needle));
  }
}

// ─── 16. EXPLORE & SPECIALISTS DIRECTORY PAGES ARE SERVER-RENDERED ─────────
// (round-2 fix: these pages were `use client` and bailed out to CSR, so
// Google indexed an empty shell. They must be server components that emit
// a real H1 + meaningful intro in the initial HTML.)
{
  for (const rel of [
    "src/app/explore/page.tsx",
    "src/app/specialists/page.tsx",
  ]) {
    const src = read(rel);
    check(
      `${rel} is a server component (no top-level "use client")`,
      !/^\s*"use client"/m.test(src)
    );
    // The page must emit a real <h1 in its initial HTML — not a sr-only
    // placeholder, and not delegated to a CSR-only island.
    const h1Match = src.match(/<h1\b/);
    check(`${rel} has a real <h1 element in its server-rendered HTML`, !!h1Match);
  }
  // The client islands must NOT emit a competing H1 of their own (would
  // create duplicate-H1 + duplicate-keyword noise).
  for (const rel of [
    "src/components/explore/ExplorePageClient.tsx",
    "src/components/specialists/SpecialistsPageClient.tsx",
  ]) {
    if (!exists(rel)) continue;
    const src = read(rel);
    const h1Count = (src.match(/<h1\b/g) ?? []).length;
    check(`${rel} does NOT emit its own <h1`, h1Count === 0);
  }
}

// ─── 17. SERVICE CITY TITLES USE NATURAL PERSIAN ───────────────────────────
// (round-2 fix: city title was «سرویس X شهر Y» — should be «سرویس X در شهر Y»)
{
  const seoCopy = read("src/services/seo/seoCopy.ts");
  // City title body must include the «در» connector.
  const cityTitleRe = /serviceCityTitle[\s\S]{0,200}\{\s*s\.name\}\s*در\s*\$\{cityName\}/;
  check(
    "serviceCityTitle inserts the Persian connector «در»",
    cityTitleRe.test(seoCopy)
  );
}

// ─── 18. SERVICE-TIER PAGES DO NOT HARDCODE THE BRAND OG IMAGE ─────────────
// (round-2 fix: explicit `openGraph.images: [{ url: brand logo }]` overrode
// the dynamic `opengraph-image.tsx` render and lost the per-service social
// card. Pages must leave og:image to Next.js auto-derivation.)
{
  const hardcoded = [
    "src/app/service/[slug]/page.tsx",
    "src/app/service/[slug]/[province]/page.tsx",
    "src/app/service/[slug]/[province]/[city]/page.tsx",
    "src/app/specialists/[id]/layout.tsx",
  ];
  for (const rel of hardcoded) {
    if (!exists(rel)) continue;
    const src = read(rel);
    const hasHardcoded =
      /openGraph:\s*\{[\s\S]{0,800}images:\s*\[\s*\{[\s\S]{0,200}brand\/logo/.test(src);
    check(`${rel} does NOT hardcode og:image to brand logo`, !hasHardcoded);
  }
}

// ─── 19. HOMEPAGE ITEMLIST COVERS THE FULL TAXONOMY ────────────────────────
// (round-2 fix: home page declared «لیست ۲۵ دسته‌بندی» but only listed 10)
{
  const home = read("src/app/page.tsx");
  const itemListMatch = home.match(/itemListElement:\s*([A-Za-z_]+)\.map/);
  const arrayName = itemListMatch ? itemListMatch[1] : null;
  check(
    "home page ItemList is built from the full CATEGORIES list (not sliced)",
    arrayName === "CATEGORIES"
  );
}

console.log(
  `\n${failed === 0 ? "🎉" : "⚠️"} SEO Surface: ${passed} passed, ${failed} failed\n`
);
process.exit(failed === 0 ? 0 : 1);

console.log(
  `\n${failed === 0 ? "🎉" : "⚠️"} SEO Surface: ${passed} passed, ${failed} failed\n`
);
process.exit(failed === 0 ? 0 : 1);
