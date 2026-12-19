import { NextRequest, NextResponse } from "next/server";
import { getPublicSelectableCatalogTree } from "@/services/catalog/publicCatalogCache";
import { projectPublicCatalogTree } from "@/core/catalog/publicProjection";

// ─── ACTIVE CATALOG (read-only) ─────────────────────────────────────────────
// GET /api/catalog/active — the selectable catalog for pickers.
// Only active service + subcategory + top-level category rows are returned.
// No PII, admin-only rationale, or specialist evidence hints are returned.
// This is the same data the public services directory renders, served from the DB — the
// selection path never reads the seed file at runtime.

export async function GET(req: NextRequest) {
  void req;
  const tree = await getPublicSelectableCatalogTree();
  // The shared pure projection redacts every service shape, including both
  // the flat legacy list and nested third-level groups.
  const { categories } = projectPublicCatalogTree(tree);
  return NextResponse.json(
    { success: true, data: { categories } },
    { headers: { "Cache-Control": "public, max-age=60" } }
  );
}
