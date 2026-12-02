import { unstable_cache } from "next/cache";
import { db } from "@/db";
import { fetchCatalogTree } from "@/db/catalog";
import { getIndexableServiceMatrix } from "./serviceSeo";
import { buildSitemapEntries } from "./sitemapEntries";

// Hosting builds have no production DB. Read on request, cache successful supply,
// and never cache an empty result caused by a connection error.
const readSupply = unstable_cache(getIndexableServiceMatrix, ["seo-service-matrix-v2"], { revalidate: 3600 });

// Top-level category paths — live DB so admin-created categories are indexed.
const readCategorySlugs = unstable_cache(
  async () => {
    const tree = await fetchCatalogTree(db, { activeOnly: true });
    return tree.categories.map((c) => c.slug);
  },
  ["sitemap-category-slugs-v1"],
  { revalidate: 3600 }
);

export async function loadSitemap() {
  const [matrix, categorySlugs] = await Promise.all([
    readSupply().catch(() => []),
    readCategorySlugs().catch(() => []),
  ]);
  return buildSitemapEntries(matrix, categorySlugs);
}
