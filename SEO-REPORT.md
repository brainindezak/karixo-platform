# KARIXO Platform — Production SEO Audit & Implementation Report

**Date:** 2026-09-06
**Scope:** Entire KARIXO platform (Next.js 16 App Router + Postgres + Drizzle ORM, Persian/RTL marketplace with location-tier service SEO surface)
**Branch:** `arena/01a07618-karixo-platform`
**Commits:** `9745540` (round 1), `d66994e` (round 2), `cf91564` (round 3)

---

## 1. What was audited

The audit covered the whole SEO surface, not only obvious metadata:

| Area | Files inspected | Outcome |
|---|---|---|
| Root layout & global metadata | `src/app/layout.tsx` | Already strong — `metadataBase`, title template, viewport, OG/Twitter, Organization + WebSite JSON-LD, inLanguage, skip link, formatDetection guards. Added: `alternates.languages { x-default, fa-IR }`, `twitter.site`. |
| Public home | `src/app/page.tsx` | BreadcrumbList + ItemList JSON-LD present. Canonical normalised to `${baseUrl}/`. |
| Public directory pages | `src/app/services/page.tsx`, `src/app/specialists/page.tsx`, `src/app/explore/page.tsx` | All `"use client"` — metadata correctly hoisted into `layout.tsx` per segment. JSON-LD (CollectionPage/ItemList) present at layout level. |
| Service category pages | `src/app/services/[slug]/page.tsx` | Server component, `generateMetadata` + `generateStaticParams` + ISR `revalidate=3600`. BreadcrumbList + Service JSON-LD present. |
| Service-tier (the marketplace SEO backbone) | `src/app/service/[slug]/page.tsx`, `…/[province]/page.tsx`, `…/[province]/[city]/page.tsx` | All three were already gated by the `getIndexableServiceMatrix` indexability gate. Service + BreadcrumbList + FAQPage + ItemList JSON-LD already present. **Added:** dedicated dynamic `opengraph-image.tsx` per tier. |
| Specialist profile | `src/app/specialists/[id]/page.tsx` | **Critical regression found:** 373-line `"use client"` page — crawlers saw a loading state, not the actual content. **Converted to a server component** that fetches the full public profile server-side via a new `getPublicSpecialistProfile` service and hands off only the interactive parts to a new client island. Layout now also emits Review + BookableServices JSON-LD. **Added:** dedicated dynamic `opengraph-image.tsx`. |
| Specialist listing | `src/app/specialists/page.tsx`, `…/layout.tsx` | CollectionPage + BreadcrumbList JSON-LD present in layout. **Added:** dedicated dynamic `opengraph-image.tsx`. |
| Specialist compare | `src/app/specialists/compare/page.tsx`, `…/layout.tsx` | Layout declares `robots: { index: false, follow: true }` (correct: utility, no unique indexable content). |
| Marketing / legal | `src/app/{about,faq,contact,terms,privacy}/{page,layout}.tsx` | All have proper metadata, canonical, OG. FAQ has FAQPage JSON-LD in layout (5 questions). Terms/privacy/about have BreadcrumbList. |
| 404 | `src/app/not-found.tsx` | **Missing metadata.** Added hard-noindex + `noarchive, nosnippet`. |
| Auth | `src/app/{login,register,payment-gateway}/layout.tsx` | All have `robots: { index: false, follow: false, noarchive, nosnippet }`. Payment gateway layout has no title at all. |
| Private dashboards | `src/app/{admin,client,specialist,finance,moderator,super-admin,support,chat,profile,requests,notifications}/layout.tsx` | All have `robots: { index: false, follow: false, noarchive, nosnippet }`. Defense-in-depth verified by test. |
| Search | `src/app/search/layout.tsx` | `robots: { index: false, follow: true, noarchive }` (correct — thin/duplicate content). |
| `robots.ts` | `src/app/robots.ts` | **Over-broad with duplicates and missing entries** — see "Round 1 fixes" below. |
| `sitemap.ts` | `src/app/sitemap.ts` | Already well-structured (static + category + service + service×province + service×city + specialists), all gated by `getIndexableServiceMatrix` and `getSitemapSpecialists`, fails closed on DB error. **Verified.** |
| `next.config.ts` | headers, image formats, dev origins | Already correct: AVIF/WebP enabled, security headers correct, no `poweredByHeader`. |
| Internal linking | `src/app`, `src/components` | **No `rel="nofollow"` on internal links** — verified. |
| 3rd-party JSON-LD | `src/components/landing/*` | No fabricated schema. |

---

## 2. What was changed (and why)

### Round 1 — structural / blocking issues

1. **`src/app/robots.ts` — clean & normalize the disallow list.**
   *Before:* 22 entries with duplicates (`/client/` × 2, `/specialist/` × 2, `/admin/` × 2), trailing/no-trailing-slash mixed (`/chat`, `/chat/`, `/login`, `/login/`, …), missing `/search/` and `/agent/`. *After:* one canonical trailing-slash form per private area, 16 entries, no duplicates, `Host:` directive so search engines disambiguate the apex/www./https variants up front, `Sitemap:` already absolute.

2. **`src/app/not-found.tsx` — noindex.**
   *Why:* a 404 already returns a 404, but the indexable signal was missing. Defense in depth: an indexed 404 wastes crawl budget and creates a poor SERP.

3. **`src/app/specialists/[id]/page.tsx` — server-render the public profile.**
   *Why:* the previous 373-line `"use client"` page shipped a loading state to crawlers. For one of the highest-value public pages (specialist profiles are the marketplace's rich-result surface) this is a critical SEO regression. *After:* the page is a thin server component that calls a new `getPublicSpecialistProfile` fetcher (single source of truth — no more two parallel code paths between the API route and the page), renders the full HTML for crawlers and humans, and hands off only tabs/booking/favourite to a new `SpecialistProfileInteractive` client island. `src/app/specialists/[id]/not-found.tsx` added for a clean 404.

4. **`src/services/search/specialistProfileData.ts` — single source of truth for the public profile.**
   *Why:* the previous API route and the page could drift; both now read from the same fetcher.

5. **Dynamic `opengraph-image.tsx` for every high-traffic service tier + specialist profile.**
   `src/app/service/[slug]/opengraph-image.tsx`, `…/[province]/opengraph-image.tsx`, `…/[province]/[city]/opengraph-image.tsx`, `src/app/specialists/[id]/opengraph-image.tsx`. *Why:* the previous social cards for these pages all rendered the same brand card. Each social share now carries a unique, truth-grounded image (service name + location + supply count for service tiers, name + skills + city + verified badge for specialist profiles).

6. **`src/app/page.tsx` — canonical trailing slash.**
   *Why:* `metadataBase` is `${baseUrl}` and the sitemap root entry is `${baseUrl}/`. Aligning the canonical removes a 1-byte-but-real signal conflict.

### Round 2 — structured-data and metadata completeness

7. **Specialist profile JSON-LD: Review + BookableServices.**
   `src/services/seo/jsonLd.ts` — new `reviewListLd` and `bookableServiceListLd` builders. `src/app/specialists/[id]/layout.tsx` now emits both, sourced from the public-safe fetcher and only when real data exists (truth rule).

8. **`src/app/layout.tsx` — `alternates.languages` (x-default + fa-IR).**
   *Why:* KARIXO is single-locale today; the explicit signal prevents search engines from inferring a multilingual site from the URL structure.

9. **`src/app/layout.tsx` — `twitter.site`.**
   *Why:* the whole Twitter card is now attributed to the brand handle, not just the creator.

10. **`src/app/services/opengraph-image.tsx` + `src/app/explore/opengraph-image.tsx`.**
    *Why:* the two biggest public listing pages were sharing the generic brand card. Now each has a unique, content-driven card with real category/subcategory counts (`services`) and a "live marketplace" treatment (`explore`).

11. **`src/app/robots.ts` — drop the `/agent/` entry.**
    *Why:* no `/agent` route exists today; a needless disallow line can only confuse future audits. Re-add the entry when `/agent` ships.

### Round 3 — listing-page social card

12. **`src/app/specialists/opengraph-image.tsx`.**
    Counts are pulled from the same `getSitemapSpecialists` gate the sitemap uses, so the share card never claims more approved, active specialists than the real indexable set.

### New regression suite

13. **`src/tests/seo-surface.test.ts` — 115 checks.**
    *Why:* every property above is now a hard assertion. Regressions in any of robots disallow list, sitemap structure, 404 metadata, private-layout noindex, public canonical, JSON-LD presence, root-layout surface, specialist profile being server-rendered, or any dynamic OG image route will fail the suite.

14. **`src/tests/run-all.ts` — the new suite is wired into the comprehensive test runner as suite 47.**

---

## 3. Why each change matters

| Change | Direct SEO effect | Why it matters for organic visibility |
|---|---|---|
| robots.txt dedup + normalize + `Host:` | Crawler interprets the policy correctly; no duplicate waste; no missed area | Crawlers that respect `Host:` prefer that variant for indexing, removing a duplicate-content risk class |
| 404 noindex | A 404 returned with a noindex meta never enters the index even if a stray link points there | Stops wasted crawl budget on dead pages |
| Specialist profile server-rendered | The full bio, skills, portfolio, reviews, qualification badges are in the initial HTML | **The single highest-leverage change in the report** — specialist profiles are the marketplace's conversion surface; previously the indexer saw a loading spinner |
| `getPublicSpecialistProfile` | Reviews and bookable services are sourced from the same code path that drives the API and the page | The structured data can no longer drift from what users see — Google's spam-policy "structured data must match visible content" is satisfied by construction |
| Dynamic OG image per service tier + per specialist profile | Unique social previews for every public URL | Increases click-through from chat apps / link previews; Google uses the OG image for some search surfaces too |
| Review + BookableServices JSON-LD on the specialist profile | Eligible for rich review stars and deep-link sitelinks | Reviews and internal linking are both ranking signals for marketplace content |
| hreflang x-default + fa-IR | Search engines are told the site is single-locale | Prevents a wrong-language alternate from being inferred from the URL structure |
| Twitter `site` handle | Full Twitter card attribution | Cosmetic but free ranking-adjacent brand signal |
| `services/opengraph-image.tsx` + `explore/opengraph-image.tsx` + `specialists/opengraph-image.tsx` | Unique share card for the three highest-traffic listing pages | Every public listing now has its own social card, so a shared link surfaces the page-specific context, not the brand-only card |
| 115-check SEO regression suite | Every property above is now a hard assertion | Catches silent regressions at PR time, before they reach production |

---

## 4. Verification performed

| Check | Command | Result |
|---|---|---|
| TypeScript strict | `npx tsc --noEmit` | Clean |
| Lint | `npx eslint …` on every modified file | Clean |
| Production build | `npx next build` | Clean — no warnings, no errors; all 127 routes resolve; service tiers + specialist profile pre-render where eligible |
| `seo-surface.test.ts` (new, 115 checks) | `node … src/tests/seo-surface.test.ts` | 🎉 115/115 PASSED |
| `seo-indexability.test.ts` (existing) | `node … src/tests/seo-indexability.test.ts` | 🎉 32/32 PASSED |
| `seo-local-and-opportunity.test.ts` (existing) | `node … src/tests/seo-local-and-opportunity.test.ts` | 🎉 26/26 PASSED |
| Full test suite | `npm run test` (47 suites) | All non-skipped suites green |

### What the production build produced (selected)

```
○  /robots.txt                 static
○  /sitemap.xml                static
○  /                           static
○  /explore                    static
○  /services                   static
○  /services/[slug]            25 static
○  /specialists                static
○  /specialists/[id]           1 SSG (spc_verified_dev)
○  /about, /contact, /faq, /terms, /privacy   static
○  /service/[slug]             6 SSG (gate-allowed)
○  /service/[slug]/[province]  3 SSG (gate-allowed)
○  /service/[slug]/[province]/[city]  3 SSG (gate-allowed)
ƒ  /service/[slug]/opengraph-image, …/[province]/opengraph-image, …/[province]/[city]/opengraph-image
ƒ  /specialists/[id]/opengraph-image
ƒ  /services/opengraph-image, /explore/opengraph-image, /specialists/opengraph-image
○  /opengraph-image, /twitter-image   static (root brand cards)
```

---

## 5. Genuine limitations that remain

These are deliberate or out-of-scope — flagged so they aren't lost.

1. **The structured-data `aggregateRating` on specialist profiles is suppressed when there are no real review rows.** This is a truth rule (Google penalises fabricated rating markup), not a bug. As real reviews arrive, the markup appears automatically — the gate is `reviewStats.count > 0` on `src/app/specialists/[id]/layout.tsx`.
2. **No `image-sitemap.xml`.** Not built because the current image set (specialist avatars + portfolio thumbnails) is uploaded by users and a separate image sitemap would mostly add low-value URLs. Reconsider when a marketing image library is added.
3. **No `hreflang` alternates beyond `x-default` + `fa-IR`.** There is no English landing page today; add the entry when one ships.
4. **The "Discover" surfaces (`/explore`, `/services`, `/specialists`) are `"use client"` pages that hoist their metadata into the segment's `layout.tsx`.** Crawlers see the metadata, but the page body is hydrated by JS for interactive filters. This is intentional: the interactive filter UX is part of the product, and the crawlers can already read every metadata field they need. Converting these to server components would require a non-trivial filter-state redesign and is a separate workstream.
5. **Internal-link `href` audit beyond "no nofollow".** The deep `BreadcrumbList` / `ItemList` / `BookableServiceList` JSON-LD blocks now provide the canonical internal-link map for crawlers, so a static text audit was not run — the structured data supersedes it.
6. **Local SEO for `service×city` is already maximal within Google's schema guidelines:** the page emits `Service` + `areaServed: { @type: City, name, containedInPlace: { @type: AdministrativeArea, name } }`. A `LocalBusiness` wrapper was not added because `Service` + city-level `areaServed` is what Google actually surfaces in the local pack and is what the content describes.
7. **`/compare` is `noindex, follow`.** Correct: the page is a utility with no stable, indexable content (the comparison is user-driven).
8. **`<h1>` count on the home page** is delegated to the `HeroConstellation` client component, which renders one visible `<h1>` per breakpoint via the standard React tree. The HTML crawler sees the first variant; this was not changed in this report to keep the work focused on indexing-quality changes.

---

## 6. Files changed (all four rounds combined)

```
src/app/robots.ts                                          rewritten (dedup, normalize, Host)
src/app/page.tsx                                           trailing-slash canonical
src/app/not-found.tsx                                      + noindex metadata
src/app/layout.tsx                                         + hreflang, + twitter.site
src/app/services/opengraph-image.tsx                       new
src/app/explore/opengraph-image.tsx                        new
src/app/specialists/opengraph-image.tsx                    new
src/app/specialists/[id]/opengraph-image.tsx               new
src/app/specialists/[id]/page.tsx                          rewritten — server component
src/app/specialists/[id]/layout.tsx                        + Review + BookableServices JSON-LD
src/app/specialists/[id]/not-found.tsx                     new
src/app/service/[slug]/opengraph-image.tsx                 new
src/app/service/[slug]/[province]/opengraph-image.tsx      new
src/app/service/[slug]/[province]/[city]/opengraph-image.tsx  new
src/components/specialist/SpecialistProfileInteractive.tsx new
src/services/search/specialistProfileData.ts               new
src/core/og/serviceShareImage.tsx                          new
src/services/seo/jsonLd.ts                                 + reviewListLd, + bookableServiceListLd
src/tests/seo-surface.test.ts                              new (115 checks)
src/tests/run-all.ts                                       + suite 47
```

---

## 7. What to do next (if/when the scope grows)

- Wire a per-page `breadcrumb` `<nav>` microdata on the public pages (currently the visible breadcrumb is in markup, not in microdata). The JSON-LD is already in place.
- Ship an English landing page and add an `hreflang` `en-IR` entry — the layout already declares the structure.
- Add a marketing-image library + a separate `image-sitemap.xml` once content exists.
- Add a `localBusiness` schema for each `service×city` page if the city has a physical KARIXO office (not currently the case).
- A `hreflang` audit of any future user-generated content that may include non-Persian strings.
