import { NextRequest, NextResponse } from "next/server";
import {
  CATEGORIES,
  ALL_SPECIALTIES,
  CATEGORY_BY_SLUG,
  TAXONOMY_STATS,
  getSubcategorySpecialties,
  serviceIdFromSlug,
} from "@/db/taxonomy";

/**
 * Taxonomy endpoint — the API face of the single service-taxonomy source.
 *   /api/categories                  → full tree (categories → subs → specialties)
 *   /api/categories?category=slug    → one category's subtree
 *   /api/categories?flat=specialties → flat specialty list (for pickers)
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const categorySlug = url.searchParams.get("category");
  const flat = url.searchParams.get("flat");

  if (flat === "specialties") {
    return NextResponse.json({
      success: true,
      data: ALL_SPECIALTIES.map((specialty) => ({
        // `slug` is the taxonomy slug; `id` is the canonical service id the
        // API/DB contract uses (`svc_<slug-with-underscores>`). Clients must
        // never confuse the two: sending `svc_<slug-with-hyphens>` to a
        // service endpoint 404s with «خدمت در کاتالوگ یافت نشد».
        id: serviceIdFromSlug(specialty.slug),
        slug: specialty.slug,
        name: specialty.name,
        categorySlug: specialty.categorySlug,
        categoryName: specialty.categoryName,
        categoryIcon: specialty.categoryIcon,
        subcategorySlug: specialty.subcategorySlug,
        subcategoryName: specialty.subcategoryName,
      })),
      total: ALL_SPECIALTIES.length,
    });
  }

  if (categorySlug) {
    const category = CATEGORY_BY_SLUG.get(categorySlug);
    if (!category) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "دسته‌بندی یافت نشد" },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true, data: category });
  }

  return NextResponse.json({
    success: true,
    data: CATEGORIES.map((category) => ({
      id: category.slug,
      slug: category.slug,
      name: category.name,
      nameEn: category.nameEn,
      icon: category.icon,
      subcategories: category.subcategories.map((sub) => ({
        slug: sub.slug,
        name: sub.name,
        // 4th-level groups (زیرزیردسته) when the subcategory is organized
        // into service groups (empty otherwise — backward compatible).
        services: (sub.services ?? []).map((g) => ({
          slug: g.slug,
          name: g.name,
          specialties: g.specialties.map((s) => ({
            id: serviceIdFromSlug(s.slug),
            slug: s.slug,
            name: s.name,
          })),
        })),
        // Flattened specialty list (direct + grouped) — stable for clients.
        specialties: getSubcategorySpecialties(sub).map((s) => ({
          id: serviceIdFromSlug(s.slug),
          slug: s.slug,
          name: s.name,
        })),
      })),
      specialtyCount: category.subcategories.reduce(
        (sum, sub) => sum + getSubcategorySpecialties(sub).length,
        0
      ),
    })),
    stats: TAXONOMY_STATS,
  });
}
