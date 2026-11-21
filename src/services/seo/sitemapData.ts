import { unstable_cache } from "next/cache";
import { getIndexableServiceMatrix } from "./serviceSeo";
import { buildSitemapEntries } from "./sitemapEntries";

// Hosting builds have no production DB. Read on request, cache successful supply,
// and never cache an empty result caused by a connection error.
const readSupply = unstable_cache(getIndexableServiceMatrix, ["seo-service-matrix-v2"], { revalidate: 3600 });
export async function loadSitemap() {
  return buildSitemapEntries(await readSupply().catch(() => []));
}
