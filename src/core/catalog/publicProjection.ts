import type { CatalogSpecialty, CatalogTree } from "@/db/catalog";

/** Public catalog shape without review-only rationale or specialist guidance. */
export function projectPublicCatalogTree(tree: CatalogTree) {
  const publicSpecialty = ({
    reasonFa: _reasonFa,
    riskSource: _riskSource,
    evidenceHints: _evidenceHints,
    ...rest
  }: CatalogSpecialty) => rest;

  return {
    categories: tree.categories.map((category) => ({
      ...category,
      subcategories: category.subcategories.map((subcategory) => ({
        ...subcategory,
        specialties: subcategory.specialties.map(publicSpecialty),
        groups: subcategory.groups.map((group) => ({
          ...group,
          specialties: group.specialties.map(publicSpecialty),
        })),
      })),
    })),
  };
}
