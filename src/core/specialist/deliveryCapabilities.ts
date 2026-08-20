// ─── KARIXO SERVICE DELIVERY CAPABILITIES ──────────────────────────────────
// Per-service execution model for a specialist. This is NOT a payment engine:
// preferred milestone work is a preference only. Contract payment mode still
// comes from platform PaymentPolicy (resolvePaymentPolicy).
//
// Empty `deliveryModes` means "not yet configured" — existing specialists stay
// eligible for the marketplace. Saving a config requires at least one mode.

import { DEFAULT_PAYMENT_POLICY, type PaymentMode } from "@/core/finance/paymentPolicy";

export const DELIVERY_MODES = ["online", "in_person", "on_site"] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export interface ServiceAreaInput {
  cityIds: string[];
  radiusKm: number | null;
  allowsOutsideArea: boolean;
}

export interface DeliveryCapabilityInput {
  deliveryModes: string[];
  requiresVisit: boolean;
  requiresScheduling: boolean;
  acceptsUrgent: boolean;
  serviceArea: ServiceAreaInput;
  durationMinutes: number | null;
  customerPrerequisites: string;
  acceptsMilestoneWork: boolean;
  isActive: boolean;
}

export interface DeliveryCapabilityView extends DeliveryCapabilityInput {
  isHybrid: boolean;
  locationRequired: boolean;
  platformPaymentMode: PaymentMode;
}

export type CapabilityErrorCode =
  | "DELIVERY_MODE_REQUIRED"
  | "DELIVERY_MODE_INVALID"
  | "VISIT_REQUIRES_PRESENCE"
  | "SERVICE_AREA_REQUIRED"
  | "RADIUS_INVALID"
  | "DURATION_INVALID"
  | "PAYMENT_POLICY_SERVER_CONTROLLED"
  | "PREREQUISITES_TOO_LONG";

export class CapabilityError extends Error {
  constructor(
    public readonly code: CapabilityErrorCode,
    message: string
  ) {
    super(message);
    this.name = "CapabilityError";
  }
}

const MAX_CITIES = 40;
const MAX_PREREQUISITES = 500;
const MAX_RADIUS_KM = 500;
const MAX_DURATION = 24 * 60 * 14; // two weeks in minutes

export function isDeliveryMode(value: string): value is DeliveryMode {
  return (DELIVERY_MODES as readonly string[]).includes(value);
}

export function uniqueModes(modes: string[]): DeliveryMode[] {
  const seen = new Set<DeliveryMode>();
  for (const raw of modes) {
    const mode = String(raw).trim();
    if (isDeliveryMode(mode)) seen.add(mode);
  }
  return [...seen];
}

export function isHybrid(modes: DeliveryMode[]): boolean {
  const hasOnline = modes.includes("online");
  const hasPresence = modes.includes("in_person") || modes.includes("on_site");
  return hasOnline && hasPresence;
}

export function locationRequired(modes: DeliveryMode[]): boolean {
  return modes.includes("on_site") || modes.includes("in_person");
}

export function hasServiceArea(
  area: ServiceAreaInput,
  specialistFallback?: { cityId?: string | null; maxTravelDistance?: number | null }
): boolean {
  if (area.cityIds.length > 0) return true;
  if (area.radiusKm != null && area.radiusKm > 0) return true;
  if (specialistFallback?.cityId) return true;
  if (specialistFallback?.maxTravelDistance && specialistFallback.maxTravelDistance > 0) {
    return true;
  }
  return false;
}

/** Rejects client attempts to dictate the contract payment mode. */
export function assertNoClientPaymentAuthority(body: Record<string, unknown>): void {
  if (
    body.paymentMode !== undefined ||
    body.payment_mode !== undefined ||
    body.contactUnlockRule !== undefined ||
    body.feePolicyId !== undefined
  ) {
    throw new CapabilityError(
      "PAYMENT_POLICY_SERVER_CONTROLLED",
      "شیوه پرداخت و آزادسازی تماس توسط سیاست پلتفرم تعیین می‌شود"
    );
  }
}

export function parseDeliveryInput(
  body: Record<string, unknown>,
  specialistFallback?: { cityId?: string | null; maxTravelDistance?: number | null }
): DeliveryCapabilityInput {
  assertNoClientPaymentAuthority(body);

  const rawModes = Array.isArray(body.deliveryModes) ? body.deliveryModes.map(String) : [];
  for (const mode of rawModes) {
    if (!isDeliveryMode(mode)) {
      throw new CapabilityError("DELIVERY_MODE_INVALID", "روش ارائه خدمت نامعتبر است");
    }
  }
  const deliveryModes = uniqueModes(rawModes);
  if (deliveryModes.length === 0) {
    throw new CapabilityError("DELIVERY_MODE_REQUIRED", "حداقل یک روش ارائه خدمت را انتخاب کنید");
  }

  const requiresVisit = Boolean(body.requiresVisit);
  const requiresScheduling = Boolean(body.requiresScheduling);
  const acceptsUrgent = Boolean(body.acceptsUrgent);
  const acceptsMilestoneWork = Boolean(body.acceptsMilestoneWork);
  const isActive = body.isActive === undefined ? true : Boolean(body.isActive);

  if (requiresVisit && !deliveryModes.includes("on_site") && !deliveryModes.includes("in_person")) {
    throw new CapabilityError(
      "VISIT_REQUIRES_PRESENCE",
      "بازدید حضوری فقط برای خدمات حضوری یا در محل مشتری قابل تنظیم است"
    );
  }

  const rawArea = (body.serviceArea ?? {}) as Record<string, unknown>;
  const cityIds = Array.isArray(rawArea.cityIds)
    ? [...new Set(rawArea.cityIds.map((id) => String(id).trim()).filter(Boolean))].slice(0, MAX_CITIES)
    : [];
  let radiusKm: number | null = null;
  if (rawArea.radiusKm !== undefined && rawArea.radiusKm !== null && rawArea.radiusKm !== "") {
    const n = Number(rawArea.radiusKm);
    if (!Number.isFinite(n) || n < 0 || n > MAX_RADIUS_KM) {
      throw new CapabilityError("RADIUS_INVALID", "شعاع خدمت باید بین ۰ تا ۵۰۰ کیلومتر باشد");
    }
    radiusKm = Math.round(n);
  }
  const serviceArea: ServiceAreaInput = {
    cityIds,
    radiusKm,
    allowsOutsideArea: Boolean(rawArea.allowsOutsideArea),
  };

  if (locationRequired(deliveryModes) && !hasServiceArea(serviceArea, specialistFallback)) {
    throw new CapabilityError(
      "SERVICE_AREA_REQUIRED",
      "برای خدمت حضوری، محدوده یا شهر محل ارائه را مشخص کنید"
    );
  }

  let durationMinutes: number | null = null;
  if (body.durationMinutes !== undefined && body.durationMinutes !== null && body.durationMinutes !== "") {
    const n = Number(body.durationMinutes);
    if (!Number.isFinite(n) || n < 0 || n > MAX_DURATION) {
      throw new CapabilityError("DURATION_INVALID", "مدت تقریبی خدمت نامعتبر است");
    }
    durationMinutes = n === 0 ? null : Math.round(n);
  }

  const customerPrerequisites = String(body.customerPrerequisites ?? "").trim();
  if (customerPrerequisites.length > MAX_PREREQUISITES) {
    throw new CapabilityError("PREREQUISITES_TOO_LONG", "پیش‌نیاز مشتری بیش از حد مجاز است");
  }

  return {
    deliveryModes,
    requiresVisit,
    requiresScheduling,
    acceptsUrgent,
    serviceArea,
    durationMinutes,
    customerPrerequisites,
    acceptsMilestoneWork,
    isActive,
  };
}

export function toCapabilityView(input: DeliveryCapabilityInput): DeliveryCapabilityView {
  const modes = uniqueModes(input.deliveryModes);
  return {
    ...input,
    deliveryModes: modes,
    isHybrid: isHybrid(modes),
    locationRequired: locationRequired(modes),
    platformPaymentMode: DEFAULT_PAYMENT_POLICY.paymentMode,
  };
}

export function publicCapabilitySummary(
  configs: Array<{
    deliveryModes: string[] | null;
    requiresVisit: boolean | null;
    acceptsUrgent: boolean | null;
    isActive: boolean | null;
  }>
): {
  modes: DeliveryMode[];
  isHybrid: boolean;
  requiresVisit: boolean;
  acceptsUrgent: boolean;
  configured: boolean;
} {
  const modes = uniqueModes(
    configs.filter((c) => c.isActive !== false).flatMap((c) => c.deliveryModes ?? [])
  );
  return {
    modes,
    isHybrid: isHybrid(modes),
    requiresVisit: configs.some((c) => c.isActive !== false && c.requiresVisit),
    acceptsUrgent: configs.some((c) => c.isActive !== false && c.acceptsUrgent),
    configured: modes.length > 0,
  };
}

export const DELIVERY_MODE_LABELS: Record<DeliveryMode, string> = {
  online: "آنلاین",
  in_person: "حضوری (محل متخصص)",
  on_site: "در محل مشتری",
};
