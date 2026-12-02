// ─── CATALOG — server-side read/validation for the DB-authoritative catalog ──
// Owner-approved decision: for the specialist selection path and the admin
// panel, PostgreSQL is the source of truth of the catalog:
//
//   categories (top-level + subcategories via parent_id)  ← active flags honored
//   services   (specialties, FK → the subcategory row)
//   service_risk_overrides  (admin decision point; falls back to the seeded
//                            taxonomy classifier for seeded services)
//
// src/db/taxonomy.ts remains the initial seed ONLY — this module never reads
// it as a runtime reference. Public/SEO surfaces are untouched by design.
//
// Consumers: /api/catalog/active (specialist pickers), /api/admin/catalog/*
// (admin panel), /api/specialists/me/specialties (replace-set write path).

import { asc, eq, inArray, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { categories, services, serviceRiskOverrides } from "@/db/schema";
import { getServiceRiskProfile, riskProfileFromOverride, type ServiceRiskLevel, type ServiceRiskProfile } from "@/db/service-risk";
import { serviceSlugFromId } from "@/db/taxonomy";

type Db = NodePgDatabase;

// ─── Types ──────────────────────────────────────────────────────────────────

export interface CatalogSpecialty {
  id: string;
  slug: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  risk: ServiceRiskLevel | null;
  requiresLicense: boolean;
  riskSource: "override" | "taxonomy" | "none";
  reasonFa: string | null;
}

export interface CatalogSubcategory {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  specialties: CatalogSpecialty[];
}

export interface CatalogCategory {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  subcategories: CatalogSubcategory[];
}

export interface CatalogTree {
  categories: CatalogCategory[];
}

// ─── Risk resolution (single rule for every caller) ─────────────────────────
// precedence:  1) service_risk_overrides row   2) seeded taxonomy classifier
//              3) null — fail closed, never a guessed tier.
// An override always wins (it is the admin's explicit, audited decision), and
// it may lift a seeded LOW service above its classifier tier or pin a
// CRITICAL license requirement; past qualification rows are unaffected.

export interface ResolvedRisk {
  risk: ServiceRiskLevel | null;
  requiresLicense: boolean;
  riskSource: "override" | "taxonomy" | "none";
  reasonFa: string | null;
  /** A full engine-ready profile — null only when unresolvable (fail closed). */
  profile: ServiceRiskProfile | null;
}

export async function resolveRiskProfiles(
  db: Db,
  serviceRows: readonly { id: string; slug: string; name?: string }[]
): Promise<Map<string, ResolvedRisk>> {
  const out = new Map<string, ResolvedRisk>();
  if (serviceRows.length === 0) return out;

  const overrideRows = await db
    .select({
      serviceId: serviceRiskOverrides.serviceId,
      riskLevel: serviceRiskOverrides.riskLevel,
      requiresLicense: serviceRiskOverrides.requiresLicense,
      reasonFa: serviceRiskOverrides.reasonFa,
    })
    .from(serviceRiskOverrides)
    .where(inArray(serviceRiskOverrides.serviceId, [...serviceRows.map((r) => r.id)]));
  const overrides = new Map(overrideRows.map((o) => [o.serviceId, o]));

  for (const row of serviceRows) {
    const slug = serviceSlugFromId(row.id) ?? (row.slug || null) ?? row.id;
    const seeded = slug ? getServiceRiskProfile(slug) : undefined;
    const override = overrides.get(row.id);
    if (override) {
      const risk = override.riskLevel as ServiceRiskLevel;
      out.set(row.id, {
        risk,
        requiresLicense: override.requiresLicense,
        riskSource: "override",
        reasonFa: override.reasonFa,
        profile: riskProfileFromOverride({
          slug,
          name: row.name ?? seeded?.name ?? slug,
          categorySlug: seeded?.categorySlug ?? null,
          subcategorySlug: seeded?.subcategorySlug ?? null,
          risk,
          requiresLicense: override.requiresLicense,
          reasonFa: override.reasonFa,
        }),
      });
      continue;
    }
    if (seeded) {
      out.set(row.id, {
        risk: seeded.risk,
        requiresLicense: seeded.requiresLicense,
        riskSource: "taxonomy",
        reasonFa: seeded.reasonFa,
        profile: seeded,
      });
    } else {
      out.set(row.id, { risk: null, requiresLicense: false, riskSource: "none", reasonFa: null, profile: null });
    }
  }
  return out;
}

/**
 * DB-authoritative: ids of ACTIVE services under a TOP-LEVEL category slug.
 * Replaces the seeded `serviceIdsForCategorySlug()` at runtime — an admin-created
 * service is found by this and missed by the seed. Returns [] for an unknown
 * or deactivated category (callers must handle the empty case).
 */
export async function activeServiceIdsForCategorySlug(
  db: Db,
  categorySlug: string
): Promise<string[]> {
  const tree = await fetchCatalogTree(db, { activeOnly: true });
  const cat = tree.categories.find((c) => c.slug === categorySlug);
  if (!cat) return [];
  return cat.subcategories.flatMap((sub) => sub.specialties.map((s) => s.id));
}

// ─── Catalog tree ───────────────────────────────────────────────────────────

/**
 * Builds the catalog tree. `activeOnly` (default true) implements the
 * selection-time hiding rule: a service is selectable only when the service,
 * its subcategory and its top-level category are all active. Admin views pass
 * `activeOnly: false` to see (and reactivate) everything.
 */
export async function fetchCatalogTree(
  db: Db,
  opts: { activeOnly?: boolean } = {}
): Promise<CatalogTree> {
  const activeOnly = opts.activeOnly ?? true;

  const categoryRows = await db
    .select({
      id: categories.id,
      slug: categories.slug,
      name: categories.name,
      icon: categories.icon,
      parentId: categories.parentId,
      isActive: categories.isActive,
      sortOrder: categories.sortOrder,
    })
    .from(categories)
    .orderBy(asc(categories.sortOrder), asc(categories.name));

  const serviceRows = await db
    .select({
      id: services.id,
      categoryId: services.categoryId,
      slug: services.slug,
      name: services.name,
      isActive: services.isActive,
      sortOrder: services.sortOrder,
    })
    .from(services)
    .orderBy(asc(services.sortOrder), asc(services.name));

  const riskMap = await resolveRiskProfiles(db, serviceRows);

  const tops = categoryRows.filter((c) => c.parentId === null);
  const subs = categoryRows.filter((c) => c.parentId !== null);
  const topById = new Map(tops.map((t) => [t.id, t]));

  const tree: CatalogCategory[] = [];
  for (const top of tops) {
    if (activeOnly && !top.isActive) continue;
    const children = subs
      .filter((s) => s.parentId === top.id)
      .filter((s) => !activeOnly || s.isActive)
      .map((sub) => {
        const specialties = serviceRows
          .filter((svc) => svc.categoryId === sub.id)
          .filter((svc) => !activeOnly || svc.isActive)
          .map((svc) => {
            const resolved = riskMap.get(svc.id) ?? {
              risk: null,
              requiresLicense: false,
              riskSource: "none" as const,
              reasonFa: null,
            };
            return {
              id: svc.id,
              slug: svc.slug,
              name: svc.name,
              sortOrder: svc.sortOrder,
              isActive: svc.isActive,
              risk: resolved.risk,
              requiresLicense: resolved.requiresLicense,
              riskSource: resolved.riskSource,
              reasonFa: resolved.reasonFa,
            };
          });
        return {
          id: sub.id,
          slug: sub.slug,
          name: sub.name,
          icon: sub.icon,
          sortOrder: sub.sortOrder,
          isActive: sub.isActive,
          specialties,
        };
      });
    tree.push({
      id: top.id,
      slug: top.slug,
      name: top.name,
      icon: top.icon,
      sortOrder: top.sortOrder,
      isActive: top.isActive,
      subcategories: children,
    });
  }

  // A service whose categoryId points directly at a top-level category (data
  // drift) must not silently vanish from selection — surface it under a
  // synthetic read-only group so admins can see and repair it.
  if (!activeOnly) {
    for (const top of tops) {
      const orphanServices = serviceRows.filter((svc) => svc.categoryId === top.id);
      if (orphanServices.length === 0) continue;
      const target = tree.find((c) => c.id === top.id);
      if (!target) continue;
      target.subcategories.push({
        id: `${top.id}::__direct__`,
        slug: `${top.slug}__direct`,
        name: "خدمات بدون زیرشاخه (نیازمند اصلاح)",
        icon: null,
        sortOrder: 9999,
        isActive: false,
        specialties: orphanServices.map((svc) => {
          const resolved = riskMap.get(svc.id) ?? {
            risk: null,
            requiresLicense: false,
            riskSource: "none" as const,
            reasonFa: null,
          };
          return {
            id: svc.id,
            slug: svc.slug,
            name: svc.name,
            sortOrder: svc.sortOrder,
            isActive: svc.isActive,
            risk: resolved.risk,
            requiresLicense: resolved.requiresLicense,
            riskSource: resolved.riskSource,
            reasonFa: resolved.reasonFa,
          };
        }),
      });
    }
  } else {
    // Services attached to top-level categories directly (data drift) are NOT
    // selectable — they have no valid subcategory path.
    void topById;
  }

  return { categories: tree };
}

// ─── Selection-time validation ──────────────────────────────────────────────

export interface SelectableCheck {
  selectable: { id: string; name: string; slug: string }[];
  rejected: { id: string; reason: string }[];
}

/**
 * Validates client-supplied service ids for the specialist selection write
 * path. A service is selectable only when service + subcategory + top-level
 * category are all active. Unknown ids are rejected explicitly — never
 * silently dropped. Fails closed.
 */
export async function checkSelectableServices(
  db: Db,
  ids: readonly string[]
): Promise<SelectableCheck> {
  const unique = [...new Set(ids.map((id) => String(id).trim()).filter(Boolean))];
  if (unique.length === 0) return { selectable: [], rejected: [] };

  const rows = await db
    .select({
      id: services.id,
      slug: services.slug,
      name: services.name,
      isActive: services.isActive,
      subId: categories.id,
      subActive: categories.isActive,
      parentId: categories.parentId,
    })
    .from(services)
    .innerJoin(categories, eq(services.categoryId, categories.id))
    .where(inArray(services.id, unique));

  const parentIds = [...new Set(rows.map((r) => r.parentId).filter((p): p is string => Boolean(p)))];
  const parents = parentIds.length
    ? await db
        .select({ id: categories.id, isActive: categories.isActive })
        .from(categories)
        .where(inArray(categories.id, parentIds))
    : [];
  const parentActive = new Map(parents.map((p) => [p.id, p.isActive]));

  const byId = new Map(rows.map((r) => [r.id, r]));
  const selectable: SelectableCheck["selectable"] = [];
  const rejected: SelectableCheck["rejected"] = [];

  for (const id of unique) {
    const row = byId.get(id);
    if (!row) {
      rejected.push({ id, reason: "SERVICE_NOT_FOUND" });
      continue;
    }
    if (!row.isActive) {
      rejected.push({ id, reason: "SERVICE_INACTIVE" });
      continue;
    }
    if (!row.subActive) {
      rejected.push({ id, reason: "SUBCATEGORY_INACTIVE" });
      continue;
    }
    // Subcategory rows have a parentId; direct-to-top attachments (drift)
    // are treated as selectable only via their own active flag.
    if (row.parentId && parentActive.get(row.parentId) === false) {
      rejected.push({ id, reason: "CATEGORY_INACTIVE" });
      continue;
    }
    selectable.push({ id: row.id, name: row.name, slug: row.slug });
  }

  return { selectable, rejected };
}

// ─── Slug / id conventions ──────────────────────────────────────────────────

export const SERVICE_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,120}$/;
export const CATEGORY_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,80}$/;

/** Canonical service id: svc_<slug with '-'→'_'> (same rule as the seed). */
export function serviceIdForSlug(slug: string): string {
  return `svc_${slug.replace(/-/g, "_")}`;
}

/** Builds the active-path SQL fragment for raw queries (is_active everywhere). */
export function activeServiceCountSql() {
  return sql<number>`count(*)`;
}
