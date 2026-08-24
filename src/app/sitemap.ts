import type { MetadataRoute } from "next";
import { CATEGORIES } from "@/db/taxonomy";
import { querySpecialists } from "@/db/specialists";

export default function sitemap(): MetadataRoute.Sitemap {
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

  // Specialist public profiles — only verified, active, public, meaningful
  // Using mock registry as build-time seed (real DB-backed path also exists via API)
  // This gives search engines discovery of real specialist entities
  let specialistPages: MetadataRoute.Sitemap = [];
  try {
    const specialists = querySpecialists({ verifiedOnly: true, activeOnly: true });
    specialistPages = specialists.slice(0, 50).map((s) => ({
      url: `${baseUrl}/specialists/${s.id}`,
      lastModified: new Date(s.createdAt),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch {
    // If registry fails, keep empty — sitemap still valid
    specialistPages = [];
  }

  return [...staticPages, ...categoryPages, ...specialistPages];
}
