import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { enterRlsUserIdentity } from "@/db/rls-identity";
import {
  services,
  categories,
  specialistServices,
  specialistServiceQualifications,
} from "@/db/schema";
import { requireCallerUser } from "../../../_lib/slice";
import { getSpecialistContext } from "../../../_lib/specialist";
import { logActivity } from "../../../_lib/activity";
import { checkSelectableServices, resolveRiskProfiles, validatePrimaryServiceSubcategories } from "@/db/catalog";
import { isIdentityApproved } from "@/core/trust/qualification";
import { riskLabelFa } from "@/db/service-risk";
import { parsePrimaryServiceSelectionPayload } from "@/core/specialist/primaryServiceSelection";
import { persistPrimaryServiceSelection } from "@/services/specialist/primary-service-selection";

// ─── SPECIALIST PRIMARY SERVICE SELECTION ──────────────────────────────────
// GET /api/specialists/me/specialties
//   → one primary service and its optional, catalog-validated subcategory tags.
// PUT /api/specialists/me/specialties { serviceId, subcategoryIds? }
//   → replaces the single active primary service; previous claims/configs are
//     retired, not deleted. Optional subcategories remain tags on that one row.
//   → Legacy `serviceIds` is tolerated only as a one-item alias; a multi-item
//     list is always rejected, never interpreted as several service claims.

const claimCategory = alias(categories, "claim_service_category");
const claimParent = alias(categories, "claim_parent_category");
const claimRoot = alias(categories, "claim_root_category");

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json({ error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" }, { status: 403 });
  }
  enterRlsUserIdentity({ kind: "user", subject: auth.callerUser.user.id });
  const ctx = await getSpecialistContext(auth.callerUser);
  if (!ctx) {
    return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل متخصص برای این حساب یافت نشد" }, { status: 404 });
  }

  const rows = await db
    .select({
      serviceId: services.id,
      serviceSlug: services.slug,
      serviceName: services.name,
      categoryNodeId: claimCategory.id,
      categoryNodeName: claimCategory.name,
      parentId: claimCategory.parentId,
      parentName: claimParent.name,
      rootId: claimParent.parentId,
      rootName: claimRoot.name,
      subcategoryIds: specialistServices.subcategoryIds,
      isActiveClaim: specialistServices.isActive,
      serviceActive: services.isActive,
      claimCreatedAt: specialistServices.createdAt,
    })
    .from(specialistServices)
    .innerJoin(services, eq(specialistServices.serviceId, services.id))
    .innerJoin(claimCategory, eq(services.categoryId, claimCategory.id))
    .leftJoin(claimParent, eq(claimCategory.parentId, claimParent.id))
    .leftJoin(claimRoot, eq(claimParent.parentId, claimRoot.id))
    .where(eq(specialistServices.specialistId, ctx.profile.id))
    .orderBy(desc(specialistServices.createdAt));

  const quals = await db
    .select({
      serviceId: specialistServiceQualifications.serviceId,
      status: specialistServiceQualifications.status,
      expiresAt: specialistServiceQualifications.expiresAt,
    })
    .from(specialistServiceQualifications)
    .where(eq(specialistServiceQualifications.specialistId, ctx.profile.id));
  const qualByService = new Map(quals.map((q) => [q.serviceId, q]));

  const riskMap = await resolveRiskProfiles(
    db,
    rows.map((r) => ({ id: r.serviceId, slug: r.serviceSlug, name: r.serviceName }))
  );
  const toSelection = (r: (typeof rows)[number]) => {
    const risk = riskMap.get(r.serviceId)?.profile ?? null;
    const qual = qualByService.get(r.serviceId) ?? null;
    return {
      serviceId: r.serviceId,
      serviceSlug: r.serviceSlug,
      serviceName: r.serviceName,
      categoryId: r.rootId ?? r.parentId,
      categoryName: r.rootId ? r.rootName : r.parentName,
      subcategoryId: r.rootId ? r.parentId : r.categoryNodeId,
      subcategoryName: r.rootId ? r.parentName : r.categoryNodeName,
      groupId: r.rootId ? r.categoryNodeId : null,
      groupName: r.rootId ? r.categoryNodeName : null,
      subcategoryIds: r.subcategoryIds ?? [],
      claimActive: r.isActiveClaim,
      serviceActive: r.serviceActive,
      risk: risk?.risk ?? null,
      riskLabelFa: risk ? riskLabelFa(risk.risk) : null,
      requiresLicense: risk?.requiresLicense ?? false,
      qualificationStatus: qual?.status ?? "missing",
      qualificationExpiresAt: qual?.expiresAt ? new Date(qual.expiresAt).toISOString() : null,
    };
  };

  // A legacy account may still have multiple active rows from before this
  // single-primary flow. Expose only the newest as primary; the next successful
  // save transaction retires all the extras atomically.
  const activeRows = rows.filter((r) => r.isActiveClaim);
  const primaryService = activeRows[0] ? toSelection(activeRows[0]) : null;

  return NextResponse.json({
    success: true,
    data: {
      primaryService,
      // Compatibility projection for existing clients: zero or one active row.
      selected: primaryService ? [primaryService] : [],
      activeServiceCount: activeRows.length,
    },
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json({ error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" }, { status: 403 });
  }
  enterRlsUserIdentity({ kind: "user", subject: auth.callerUser.user.id });
  const ctx = await getSpecialistContext(auth.callerUser);
  if (!ctx) {
    return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل متخصص برای این حساب یافت نشد" }, { status: 404 });
  }

  const body: unknown = await req.json().catch(() => null);
  const parsed = parsePrimaryServiceSelectionPayload(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error, message: parsed.messageFa }, { status: 400 });
  }
  const { serviceId, subcategoryIds } = parsed.value;

  const { selectable, rejected } = await checkSelectableServices(db, [serviceId]);
  if (rejected.length > 0 || selectable.length !== 1) {
    return NextResponse.json(
      {
        error: "INVALID_SPECIALTY",
        message: "خدمت اصلی باید از کاتالوگ فعال انتخاب شود",
        rejected,
      },
      { status: 400 },
    );
  }
  const [service] = selectable;

  const subcategoryCheck = await validatePrimaryServiceSubcategories(db, service.id, subcategoryIds);
  if (!subcategoryCheck.ok) {
    return NextResponse.json(
      {
        error: "INVALID_SUBCATEGORY_SELECTION",
        message: "زیرشاخه‌ها باید از زیرشاخه‌های فعال و مرتبط با خدمت اصلی انتخاب شوند",
        rejected: subcategoryCheck.rejectedIds,
      },
      { status: 400 },
    );
  }

  let deactivatedServiceIds: string[];
  try {
    ({ deactivatedServiceIds } = await db.transaction((tx) => persistPrimaryServiceSelection(tx, {
      specialistId: ctx.profile.id,
      userId: auth.callerUser.user.id,
      serviceId: service.id,
      serviceName: service.name,
      subcategoryIds: subcategoryCheck.subcategoryIds,
      identityApproved: isIdentityApproved(ctx.profile.verificationStatus),
    })));
  } catch (error) {
    if (error instanceof Error && error.message === "PRIMARY_SERVICE_PROFILE_NOT_FOUND") {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    throw error;
  }

  await logActivity({
    userId: auth.callerUser.user.id,
    action: "specialist_primary_service_updated",
    entityType: "specialist_profile",
    entityId: ctx.profile.id,
    metadata: {
      primaryServiceId: service.id,
      subcategoryIds: subcategoryCheck.subcategoryIds,
      deactivatedServiceIds,
    },
  });

  return NextResponse.json({
    success: true,
    message: "خدمت اصلی و زیرشاخه‌های انتخابی ذخیره شد",
    data: {
      primaryServiceId: service.id,
      selectedCount: 1,
      subcategoryIds: subcategoryCheck.subcategoryIds,
    },
  });
}
