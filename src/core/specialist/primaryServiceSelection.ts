export const MAX_PRIMARY_SERVICE_SUBCATEGORIES = 40;

export interface ParsedPrimaryServiceSelection {
  serviceId: string;
  subcategoryIds: string[];
}

export type PrimaryServiceSelectionParseResult =
  | { ok: true; value: ParsedPrimaryServiceSelection }
  | {
      ok: false;
      error: "VALIDATION_ERROR" | "PRIMARY_SERVICE_REQUIRED" | "MULTIPLE_PRIMARY_SERVICES_NOT_ALLOWED";
      messageFa: string;
    };

/**
 * Parses the single-primary-service request contract shared by onboarding and
 * service configuration. The legacy `serviceIds` spelling is accepted only
 * as a one-item compatibility payload; an empty or multi-item list is never
 * treated as a clear-all or multi-service selection.
 */
export function parsePrimaryServiceSelectionPayload(input: unknown): PrimaryServiceSelectionParseResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "VALIDATION_ERROR", messageFa: "بدنهٔ انتخاب خدمت نامعتبر است" };
  }

  const body = input as Record<string, unknown>;
  let rawServiceId = body.serviceId;
  if (Object.hasOwn(body, "serviceIds")) {
    if (!Array.isArray(body.serviceIds) || body.serviceIds.length > 1) {
      return {
        ok: false,
        error: "MULTIPLE_PRIMARY_SERVICES_NOT_ALLOWED",
        messageFa: "هر متخصص فقط می‌تواند یک خدمت اصلی انتخاب کند",
      };
    }
    if (body.serviceIds.length === 0) {
      return {
        ok: false,
        error: "PRIMARY_SERVICE_REQUIRED",
        messageFa: "انتخاب یک خدمت اصلی الزامی است",
      };
    }
    if (rawServiceId !== undefined && rawServiceId !== body.serviceIds[0]) {
      return { ok: false, error: "VALIDATION_ERROR", messageFa: "شناسهٔ خدمت اصلی مبهم است" };
    }
    rawServiceId = body.serviceIds[0];
  }

  if (typeof rawServiceId !== "string" || rawServiceId.trim().length === 0 || rawServiceId.trim().length > 300) {
    return {
      ok: false,
      error: "PRIMARY_SERVICE_REQUIRED",
      messageFa: "انتخاب یک خدمت اصلی الزامی است",
    };
  }

  const rawSubcategoryIds = body.subcategoryIds === undefined ? [] : body.subcategoryIds;
  if (
    !Array.isArray(rawSubcategoryIds) ||
    rawSubcategoryIds.length > MAX_PRIMARY_SERVICE_SUBCATEGORIES ||
    rawSubcategoryIds.some((value) =>
      typeof value !== "string" || value.trim().length === 0 || value.trim().length > 300
    )
  ) {
    return {
      ok: false,
      error: "VALIDATION_ERROR",
      messageFa: `زیرشاخه‌ها باید فهرستی معتبر با حداکثر ${MAX_PRIMARY_SERVICE_SUBCATEGORIES} مورد باشند`,
    };
  }

  return {
    ok: true,
    value: {
      serviceId: rawServiceId.trim(),
      subcategoryIds: [...new Set(rawSubcategoryIds.map((value) => (value as string).trim()))],
    },
  };
}
