// ─── KARIXO SEO JSON-LD BUILDERS ────────────────────────────────────────────
// Truthful structured data only. We NEVER emit AggregateRating/Review unless
// there are real, visible reviews (KARIXO has 0 reviews today → no rating
// markup). Prices are not asserted (quote-based marketplace). Schema types match
// visible page content: Service, ProfessionalService, BreadcrumbList, Person,
// FAQPage, ItemList.

import type { FlatSpecialty } from "@/db/taxonomy";
import type { FaqItem } from "./seoCopy";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

type Json = Record<string, unknown>;

export function breadcrumbLd(items: { name: string; url: string }[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

export function serviceLd(opts: {
  specialty: FlatSpecialty;
  url: string;
  description: string;
  areaServedName?: string; // province name for location pages, else country
  areaServedType?: "AdministrativeArea" | "City"; // City for city-level pages
  areaContainedInName?: string; // parent province name when areaServedType=City
  providerCount?: number;
}): Json {
  let areaServed: Json;
  if (opts.areaServedName && opts.areaServedType === "City") {
    areaServed = {
      "@type": "City",
      name: opts.areaServedName,
      ...(opts.areaContainedInName
        ? { containedInPlace: { "@type": "AdministrativeArea", name: opts.areaContainedInName } }
        : {}),
    };
  } else if (opts.areaServedName) {
    areaServed = { "@type": "AdministrativeArea", name: opts.areaServedName };
  } else {
    areaServed = { "@type": "Country", name: "Iran" };
  }
  const ld: Json = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: opts.specialty.name,
    serviceType: opts.specialty.name,
    category: opts.specialty.categoryName,
    description: opts.description,
    url: opts.url,
    provider: {
      "@type": "Organization",
      name: "کاریکسو",
      url: baseUrl,
    },
    areaServed,
    // NO Offers/price (quote-based) and NO aggregateRating (no real reviews).
  };
  return ld;
}

export function faqLd(items: FaqItem[]): Json | null {
  if (items.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

export function itemListLd(opts: {
  name: string;
  items: { name: string; url: string }[];
}): Json {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: opts.name,
    itemListElement: opts.items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      url: it.url,
    })),
  };
}

/**
 * Person / ProfessionalService for a specialist. `includeRating` MUST be false
 * unless the profile has real, visible reviews. Never fabricates ratings.
 */
export function specialistLd(opts: {
  name: string;
  url: string;
  bio: string;
  jobTitle: string;
  cityName?: string | null;
  provinceName?: string | null;
  includeRating: boolean;
  rating?: number;
  reviewCount?: number;
}): Json[] {
  const address: Json = {
    "@type": "PostalAddress",
    addressCountry: "IR",
  };
  if (opts.cityName) address.addressLocality = opts.cityName;
  if (opts.provinceName) address.addressRegion = opts.provinceName;

  const person: Json = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: opts.name,
    description: opts.bio || undefined,
    jobTitle: opts.jobTitle,
    address,
    url: opts.url,
  };

  const service: Json = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name: `${opts.name} — ${opts.jobTitle}`,
    description: opts.bio || undefined,
    provider: { "@type": "Person", name: opts.name },
    areaServed:
      opts.cityName || opts.provinceName
        ? {
            "@type": "AdministrativeArea",
            name: opts.cityName ?? opts.provinceName ?? undefined,
          }
        : { "@type": "Country", name: "Iran" },
    url: opts.url,
  };

  // ONLY attach rating when there are genuine, visible reviews.
  if (opts.includeRating && opts.reviewCount && opts.reviewCount > 0 && opts.rating) {
    const rating = {
      "@type": "AggregateRating",
      ratingValue: opts.rating,
      reviewCount: opts.reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
    person.aggregateRating = rating;
    service.aggregateRating = rating;
  }

  return [person, service];
}

/** Render helper: serialize LD to a <script> string body. */
export function ldScript(obj: Json | Json[] | null): string {
  if (!obj) return "";
  return JSON.stringify(obj);
}
