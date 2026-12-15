import "server-only";

import { revalidateTag, unstable_cache } from "next/cache";
import { db } from "@/db";
import { fetchCatalogTree } from "@/db/catalog";

/**
 * Shared public catalog projection used by public HTML surfaces.
 *
 * These pages are request-rendered while the root nonce CSP is enabled, so
 * route-level ISR cannot protect their direct PostgreSQL reads. Cache the
 * public, active-only tree independently for one minute and invalidate it
 * immediately after admin catalog writes. Risk-decision details are not used
 * by these pages, so avoid the extra service_risk_overrides query.
 */
export const getPublicCatalogTree = unstable_cache(
  async () => fetchCatalogTree(db, { activeOnly: true, includeRisk: false }),
  ["karixo-public-catalog-tree-v1"],
  { revalidate: 60, tags: ["public-catalog"] }
);

/** Public picker projection includes risk levels but never admin-only reasons. */
export const getPublicSelectableCatalogTree = unstable_cache(
  async () => fetchCatalogTree(db, { activeOnly: true, includeRisk: true }),
  ["karixo-public-selectable-catalog-tree-v1"],
  { revalidate: 60, tags: ["public-catalog"] }
);

/** Invalidate every public HTML projection after a successful catalog write. */
export function invalidatePublicCatalogCache(): void {
  revalidateTag("public-catalog", { expire: 0 });
}
