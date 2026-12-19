// DB-backed specialist service picker projection. The public catalog remains the
// source of truth; this leaf transforms its hierarchical tree for the dependent
// Category → Subcategory → Group → Service picker without importing the DB.

export type ServiceRiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface CatalogServiceNode {
  id: string;
  slug: string;
  name: string;
  keywords: string[];
  risk: ServiceRiskLevel | null;
  requiresLicense: boolean;
  evidenceHints: string[];
}

export interface CatalogGroupNode {
  id: string;
  name: string;
  keywords: string[];
  specialties: CatalogServiceNode[];
}

export interface CatalogSubcategoryNode {
  id: string;
  name: string;
  keywords: string[];
  groups: CatalogGroupNode[];
  specialties: CatalogServiceNode[];
}

export interface CatalogCategoryNode {
  id: string;
  name: string;
  icon: string | null;
  keywords: string[];
  subcategories: CatalogSubcategoryNode[];
}

export interface SpecialistServiceCatalogEntry extends CatalogServiceNode {
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryKeywords: string[];
  subcategoryId: string;
  subcategoryName: string;
  subcategoryKeywords: string[];
  groupId: string | null;
  groupName: string | null;
  groupKeywords: string[];
}

/** Flatten the selectable DB tree while retaining every dependent tag level. */
export function flattenSpecialistServiceCatalog(
  categories: readonly CatalogCategoryNode[],
): SpecialistServiceCatalogEntry[] {
  const result: SpecialistServiceCatalogEntry[] = [];

  for (const category of categories) {
    for (const subcategory of category.subcategories) {
      const groupByServiceId = new Map<string, CatalogGroupNode>();
      for (const group of subcategory.groups) {
        for (const service of group.specialties) groupByServiceId.set(service.id, group);
      }

      for (const service of subcategory.specialties) {
        const group = groupByServiceId.get(service.id);
        // Explicitly project the picker contract instead of spreading DB tree
        // rows: a runtime object also carries internal decision metadata such
        // as `reasonFa`/`riskSource` that does not belong in specialist UI/API
        // payloads even though this pure leaf does not type those fields.
        result.push({
          id: service.id,
          slug: service.slug,
          name: service.name,
          keywords: [...service.keywords],
          risk: service.risk,
          requiresLicense: service.requiresLicense,
          evidenceHints: [...service.evidenceHints],
          categoryId: category.id,
          categoryName: category.name,
          categoryIcon: category.icon ?? "🗂️",
          categoryKeywords: [...category.keywords],
          subcategoryId: subcategory.id,
          subcategoryName: subcategory.name,
          subcategoryKeywords: [...subcategory.keywords],
          groupId: group?.id ?? null,
          groupName: group?.name ?? null,
          groupKeywords: group ? [...group.keywords] : [],
        });
      }
    }
  }

  return result;
}

/** Apply the active category and optional multi-select dependent tags. */
export function filterSpecialistServiceCatalog(
  catalog: readonly SpecialistServiceCatalogEntry[],
  categoryId: string,
  subcategoryIds: readonly string[],
  groupIds: readonly string[],
): SpecialistServiceCatalogEntry[] {
  if (!categoryId) return [];
  const subcategoryFilter = new Set(subcategoryIds);
  const groupFilter = new Set(groupIds);

  return catalog.filter((service) =>
    service.categoryId === categoryId &&
    (subcategoryFilter.size === 0 || subcategoryFilter.has(service.subcategoryId)) &&
    (groupFilter.size === 0 || (service.groupId !== null && groupFilter.has(service.groupId)))
  );
}
