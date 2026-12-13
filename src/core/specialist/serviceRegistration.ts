import { hasServiceArea, isDeliveryMode, locationRequired } from "@/core/specialist/deliveryCapabilities";

export type PersistedServiceRegistration = {
  deliveryModes: unknown;
  requiresVisit: boolean | null;
  serviceAreaCityIds: unknown;
  serviceRadiusKm: number | string | null;
};

/**
 * A qualification may start only after an actual, structurally valid delivery
 * choice has been persisted. Legacy/default rows with no delivery mode remain
 * visible, but do not count as service registration.
 */
export function hasValidServiceRegistration(
  config: PersistedServiceRegistration | null | undefined,
  specialistFallback?: { cityId?: string | null; maxTravelDistance?: number | null },
): boolean {
  if (!config || !Array.isArray(config.deliveryModes) || config.deliveryModes.length === 0) return false;
  if (!config.deliveryModes.every((mode): mode is string => typeof mode === "string" && isDeliveryMode(mode))) return false;
  const modes = [...new Set(config.deliveryModes as string[])];
  if (config.requiresVisit && !modes.some((mode) => mode === "in_person" || mode === "on_site")) return false;
  if (!locationRequired(modes as Array<"online" | "in_person" | "on_site">)) return true;
  const cityIds = Array.isArray(config.serviceAreaCityIds)
    ? config.serviceAreaCityIds.filter((city): city is string => typeof city === "string" && city.length > 0)
    : [];
  const radius = config.serviceRadiusKm === null ? null : Number(config.serviceRadiusKm);
  return hasServiceArea({ cityIds, radiusKm: Number.isFinite(radius) && radius !== null && radius > 0 ? radius : null, allowsOutsideArea: false }, specialistFallback);
}
