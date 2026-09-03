// ─── TAXONOMY → DATABASE SEED ROWS ─────────────────────────────────────────
// The ONLY place that derives DB rows from the taxonomy single source of
// truth. Both seed entry points (src/db/seed-db.ts and the dev /api/seed
// route) consume these builders so the `categories` / `services` tables are
// always a pure, complete mirror of taxonomy.ts:
//   categories: 25 top-level rows + 100 subcategory rows (parent_id hierarchy)
//   services:   all 901 specialty rows (category_id = subcategory slug)
// Any category/subcategory/specialty added to taxonomy.ts propagates here
// automatically — no separate hand-maintained list may exist.

import { CATEGORIES, ALL_SUBCATEGORIES, ALL_SPECIALTIES, serviceIdFromSlug } from "./taxonomy";

export interface CategorySeedRow {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  parentId: string | null;
  sortOrder: number;
}

export interface ServiceSeedRow {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  sortOrder: number;
}

export interface TaxonomySeedRows {
  categoryRows: CategorySeedRow[];
  serviceRows: ServiceSeedRow[];
}

export function buildTaxonomySeedRows(): TaxonomySeedRows {
  const categoryRows: CategorySeedRow[] = [
    ...CATEGORIES.map((c, i) => ({
      id: c.slug,
      name: c.name,
      slug: c.slug,
      icon: c.icon,
      parentId: null,
      sortOrder: i,
    })),
    ...ALL_SUBCATEGORIES.map((sub, i) => ({
      id: sub.slug,
      name: sub.name,
      slug: sub.slug,
      icon: null,
      parentId: sub.categorySlug,
      sortOrder: i,
    })),
  ];

  const serviceRows: ServiceSeedRow[] = ALL_SPECIALTIES.map((s, i) => ({
    id: serviceIdFromSlug(s.slug),
    categoryId: s.subcategorySlug,
    name: s.name,
    slug: s.slug,
    sortOrder: i,
  }));

  return { categoryRows, serviceRows };
}
