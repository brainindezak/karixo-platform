import type { MetadataRoute } from "next";
import { CATEGORIES } from "@/db/taxonomy";
import { getSitemapSpecialists } from "@/services/search/specialistSearch";
import { getIndexableServiceMatrix } from "@/services/seo/serviceSeo";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";
  const now = new Date();

  // MUST INDEX — only public, canonical, meaningful URLs
  // SHOULD NOT INDEX (login, register, dashboards, private, search, etc.) are excluded
  const staticPages: MetadataRoute.Sitemap = [
    { url: baseUrl, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${baseUrl}/explore`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/services`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${baseUrl}/specialists`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}/contact`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}/faq`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${baseUrl}/terms`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${baseUrl}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
  ];

  const categoryPages = CATEGORIES.map((c) => ({
    url: `${baseUrl}/services/${c.slug}`,
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  // Service + service×province pages — ONLY those the indexability gate proves
  // have genuine public supply. Same gate as robots/canonical: no doorway pages,
  // no blind service×city matrix. Empty on DB failure → sitemap stays valid.
  let servicePages: MetadataRoute.Sitemap = [];
  let serviceLocationPages: MetadataRoute.Sitemap = [];
  let serviceCityPages: MetadataRoute.Sitemap = [];
  try {
    const matrix = await getIndexableServiceMatrix();
    servicePages = matrix.map((entry) => ({
      url: `${baseUrl}/service/${entry.slug}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));
    serviceLocationPages = matrix.flatMap((entry) =>
      entry.provinceSlugs.map((province) => ({
        url: `${baseUrl}/service/${entry.slug}/${province}`,
        lastModified: now,
        changeFrequency: "weekly" as const,
        priority: 0.7,
      }))
    );
    // City-level Local SEO pages — only cities the gate proves have supply.
    serviceCityPages = matrix.flatMap((entry) =>
      entry.cities.map((c) => ({
        url: `${baseUrl}/service/${entry.slug}/${c.provinceSlug}/${c.citySlug}`,
        lastModified: now,
        changeFrequency: "weekly" as const,
        priority: 0.65,
      }))
    );
  } catch {
    servicePages = [];
    serviceLocationPages = [];
    serviceCityPages = [];
  }

  // Specialist public profiles — only verified, active, public, meaningful
  // (P3): DB-first, bounded, so a newly approved specialist appears without
  // code changes and unverified/inactive profiles are never indexed.
  let specialistPages: MetadataRoute.Sitemap = [];
  try {
    const specialists = await getSitemapSpecialists();
    specialistPages = specialists.map((s) => ({
      url: `${baseUrl}/specialists/${s.id}`,
      lastModified: s.updatedAt ?? s.createdAt ?? now,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch {
    // If the DB is unavailable at build time, keep empty — sitemap still valid.
    specialistPages = [];
  }

  return [
    ...staticPages,
    ...categoryPages,
    ...servicePages,
    ...serviceLocationPages,
    ...serviceCityPages,
    ...specialistPages,
  ];
}
