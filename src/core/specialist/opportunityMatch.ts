// ─── SPECIALIST OPPORTUNITY MATCHING ────────────────────────────────────────
// Pure predicate deciding whether one public-marketplace request is a fitting
// opportunity for one specialist, based on the specialist's REAL settings:
//   - claimed services (specialist_services, active) and subcategory tags
//   - active delivery configurations (service_booking_configs): delivery
//     modes, service-area cities, allows-outside-area
//   - legal qualification: license-required services need an approved,
//     unexpired qualification row (the same bar the offer gate enforces)
//   - profile availability and base province/city (fallback area)
//
// Design rule: never hide a valid opportunity. A service with NO delivery
// configuration yet, or with empty deliveryModes ("not configured"), stays
// eligible — only an explicitly configured presence-only delivery restricts
// by location. Specialists with NO structured settings at all fall back to
// the legacy skills/province matching in the caller, never to an empty board.

export interface SpecialistDeliveryConfigLite {
  deliveryModes: string[];
  serviceAreaCityIds: string[];
  allowsOutsideArea: boolean;
}

export interface SpecialistOpportunityContext {
  isAvailable: boolean;
  /** Active specialist_services.serviceId rows. */
  claimedServiceIds: string[];
  /**
   * Category ids that count as "the specialist works in this area of the
   * catalog": subcategory tags from claims PLUS the categoryId of every
   * claimed/configured service. Compared against the request service's
   * category chain (its category and ancestors).
   */
  claimedCategoryIds: string[];
  /** Services with an ACTIVE delivery configuration. */
  configuredServiceIds: string[];
  configsByServiceId: Map<string, SpecialistDeliveryConfigLite>;
  /** Approved + unexpired qualification serviceIds. */
  approvedQualificationServiceIds: string[];
  /** Resolver: does this service legally require a license? (risk profile / admin override) */
  serviceRequiresLicense: (serviceId: string) => boolean;
  profileProvinceId: string | null;
  profileCityId: string | null;
  /** cityId → provinceId, to resolve configured area cities to provinces. */
  cityProvinceById: Map<string, string | null>;
}

export interface OpportunityRequestLite {
  serviceId: string | null;
  categoryId: string | null;
  /** The request service's category chain (categoryId + ancestors); caller-supplied. */
  serviceCategoryChainIds: string[];
  provinceId: string | null;
  cityId: string | null;
}

export type OpportunityMatchReason =
  | "match"
  | "unavailable"
  | "service_not_offered"
  | "license_missing"
  | "outside_service_area";

export interface OpportunityMatchResult {
  match: boolean;
  reason: OpportunityMatchReason;
}

const PRESENCE_MODES = new Set(["in_person", "on_site"]);

function areaMatches(
  ctx: SpecialistOpportunityContext,
  config: SpecialistDeliveryConfigLite,
  req: OpportunityRequestLite,
): boolean {
  if (config.allowsOutsideArea) return true;
  const areaCityIds = config.serviceAreaCityIds ?? [];
  if (req.cityId && areaCityIds.includes(req.cityId)) return true;
  if (req.provinceId) {
    for (const cityId of areaCityIds) {
      if (ctx.cityProvinceById.get(cityId) === req.provinceId) return true;
    }
    // No configured area cities at all → the profile's own province/city is
    // the fallback area (legacy configs predate the area editor).
    if (areaCityIds.length === 0 && ctx.profileProvinceId === req.provinceId) return true;
  }
  if (areaCityIds.length === 0 && req.cityId && ctx.profileCityId === req.cityId) return true;
  return false;
}

export function matchSpecialistOpportunity(
  ctx: SpecialistOpportunityContext,
  req: OpportunityRequestLite,
): OpportunityMatchResult {
  if (!ctx.isAvailable) return { match: false, reason: "unavailable" };

  const claimed = new Set(ctx.claimedServiceIds);
  const configured = new Set(ctx.configuredServiceIds);
  const claimedCategories = new Set(ctx.claimedCategoryIds);

  if (req.serviceId) {
    const serviceOffered =
      claimed.has(req.serviceId) ||
      configured.has(req.serviceId) ||
      req.serviceCategoryChainIds.some((id) => claimedCategories.has(id));
    if (!serviceOffered) return { match: false, reason: "service_not_offered" };

    if (
      ctx.serviceRequiresLicense(req.serviceId) &&
      !ctx.approvedQualificationServiceIds.includes(req.serviceId)
    ) {
      return { match: false, reason: "license_missing" };
    }

    const config = ctx.configsByServiceId.get(req.serviceId);
    if (config) {
      const modes = config.deliveryModes ?? [];
      if (modes.includes("online")) return { match: true, reason: "match" };
      if (modes.length === 0) return { match: true, reason: "match" };
      if (modes.some((m) => PRESENCE_MODES.has(m))) {
        return areaMatches(ctx, config, req)
          ? { match: true, reason: "match" }
          : { match: false, reason: "outside_service_area" };
      }
      // Unknown/legacy modes only: stay eligible rather than hide the job.
      return { match: true, reason: "match" };
    }
    return { match: true, reason: "match" };
  }

  // Service-less (generic) requests: identity-gated at offer time. Show them
  // when the category is one the specialist works in, or same base province.
  const categoryOffered =
    (req.categoryId !== null && claimedCategories.has(req.categoryId)) ||
    req.serviceCategoryChainIds.some((id) => claimedCategories.has(id));
  if (categoryOffered) return { match: true, reason: "match" };
  if (req.provinceId && ctx.profileProvinceId === req.provinceId) {
    return { match: true, reason: "match" };
  }
  return { match: false, reason: "service_not_offered" };
}

/** True when the specialist has any structured service settings at all. */
export function hasStructuredOpportunitySettings(ctx: {
  claimedServiceIds: string[];
  configuredServiceIds: string[];
  approvedQualificationServiceIds: string[];
}): boolean {
  return (
    ctx.claimedServiceIds.length > 0 ||
    ctx.configuredServiceIds.length > 0 ||
    ctx.approvedQualificationServiceIds.length > 0
  );
}
