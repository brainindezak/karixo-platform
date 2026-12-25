import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { runWithRlsUserIdentity, withRlsUserTransaction } from "@/db/rls-identity";
import {
  serviceBookingConfigs,
  specialistServices,
  services,
  categories,
} from "@/db/schema";
import { requireCallerUser, getSpecialistProfileForUser } from "../../../_lib/slice";
import { requireCapability } from "../../../_lib/capability";
import { logActivity } from "../../../_lib/activity";
import {
  CapabilityError,
  parseDeliveryInput,
  toCapabilityView,
} from "@/core/specialist/deliveryCapabilities";
import { DEFAULT_PAYMENT_POLICY } from "@/core/finance/paymentPolicy";
import { resolveServiceBookingProfile } from "@/db/service-booking-db";
import { fetchCatalogTree, validatePrimaryServiceSubcategories } from "@/db/catalog";
import { flattenSpecialistServiceCatalog } from "@/core/specialist/serviceCatalog";
import { riskLabelFa } from "@/db/service-risk";
import { recomputeProfessionalTrustForOwner } from "@/core/trust/professionalTrust";
import { isIdentityApproved } from "@/core/trust/qualification";
import { parsePrimaryServiceSelectionPayload } from "@/core/specialist/primaryServiceSelection";
import { persistPrimaryServiceSelection } from "@/services/specialist/primary-service-selection";
import {
  bookingTypeForMode,
  workflowLabelFa,
  type ServiceBookingMode,
} from "@/db/service-workflow";
import { DEFAULT_DEPOSIT_PERCENTAGE } from "@/db/service-deposit";
import { safeServiceErrorCode } from "@/core/observability/error-code";

function serializeConfig(
  row: typeof serviceBookingConfigs.$inferSelect,
  service: { id: string; name: string; slug: string; categoryId: string; categoryName: string | null }
) {
  const view = toCapabilityView({
    deliveryModes: row.deliveryModes ?? [],
    requiresVisit: row.requiresVisit,
    requiresScheduling: row.requiresScheduling,
    acceptsUrgent: row.acceptsUrgent,
    serviceArea: {
      cityIds: row.serviceAreaCityIds ?? [],
      radiusKm: row.serviceRadiusKm,
      allowsOutsideArea: row.allowsOutsideArea,
    },
    durationMinutes: row.durationMinutes,
    customerPrerequisites: row.customerPrerequisites ?? "",
    acceptsMilestoneWork: row.acceptsMilestoneWork,
    isActive: row.isActive,
    // decimal() reads back as a string; the view carries a number so the UI and
    // the booking engine agree on one type. null = no override (catalog floor).
    priceOverride: row.priceOverride === null || row.priceOverride === undefined
      ? null
      : Number(row.priceOverride),
  });
  return {
    id: row.id,
    serviceId: row.serviceId,
    serviceName: service.name,
    serviceSlug: service.slug,
    categoryId: service.categoryId,
    categoryName: service.categoryName,
    bookingType: row.bookingType,
    serviceCategory: row.serviceCategory,
    serviceCategoryLabelFa: workflowLabelFa(row.serviceCategory as never),
    bookingMode: row.bookingMode,
    ...view,
  };
}

async function requireSpecialist(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return { ok: false as const, res: auth.res };
  if (auth.callerUser.user.role !== "specialist") {
    return {
      ok: false as const,
      res: NextResponse.json({ error: "FORBIDDEN", message: "مخصوص متخصصین" }, { status: 403 }),
    };
  }
  const profile = await runWithRlsUserIdentity(
    { kind: "user", subject: auth.callerUser.user.id },
    () => getSpecialistProfileForUser(auth.callerUser.user.id),
  );
  if (!profile) {
    return {
      ok: false as const,
      res: NextResponse.json({ error: "NOT_FOUND", message: "پروفایل یافت نشد" }, { status: 404 }),
    };
  }
  return {
    ok: true as const,
    profile,
    userId: auth.callerUser.user.id,
    // Exposed so the capability gate can resolve from the SESSION identity,
    // never from anything in the request body.
    callerUser: auth.callerUser,
  };
}

export async function GET(req: NextRequest) {
  const staff = await requireSpecialist(req);
  if (!staff.ok) return staff.res;
  return runWithRlsUserIdentity({ kind: "user", subject: staff.userId }, async () => {

  const rows = await db
    .select({
      config: serviceBookingConfigs,
      serviceId: services.id,
      serviceName: services.name,
      serviceSlug: services.slug,
      categoryId: services.categoryId,
      categoryName: categories.name,
    })
    .from(serviceBookingConfigs)
    .innerJoin(services, eq(serviceBookingConfigs.serviceId, services.id))
    .leftJoin(categories, eq(services.categoryId, categories.id))
    .where(eq(serviceBookingConfigs.specialistId, staff.profile.id));

  const offered = await db
    .select({
      id: specialistServices.id,
      serviceId: services.id,
      serviceName: services.name,
      serviceSlug: services.slug,
      categoryId: services.categoryId,
      categoryName: categories.name,
      subcategoryIds: specialistServices.subcategoryIds,
      createdAt: specialistServices.createdAt,
      isActive: specialistServices.isActive,
    })
    .from(specialistServices)
    .innerJoin(services, eq(specialistServices.serviceId, services.id))
    .leftJoin(categories, eq(services.categoryId, categories.id))
    .where(eq(specialistServices.specialistId, staff.profile.id))
    .orderBy(desc(specialistServices.createdAt));

  // DB-authoritative selectable tree. The shared tree resolver checks the full
  // active ancestry (root → subcategory → optional group), then the pure
  // projection retains those levels so dependent picker tags never collapse a
  // grouped service into a misleading category.
  const catalogTree = await fetchCatalogTree(db, { activeOnly: true, includeRisk: true });
  const catalog = flattenSpecialistServiceCatalog(catalogTree.categories).map((entry) => ({
    ...entry,
    riskLabelFa: entry.risk ? riskLabelFa(entry.risk) : null,
  }));
  const activeOffers = offered.filter((item) => item.isActive);
  const primaryService = activeOffers[0] ?? null;

  return NextResponse.json({
    success: true,
    data: {
      configs: primaryService ? rows
        .filter((row) => row.serviceId === primaryService.serviceId)
        .map((r) =>
          serializeConfig(r.config, {
            id: r.serviceId,
            name: r.serviceName,
            slug: r.serviceSlug,
            categoryId: r.categoryId,
            categoryName: r.categoryName,
          })
        ) : [],
      offered,
      primaryService,
      activeServiceCount: activeOffers.length,
      catalog,
      platformPayment: {
        paymentMode: DEFAULT_PAYMENT_POLICY.paymentMode,
        contactUnlockRule: DEFAULT_PAYMENT_POLICY.contactUnlockRule,
        note: "شیوه پرداخت و آزادسازی تماس توسط سیاست پلتفرم تعیین می‌شود و از این صفحه قابل تغییر نیست.",
      },
      specialistFallback: {
        cityId: staff.profile.cityId,
        maxTravelDistance: staff.profile.maxTravelDistance,
      },
    },
  });
  });
}

function safeDatabaseErrorFields(error: unknown): Record<string, string | string[]> {
  const fields: Record<string, string | string[]> = {};
  const chain: string[] = [];
  let current = error;
  for (let depth = 0; depth < 5 && typeof current === "object" && current !== null; depth++) {
    const value = current as Record<string, unknown>;
    const name = value.name ?? (value.constructor as { name?: unknown } | undefined)?.name;
    if (typeof name === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(name)) chain.push(name);
    const message = value.message;
    if (typeof message === "string") {
      const deniedTable = message.match(/^permission denied for table "?([A-Za-z0-9_]+)"?$/i);
      const deniedColumn = message.match(/^permission denied for column "?([A-Za-z0-9_]+)"? of relation "?([A-Za-z0-9_]+)"?$/i);
      const rlsTable = message.match(/^new row violates row-level security policy for table "?([A-Za-z0-9_]+)"?$/i);
      if (deniedTable) chain.push(`PERMISSION_DENIED_TABLE_${deniedTable[1]}`);
      else if (deniedColumn) chain.push(`PERMISSION_DENIED_COLUMN_${deniedColumn[1]}_ON_${deniedColumn[2]}`);
      else if (rlsTable) chain.push(`RLS_POLICY_DENIED_${rlsTable[1]}`);
      else if (/^[A-Z][A-Z0-9_]{0,80}$/.test(message)) chain.push(message);
    }
    for (const key of ["schema", "table", "column", "constraint", "routine"]) {
      const field = value[key];
      if (typeof field === "string" && /^[A-Za-z0-9_.-]{1,128}$/.test(field)) fields[key] ??= field;
    }
    current = value.cause;
  }
  if (chain.length) fields.errorChain = chain;
  return fields;
}

export async function POST(req: NextRequest) {
  let operation = "session.resolve";
  let table = "sessions/users/specialist_profiles";
  try {
    const staff = await requireSpecialist(req);
    if (!staff.ok) return staff.res;
    operation = "capability.resolve";
    table = "capability_context";
    return await runWithRlsUserIdentity({ kind: "user", subject: staff.userId }, async () => {

  // Capability gate (§I.3.1 / §I.3.4). `services` is a BASELINE capability,
  // and this endpoint is the persisted first step of onboarding as well as the
  // service-configuration writer. Opt in to onboarding here only: the central
  // gate still resolves the session role/profile and the baseline capability,
  // while every unrelated operation continues to fail closed until onboarding
  // is complete. The DB catalog resolver, owner-bound RLS transaction and
  // server-derived qualification remain authoritative; selecting a CRITICAL
  // service never approves it, and `getServiceEligibility` refuses operations
  // until the required review is complete.
  const capGate = await requireCapability(staff.callerUser, "services", { allowDuringOnboarding: true });
  if (!capGate.ok) return capGate.res;

  let body: Record<string, unknown>;
  try {
    const parsedBody: unknown = await req.json();
    if (typeof parsedBody !== "object" || parsedBody === null || Array.isArray(parsedBody)) {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "بدنه نامعتبر است" }, { status: 400 });
    }
    body = parsedBody as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "بدنه نامعتبر است" }, { status: 400 });
  }

  // The configuration writer also carries the one primary service selection,
  // but never accepts a multi-service list. Optional subcategories are validated
  // separately against the selected service's active root category.
  const selection = parsePrimaryServiceSelectionPayload(body);
  if (!selection.ok) {
    return NextResponse.json({ error: selection.error, message: selection.messageFa }, { status: 400 });
  }
  const requestedServiceId = selection.value.serviceId;
  operation = "catalog.resolve_service_and_risk";
  table = "services/categories/service_risk_overrides";
  const resolvedService = await resolveServiceBookingProfile(db, requestedServiceId);
  if (!resolvedService || !resolvedService.selectable) {
    return NextResponse.json({ error: "NOT_FOUND", message: "خدمت اصلی در کاتالوگ فعال یافت نشد" }, { status: 404 });
  }
  const serviceId = resolvedService.serviceId;
  const subcategoryCheck = await validatePrimaryServiceSubcategories(
    db,
    serviceId,
    selection.value.subcategoryIds,
  );
  if (!subcategoryCheck.ok) {
    return NextResponse.json({
      error: "INVALID_SUBCATEGORY_SELECTION",
      message: "زیرشاخه‌ها باید از زیرشاخه‌های فعال و مرتبط با خدمت اصلی انتخاب شوند",
      rejected: subcategoryCheck.rejectedIds,
    }, { status: 400 });
  }

  let parsed;
  try {
    parsed = parseDeliveryInput(body, {
      cityId: staff.profile.cityId,
      maxTravelDistance: staff.profile.maxTravelDistance,
    });
  } catch (err) {
    if (err instanceof CapabilityError) {
      return NextResponse.json({ error: err.code, message: err.message }, { status: 400 });
    }
    throw err;
  }

  // ── Workflow derivation (server-authoritative) ────────────────────────────
  // `service_category` and `booking_mode` were never written by ANY code path,
  // so all 901 services sat on their column defaults (appointment /
  // direct_booking) and `POST /api/bookings` fell back to reading both FROM THE
  // REQUEST BODY — a caller could try to downgrade a MEDIUM-risk service from
  // approval_required to direct_booking. Both now derive from the canonical
  // taxonomy + risk classifier; the specialist may narrow the mode within the
  // risk-derived allow-list, and a customer can never dictate either.
  const workflow = resolvedService.profile;

  // Legacy clients send `bookingType`; map it onto the same allow-list so the
  // two spellings cannot be used to smuggle in a mode the risk tier forbids.
  const legacyModeFromBookingType: ServiceBookingMode | null =
    body.bookingType === "direct"
      ? "direct_booking"
      : body.bookingType === "approval_required"
        ? "approval_required"
        : body.bookingType === "no_booking"
          ? "disabled"
          : null;
  const requestedMode =
    typeof body.bookingMode === "string" ? (body.bookingMode as ServiceBookingMode) : null;
  const candidateMode = requestedMode ?? legacyModeFromBookingType;

  let bookingMode: ServiceBookingMode = workflow.defaultBookingMode;
  let rejectedBookingMode: string | null = null;
  if (candidateMode !== null) {
    if ((workflow.allowedBookingModes as string[]).includes(candidateMode)) bookingMode = candidateMode;
    else rejectedBookingMode = String(candidateMode);
  }
  const bookingType = bookingTypeForMode(bookingMode);

  const values = {
    bookingType,
    // Derived, never client-supplied.
    serviceCategory: workflow.defaultServiceCategory,
    bookingMode,
    durationMinutes: parsed.durationMinutes,
    isActive: parsed.isActive,
    deliveryModes: parsed.deliveryModes,
    requiresVisit: parsed.requiresVisit,
    requiresScheduling: parsed.requiresScheduling,
    acceptsUrgent: parsed.acceptsUrgent,
    serviceAreaCityIds: parsed.serviceArea.cityIds,
    serviceRadiusKm: parsed.serviceArea.radiusKm,
    allowsOutsideArea: parsed.serviceArea.allowsOutsideArea,
    customerPrerequisites: parsed.customerPrerequisites || null,
    acceptsMilestoneWork: parsed.acceptsMilestoneWork,
    // The one price column the booking engine actually reads
    // (`api/bookings`: basePrice = serviceConfig?.priceOverride ?? service.minPrice).
    // Written here for the first time; validated by parseDeliveryInput, and the
    // row is unique per (specialist, service) so it can only ever price this
    // specialist's own offer.
    //
    // Drizzle models decimal() as a STRING on the way in (and out), so the
    // validated number is stringified at the persistence boundary. The view
    // hands the UI a number; the column keeps exact decimal text. Same pattern as
    // `depositAmount` above.
    priceOverride: parsed.priceOverride === null ? null : String(parsed.priceOverride),
    updatedAt: new Date(),
  };

  const persisted = await withRlsUserTransaction(
    db,
    { kind: "user", subject: staff.userId },
    async (tx) => {
      // Replace the one active primary service, its optional subcategory tags,
      // and stale active configs in the same owner-bound transaction. The
      // selected config below is the only one left active for this specialist.
      await persistPrimaryServiceSelection(tx, {
        specialistId: staff.profile.id,
        userId: staff.userId,
        serviceId,
        serviceName: resolvedService.name,
        subcategoryIds: subcategoryCheck.subcategoryIds,
        identityApproved: isIdentityApproved(staff.profile.verificationStatus),
        onStage: (stage) => {
          operation = stage.operation;
          table = stage.table;
        },
      });

      operation = "configuration.upsert";
      table = "service_booking_configs";
      await tx.execute(sql`INSERT INTO public.service_booking_configs
        (specialist_id,service_id,booking_type,service_category,booking_mode,is_deposit_required,deposit_percentage,
         duration_minutes,price_override,is_active,delivery_modes,requires_visit,requires_scheduling,accepts_urgent,
         service_area_city_ids,service_radius_km,allows_outside_area,customer_prerequisites,accepts_milestone_work,updated_at)
        VALUES (${staff.profile.id},${serviceId},${values.bookingType},${values.serviceCategory},${values.bookingMode},
         ${workflow.supportsDeposit},${workflow.supportsDeposit ? DEFAULT_DEPOSIT_PERCENTAGE : 0},${values.durationMinutes},
         ${values.priceOverride},${values.isActive},${JSON.stringify(values.deliveryModes)}::jsonb,${values.requiresVisit},
         ${values.requiresScheduling},${values.acceptsUrgent},${JSON.stringify(values.serviceAreaCityIds)}::jsonb,
         ${values.serviceRadiusKm},${values.allowsOutsideArea},${values.customerPrerequisites},
         ${values.acceptsMilestoneWork},${values.updatedAt})
        ON CONFLICT (specialist_id,service_id) DO UPDATE SET
          booking_type=EXCLUDED.booking_type,
          service_category=EXCLUDED.service_category,
          booking_mode=EXCLUDED.booking_mode,
          duration_minutes=EXCLUDED.duration_minutes,
          price_override=EXCLUDED.price_override,
          is_active=EXCLUDED.is_active,
          delivery_modes=EXCLUDED.delivery_modes,
          requires_visit=EXCLUDED.requires_visit,
          requires_scheduling=EXCLUDED.requires_scheduling,
          accepts_urgent=EXCLUDED.accepts_urgent,
          service_area_city_ids=EXCLUDED.service_area_city_ids,
          service_radius_km=EXCLUDED.service_radius_km,
          allows_outside_area=EXCLUDED.allows_outside_area,
          customer_prerequisites=EXCLUDED.customer_prerequisites,
          accepts_milestone_work=EXCLUDED.accepts_milestone_work,
          updated_at=EXCLUDED.updated_at`);

      // Read the persisted row inside the same transaction so the returned id
      // and view always describe the committed owner-bound configuration.
      const [saved] = await tx
        .select()
        .from(serviceBookingConfigs)
        .where(and(
          eq(serviceBookingConfigs.specialistId, staff.profile.id),
          eq(serviceBookingConfigs.serviceId, serviceId),
        ))
        .limit(1);
      if (!saved) throw new Error("Service configuration upsert returned no row");

      operation = "configuration.response_category_lookup";
      table = "categories";
      const [category] = await tx
        .select({ name: categories.name })
        .from(categories)
        .where(eq(categories.id, resolvedService.categoryId))
        .limit(1);
      return { saved, categoryName: category?.name ?? null };
    },
  );
  const { saved, categoryName } = persisted;

  operation = "activity.append";
  table = "user_activity_logs";
  await logActivity({
    userId: staff.userId,
    action: "service_capability_saved",
    entityType: "service_booking_config",
    entityId: saved.id,
    metadata: { serviceId, subcategoryIds: subcategoryCheck.subcategoryIds, deliveryModes: parsed.deliveryModes },
  });

  return NextResponse.json({
    success: true,
    message: "تنظیم نحوه ارائهٔ خدمت اصلی ذخیره شد",
    workflow: {
      serviceCategory: workflow.defaultServiceCategory,
      serviceCategoryLabelFa: workflowLabelFa(workflow.defaultServiceCategory),
      bookingMode,
      allowedBookingModes: workflow.allowedBookingModes,
      reasonFa: workflow.reasonFa,
      supportsMilestones: workflow.supportsMilestones,
      supportsDeposit: workflow.supportsDeposit,
      // Non-fatal: an override the risk tier forbids is ignored, not accepted,
      // and the caller is told which modes ARE available.
      rejectedBookingMode,
    },
    data: {
      ...serializeConfig(saved, {
        id: resolvedService.serviceId,
        name: resolvedService.name,
        slug: resolvedService.slug,
        categoryId: resolvedService.categoryId,
        categoryName,
      }),
      subcategoryIds: subcategoryCheck.subcategoryIds,
    },
  });
    });
  } catch (error) {
    console.error("[service-config] save failed", {
      operation,
      table,
      sqlstate: safeServiceErrorCode(error),
      ...safeDatabaseErrorFields(error),
    });
    return NextResponse.json(
      { error: "SERVICE_CONFIG_SAVE_FAILED", message: "ذخیره تنظیم خدمت انجام نشد؛ خطای امن سرور ثبت شد" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const staff = await requireSpecialist(req);
  if (!staff.ok) return staff.res;
  return runWithRlsUserIdentity({ kind: "user", subject: staff.userId }, async () => {
    const capGate = await requireCapability(staff.callerUser, "services", { allowDuringOnboarding: true });
    if (!capGate.ok) return capGate.res;
    return NextResponse.json(
      {
        error: "PRIMARY_SERVICE_REQUIRED",
        message: "خدمت اصلی حذف نمی‌شود؛ برای تغییر، خدمت اصلی دیگری از کاتالوگ فعال انتخاب کنید",
      },
      { status: 409 },
    );
  });
}

export async function PUT(req: NextRequest) {
  return POST(req);
}
