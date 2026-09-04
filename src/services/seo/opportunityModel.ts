// ─── KARIXO SEO OPPORTUNITY MODEL ───────────────────────────────────────────
// Turns REAL signals into a prioritized SEO opportunity list. Two modes:
//
//   MODE A — GSC-driven (when real Search Console data exists in data/gsc/):
//     Match each real query to the KARIXO entity that can satisfy it
//     (service, service×province, service×city, brand). Score by REAL
//     impressions/clicks/CTR/position — never fabricated volume. Surface:
//       • high-impression queries with no/low CTR (missing or weak landing page)
//       • queries where KARIXO ranks (pos > 10) but underperforms
//       • brand queries (کاریکسو / karixo …) to reinforce the entity
//       • location demand (query contains a city/province)
//       • long-tail intent (بهترین…، قیمت…، …خراب)
//     Every opportunity is cross-checked against REAL marketplace supply so we
//     never recommend a page KARIXO cannot legitimately fill.
//
//   MODE B — Supply-driven fallback (no GSC data yet):
//     Rank by REAL marketplace supply (eligible specialists per service and per
//     location) + taxonomy demand proxies (colloquial synonyms breadth). This
//     is transparent: it prioritizes where KARIXO genuinely has depth, and
//     invents no search volume. When GSC is later connected it augments this.
//
// This module is pure/analytical (no DB writes). It powers the SEO ops report
// and can inform which pages to prioritize/prerender.

import {
  ALL_SPECIALTIES,
  ALL_SUBCATEGORIES,
  SPECIALTY_BY_SLUG,
  getSpecialtySearchTerms,
  getSubcategorySpecialties,
  type FlatSpecialty,
} from "@/db/taxonomy";
import { PROVINCES, ALL_CITIES } from "@/db/geography";
import { SEO_CITIES } from "./cities";
import { normalizePersian } from "@/core/utils/persianSearch";
import {
  loadGscDataset,
  hasGscData,
  type GscDataset,
  type GscQueryRow,
} from "./searchConsole";
import { getIndexableServiceMatrix, type SitemapServiceEntry } from "./serviceSeo";

export type OpportunityKind =
  | "service"
  | "service_province"
  | "service_city"
  | "brand"
  | "brand_service"
  | "unmapped";

export type OpportunityReason =
  | "high_impression_no_page" // demand exists, no indexable KARIXO page yet
  | "underperforming_rank" // ranks but below the fold / low CTR
  | "low_ctr" // good position, poor CTR (title/description work)
  | "brand_reinforcement" // brand query — strengthen the entity
  | "supply_depth"; // fallback: KARIXO has real depth here

export interface SeoOpportunity {
  kind: OpportunityKind;
  reason: OpportunityReason;
  /** The canonical KARIXO path that should satisfy this intent (or null). */
  targetPath: string | null;
  /** Whether that target currently has real, indexable supply. */
  hasSupply: boolean;
  /** Human-readable label (the matched entity or query). */
  label: string;
  /** The originating real query, when GSC-driven. */
  query?: string;
  impressions?: number;
  clicks?: number;
  ctr?: number;
  position?: number;
  /** Priority score (higher = act first). Derived from real signals only. */
  score: number;
}

export interface OpportunityReport {
  mode: "gsc" | "supply";
  source: GscDataset["source"];
  generatedAt: string;
  totalQueriesAnalyzed: number;
  opportunities: SeoOpportunity[];
  brandOpportunities: SeoOpportunity[];
  summary: {
    services: number;
    serviceProvince: number;
    serviceCity: number;
    brand: number;
    unmapped: number;
  };
}

// ── Brand terms (entity strengthening) ───────────────────────────────────────
const BRAND_TERMS = ["کاریکسو", "کاریکسّو", "کاریکسو", "karixo", "carixo", "karikso"];
function isBrandQuery(normQuery: string): boolean {
  return BRAND_TERMS.some((b) => normQuery.includes(normalizePersian(b)));
}

// ── Entity matching helpers (real taxonomy + geography, normalized) ──────────
interface SpecialtyMatcher {
  specialty: FlatSpecialty;
  terms: string[]; // normalized search terms (name + keywords + synonyms + derived)
}

let _matchers: SpecialtyMatcher[] | null = null;
function specialtyMatchers(): SpecialtyMatcher[] {
  if (_matchers) return _matchers;
  _matchers = ALL_SPECIALTIES.map((s) => ({
    specialty: s,
    terms: Array.from(new Set(getSpecialtySearchTerms(s).map(normalizePersian))).filter(
      (t) => t.length >= 2
    ),
  }));
  return _matchers;
}

// Subcategory head-term matchers (e.g. «لوله‌کش» → the لوله‌کشی subcategory) so
// broad head queries resolve to a real, supplied specialty inside that group.
interface SubcatMatcher {
  subcategorySlug: string;
  specialtySlugs: string[]; // specialties inside this subcategory
  terms: string[]; // normalized name + keywords
}
let _subMatchers: SubcatMatcher[] | null = null;
function subcategoryMatchers(): SubcatMatcher[] {
  if (_subMatchers) return _subMatchers;
  _subMatchers = ALL_SUBCATEGORIES.map((sub) => ({
    subcategorySlug: sub.slug,
    specialtySlugs: getSubcategorySpecialties(sub).map((s) => s.slug),
    terms: Array.from(
      new Set([sub.name, ...(sub.keywords ?? [])].map(normalizePersian))
    ).filter((t) => t.length >= 2),
  }));
  return _subMatchers;
}

/**
 * Longest-match specialty for a normalized query (most specific wins). When only
 * a broad head term matches (a subcategory keyword like «لوله‌کش»), resolve it to
 * the best real specialty in that subcategory — preferring one with real supply
 * when a supply index is provided (so head queries land on a page KARIXO can
 * actually fill), else the first specialty.
 */
function matchSpecialty(normQuery: string, supply?: SupplyIndex): FlatSpecialty | null {
  let best: { s: FlatSpecialty; len: number } | null = null;
  for (const m of specialtyMatchers()) {
    for (const term of m.terms) {
      if (normQuery.includes(term) && (!best || term.length > best.len)) {
        best = { s: m.specialty, len: term.length };
      }
    }
  }
  if (best) return best.s;

  // Head-term fallback via subcategory.
  let bestSub: { sub: SubcatMatcher; len: number } | null = null;
  for (const sm of subcategoryMatchers()) {
    for (const term of sm.terms) {
      if (normQuery.includes(term) && (!bestSub || term.length > bestSub.len)) {
        bestSub = { sub: sm, len: term.length };
      }
    }
  }
  if (bestSub) {
    const slugs = bestSub.sub.specialtySlugs;
    const supplied = supply
      ? slugs.find((sl) => supply.serviceSlugs.has(sl))
      : undefined;
    const chosen = supplied ?? slugs[0];
    return chosen ? SPECIALTY_BY_SLUG.get(chosen) ?? null : null;
  }
  return null;
}

interface GeoMatch {
  provinceSlug: string;
  citySlug?: string;
  name: string;
}
/** Match a province or city inside a normalized query (city preferred). */
function matchGeo(normQuery: string): GeoMatch | null {
  // Cities first (more specific). Use the SEO city registry (searchable names).
  let bestCity: { m: GeoMatch; len: number } | null = null;
  for (const c of SEO_CITIES) {
    const n = normalizePersian(c.name);
    if (n.length >= 2 && normQuery.includes(n) && (!bestCity || n.length > bestCity.len)) {
      bestCity = {
        m: { provinceSlug: c.provinceSlug, citySlug: c.slug, name: c.name },
        len: n.length,
      };
    }
  }
  if (bestCity) return bestCity.m;

  let bestProv: { m: GeoMatch; len: number } | null = null;
  for (const p of PROVINCES) {
    const names = [p.name, ...(p.keywords ?? [])].map(normalizePersian);
    for (const n of names) {
      if (n.length >= 2 && normQuery.includes(n) && (!bestProv || n.length > bestProv.len)) {
        bestProv = { m: { provinceSlug: p.slug, name: p.name }, len: n.length };
      }
    }
  }
  return bestProv?.m ?? null;
}

// ── Supply index (from the SAME gate as robots/canonical/sitemap) ───────────
interface SupplyIndex {
  serviceSlugs: Set<string>;
  provinceByService: Map<string, Set<string>>; // slug → provinceSlugs with supply
  cityByService: Map<string, Set<string>>; // slug → "province/city" with supply
}
function buildSupplyIndex(matrix: SitemapServiceEntry[]): SupplyIndex {
  const serviceSlugs = new Set<string>();
  const provinceByService = new Map<string, Set<string>>();
  const cityByService = new Map<string, Set<string>>();
  for (const e of matrix) {
    serviceSlugs.add(e.slug);
    provinceByService.set(e.slug, new Set(e.provinceSlugs));
    cityByService.set(
      e.slug,
      new Set(e.cities.map((c) => `${c.provinceSlug}/${c.citySlug}`))
    );
  }
  return { serviceSlugs, provinceByService, cityByService };
}

// ── Scoring (REAL signals only) ──────────────────────────────────────────────
function gscScore(row: GscQueryRow, reason: OpportunityReason, hasSupply: boolean): number {
  // Impressions are the demand backbone; weight by opportunity type.
  const base = Math.log10(1 + row.impressions) * 100;
  let mult = 1;
  if (reason === "high_impression_no_page") mult = 1.6;
  else if (reason === "underperforming_rank") mult = 1.4;
  else if (reason === "low_ctr") mult = 1.2;
  else if (reason === "brand_reinforcement") mult = 1.5;
  // Never prioritize an intent KARIXO cannot legitimately satisfy.
  const supplyMult = hasSupply || reason === "brand_reinforcement" ? 1 : 0.35;
  return Math.round(base * mult * supplyMult);
}

function classifyGscQuery(
  row: GscQueryRow,
  supply: SupplyIndex
): SeoOpportunity | null {
  const nq = normalizePersian(row.query);

  // 1) Brand queries → reinforce the entity (map brand+service to the service).
  if (isBrandQuery(nq)) {
    const svc = matchSpecialty(nq, supply);
    if (svc && supply.serviceSlugs.has(svc.slug)) {
      const reason: OpportunityReason = "brand_reinforcement";
      return {
        kind: "brand_service",
        reason,
        targetPath: `/service/${svc.slug}`,
        hasSupply: true,
        label: `${row.query} → /service/${svc.slug}`,
        query: row.query,
        impressions: row.impressions,
        clicks: row.clicks,
        ctr: row.ctr,
        position: row.position,
        score: gscScore(row, reason, true),
      };
    }
    return {
      kind: "brand",
      reason: "brand_reinforcement",
      targetPath: "/",
      hasSupply: true,
      label: `${row.query} → صفحهٔ برند/خانه`,
      query: row.query,
      impressions: row.impressions,
      clicks: row.clicks,
      ctr: row.ctr,
      position: row.position,
      score: gscScore(row, "brand_reinforcement", true),
    };
  }

  // 2) Service (± location) queries.
  const svc = matchSpecialty(nq, supply);
  if (!svc) {
    return {
      kind: "unmapped",
      reason: "high_impression_no_page",
      targetPath: null,
      hasSupply: false,
      label: row.query,
      query: row.query,
      impressions: row.impressions,
      clicks: row.clicks,
      ctr: row.ctr,
      position: row.position,
      score: gscScore(row, "high_impression_no_page", false),
    };
  }

  const geo = matchGeo(nq);
  let kind: OpportunityKind = "service";
  let targetPath = `/service/${svc.slug}`;
  let hasSupply = supply.serviceSlugs.has(svc.slug);

  if (geo?.citySlug) {
    kind = "service_city";
    targetPath = `/service/${svc.slug}/${geo.provinceSlug}/${geo.citySlug}`;
    hasSupply =
      supply.cityByService.get(svc.slug)?.has(`${geo.provinceSlug}/${geo.citySlug}`) ?? false;
  } else if (geo) {
    kind = "service_province";
    targetPath = `/service/${svc.slug}/${geo.provinceSlug}`;
    hasSupply = supply.provinceByService.get(svc.slug)?.has(geo.provinceSlug) ?? false;
  }

  // Reason from real GSC position/CTR.
  let reason: OpportunityReason;
  if (!hasSupply) reason = "high_impression_no_page";
  else if (row.position > 10) reason = "underperforming_rank";
  else if (row.position <= 10 && row.ctr < 0.02) reason = "low_ctr";
  else reason = "underperforming_rank";

  return {
    kind,
    reason,
    targetPath,
    hasSupply,
    label: `${row.query} → ${targetPath}`,
    query: row.query,
    impressions: row.impressions,
    clicks: row.clicks,
    ctr: row.ctr,
    position: row.position,
    score: gscScore(row, reason, hasSupply),
  };
}

// ── Supply-driven fallback (no GSC data) ─────────────────────────────────────
function supplyDrivenOpportunities(matrix: SitemapServiceEntry[]): SeoOpportunity[] {
  const out: SeoOpportunity[] = [];
  for (const e of matrix) {
    const s = SPECIALTY_BY_SLUG.get(e.slug);
    if (!s) continue;
    // demand proxy = breadth of real colloquial synonyms/keywords (not volume).
    const synonymBreadth = getSpecialtySearchTerms(s).length;
    const locationBreadth = e.provinceSlugs.length + e.cities.length;
    const score = Math.round((synonymBreadth * 4 + locationBreadth * 12));
    out.push({
      kind: "service",
      reason: "supply_depth",
      targetPath: `/service/${e.slug}`,
      hasSupply: true,
      label: `${s.name} (${e.provinceSlugs.length} استان، ${e.cities.length} شهر)`,
      score,
    });
    // Surface the strongest city pages too (real local depth).
    for (const c of e.cities) {
      out.push({
        kind: "service_city",
        reason: "supply_depth",
        targetPath: `/service/${e.slug}/${c.provinceSlug}/${c.citySlug}`,
        hasSupply: true,
        label: `${s.name} در ${c.citySlug}`,
        score: Math.round(score * 0.6),
      });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

// ── Public entry point ───────────────────────────────────────────────────────
export async function buildOpportunityReport(): Promise<OpportunityReport> {
  const [ds, matrix] = await Promise.all([loadGscDataset(), getIndexableServiceMatrix()]);
  const supply = buildSupplyIndex(matrix);
  const generatedAt = new Date().toISOString();

  if (hasGscData(ds)) {
    const all = ds.queries
      .map((q) => classifyGscQuery(q, supply))
      .filter((o): o is SeoOpportunity => Boolean(o))
      .sort((a, b) => b.score - a.score);

    const brandOpportunities = all.filter(
      (o) => o.kind === "brand" || o.kind === "brand_service"
    );
    return {
      mode: "gsc",
      source: ds.source,
      generatedAt,
      totalQueriesAnalyzed: ds.queries.length,
      opportunities: all,
      brandOpportunities,
      summary: summarize(all),
    };
  }

  // Fallback — supply-driven, no fabricated volume.
  const opps = supplyDrivenOpportunities(matrix);
  return {
    mode: "supply",
    source: "none",
    generatedAt,
    totalQueriesAnalyzed: 0,
    opportunities: opps,
    brandOpportunities: [],
    summary: summarize(opps),
  };
}

function summarize(opps: SeoOpportunity[]): OpportunityReport["summary"] {
  return {
    services: opps.filter((o) => o.kind === "service").length,
    serviceProvince: opps.filter((o) => o.kind === "service_province").length,
    serviceCity: opps.filter((o) => o.kind === "service_city").length,
    brand: opps.filter((o) => o.kind === "brand" || o.kind === "brand_service").length,
    unmapped: opps.filter((o) => o.kind === "unmapped").length,
  };
}

/** Exposed for tests: normalize + match a single query to an entity path. */
export function _matchQueryForTest(query: string, matrix: SitemapServiceEntry[]): SeoOpportunity | null {
  return classifyGscQuery(
    { query, clicks: 0, impressions: 100, ctr: 0, position: 15 },
    buildSupplyIndex(matrix)
  );
}

export { ALL_CITIES }; // re-export for callers that need the geography breadth
