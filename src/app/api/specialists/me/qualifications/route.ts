import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import {
  specialistServiceQualifications,
  specialistServices,
  services,
  categories,
  verificationDocuments,
  serviceBookingConfigs,
} from "@/db/schema";
import { requireCallerUser, getSpecialistProfileForUser } from "../../../_lib/slice";
import {
  getServiceEligibility,
  isIdentityApproved,
  deriveIdentityState,
  qualificationStatusLabelFa,
  qualificationPathLabelFa,
  type QualificationRowLike,
} from "@/core/trust/qualification";
import { latestEffectiveByType } from "@/core/trust/documentValidity";
import { resolveRiskProfiles } from "@/db/catalog";
import { riskLabelFa } from "@/db/service-risk";
import { hasValidServiceRegistration } from "@/core/specialist/serviceRegistration";
import { isDeliveryMode, type DeliveryMode } from "@/core/specialist/deliveryCapabilities";

// ─── SPECIALIST SERVICE-QUALIFICATION CENTER (self view) ────────────────────
// GET /api/specialists/me/qualifications
//
// The specialist-facing counterpart of the admin per-specialist qualification
// endpoint. Answers the six questions the specialist must always be able to
// see about their own account:
//   • what services have I claimed
//   • which of them need qualification (and at what risk level)
//   • what evidence / documents are required
//   • what is the review status of each
//   • what has already been approved
//   • what is the next action
//
// Every field is server-derived from the shared qualification engine — the
// client can never self-qualify. Document URLs / PII are never returned here;
// only counts, statuses and next-step hints.

/** Persian next-action hint from the eligibility code + risk. */
function nextActionFa(
  code: string,
  requiresLicense: boolean,
  status: string | "missing"
): string {
  switch (code) {
    case "OK":
      return "این خدمت تایید شده و آماده ارائه است";
    case "SERVICE_CONFIGURATION_REQUIRED":
      return "ابتدا نحوه ارائه این خدمت را در صفحه خدمات ثبت و ذخیره کنید";
    case "VERIFICATION_REQUIRED":
      return "ابتدا احراز هویت خود را تکمیل کنید (شاهکار و استعلام اطلاعات هویتی)";
    case "LICENSE_REQUIRED":
      return "برای این خدمت باید پروانه/مجوز قانونی معتبر بارگذاری و تایید شود";
    case "QUALIFICATION_SUSPENDED":
      return "تاییدیه این خدمت معلق شده است — با پشتیبانی کاریکسو تماس بگیرید";
    case "QUALIFICATION_REQUIRED":
    default:
      if (status === "review_required") return "مدارک/شواهد بیشتری لازم است تا بررسی نهایی انجام شود";
      if (requiresLicense) return "بارگذاری مجوز قانونی معتبر برای این خدمت لازم است";
      return "در انتظار بررسی مدارک و سابقه توسط تیم کاریکسو";
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  // Qualification view reads private verification-document state and owner
  // configuration; establish RLS only after the session has been validated.
  return runWithRlsUserIdentity(
    { kind: "user", subject: auth.callerUser.user.id },
    async () => {
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" },
      { status: 403 }
    );
  }

  const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
  if (!profile) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "پروفایل متخصص برای این حساب یافت نشد" },
      { status: 404 }
    );
  }

  const identityApproved = isIdentityApproved(profile.verificationStatus);
  const identityState = deriveIdentityState(profile.verificationStatus);

  // Claimed services (canonical service rows) joined with their category.
  const claimed = await db
    .select({
      serviceId: services.id,
      serviceSlug: services.slug,
      serviceName: services.name,
      categoryId: services.categoryId,
      categoryName: categories.name,
      claimActive: specialistServices.isActive,
    })
    .from(specialistServices)
    .innerJoin(services, eq(specialistServices.serviceId, services.id))
    .leftJoin(categories, eq(services.categoryId, categories.id))
    .where(eq(specialistServices.specialistId, profile.id));

  // Qualification rows, indexed by serviceId.
  const qualRows = await db
    .select()
    .from(specialistServiceQualifications)
    .where(eq(specialistServiceQualifications.specialistId, profile.id));
  const qualByService = new Map(qualRows.map((q) => [q.serviceId, q]));

  const configRows = await db
    .select({
      serviceId: serviceBookingConfigs.serviceId,
      deliveryModes: serviceBookingConfigs.deliveryModes,
      requiresVisit: serviceBookingConfigs.requiresVisit,
      serviceAreaCityIds: serviceBookingConfigs.serviceAreaCityIds,
      serviceRadiusKm: serviceBookingConfigs.serviceRadiusKm,
    })
    .from(serviceBookingConfigs)
    .where(eq(serviceBookingConfigs.specialistId, profile.id));
  const configByService = new Map(configRows.map((config) => [config.serviceId, config]));

  // Identity documents — latest EFFECTIVE status per type; an approved but
  // expired document does not count (it is shown to the specialist as such).
  const docRows = await db
    .select({
      documentType: verificationDocuments.documentType,
      status: verificationDocuments.status,
      submittedAt: verificationDocuments.submittedAt,
      createdAt: verificationDocuments.createdAt,
      expiresAt: verificationDocuments.expiresAt,
    })
    .from(verificationDocuments)
    .where(eq(verificationDocuments.specialistId, profile.id))
    .orderBy(desc(verificationDocuments.submittedAt), desc(verificationDocuments.createdAt));
  const effectiveDocStatus = latestEffectiveByType(docRows);
  const docStatus = (type: string) => effectiveDocStatus[type] === "approved";
  const expiredDocTypes = Object.entries(effectiveDocStatus)
    .filter(([, v]) => v === "expired")
    .map(([k]) => k);

  // DB-aware risk resolution (admin override → seeded classifier), shared with
  // every other gate. A service with no rule fails closed (below).
  const riskMap = await resolveRiskProfiles(
    db,
    claimed.map((c) => ({ id: c.serviceId, slug: c.serviceSlug, name: c.serviceName }))
  );

  const now = new Date();
  const items = claimed.map((c) => {
    const risk = riskMap.get(c.serviceId)?.profile ?? null;
    const qualification = (qualByService.get(c.serviceId) ?? null) as QualificationRowLike | null;
    const config = configByService.get(c.serviceId);
    const deliveryConfigured = hasValidServiceRegistration(config, {
      cityId: profile.cityId,
      maxTravelDistance: profile.maxTravelDistance,
    });
    const deliveryModes = Array.isArray(config?.deliveryModes)
      ? config.deliveryModes.filter((mode): mode is DeliveryMode => typeof mode === "string" && isDeliveryMode(mode))
      : [];
    const serviceRegistration = { configured: deliveryConfigured, deliveryModes };

    if (!risk) {
      return {
        serviceId: c.serviceId,
        serviceSlug: c.serviceSlug,
        serviceName: c.serviceName,
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        claimActive: c.claimActive,
        serviceRegistration,
        risk: null,
        riskLabelFa: null,
        requiresLicense: false,
        evidenceHints: [] as string[],
        status: qualification?.status ?? "missing",
        statusLabelFa: qualification
          ? qualificationStatusLabelFa(qualification.status)
          : "بدون طبقه‌بندی",
        path: qualification?.path ?? null,
        pathLabelFa: qualification?.path ? qualificationPathLabelFa(qualification.path) : null,
        qualified: false,
        eligibilityCode: deliveryConfigured ? "QUALIFICATION_REQUIRED" : "SERVICE_CONFIGURATION_REQUIRED",
        nextActionFa: deliveryConfigured
          ? "این خدمت در طبقه‌بندی ریسک تعریف نشده است — با پشتیبانی تماس بگیرید"
          : nextActionFa("SERVICE_CONFIGURATION_REQUIRED", false, qualification?.status ?? "missing"),
        expiresAt: qualification?.expiresAt
          ? new Date(qualification.expiresAt as string | Date).toISOString()
          : null,
      };
    }

    const qualificationEligibility = getServiceEligibility({
      identityApproved,
      risk,
      qualification,
      now,
    });
    const eligibility = deliveryConfigured
      ? qualificationEligibility
      : { allowed: false, code: "SERVICE_CONFIGURATION_REQUIRED" };

    return {
      serviceId: c.serviceId,
      serviceSlug: c.serviceSlug,
      serviceName: c.serviceName,
      categoryId: c.categoryId,
      categoryName: c.categoryName,
      claimActive: c.claimActive,
      serviceRegistration,
      risk: risk.risk,
      riskLabelFa: riskLabelFa(risk.risk),
      requiresLicense: risk.requiresLicense,
      allowExperiential: risk.allowExperiential,
      evidenceHints: risk.evidenceHints,
      status: qualification ? qualification.status : "missing",
      statusLabelFa: qualification
        ? qualificationStatusLabelFa(qualification.status)
        : "بدون تاییدیه",
      path: qualification?.path ?? null,
      pathLabelFa: qualification?.path ? qualificationPathLabelFa(qualification.path) : null,
      qualified: eligibility.allowed,
      eligibilityCode: eligibility.code,
      nextActionFa: nextActionFa(
        eligibility.code,
        risk.requiresLicense,
        qualification ? qualification.status : "missing"
      ),
      expiresAt: qualification?.expiresAt
        ? new Date(qualification.expiresAt as string | Date).toISOString()
        : null,
    };
  });

  // Executive summary counters for the dashboard widget.
  const summary = {
    expiredDocuments: expiredDocTypes,
    totalServices: items.length,
    approved: items.filter((i) => i.qualified).length,
    pending: items.filter((i) => i.status === "pending" && !i.qualified).length,
    reviewRequired: items.filter((i) => i.status === "review_required").length,
    rejected: items.filter((i) => i.status === "rejected").length,
    suspended: items.filter((i) => i.status === "suspended").length,
    needsLicense: items.filter((i) => i.eligibilityCode === "LICENSE_REQUIRED").length,
    unconfiguredServices: items.filter((i) => !i.serviceRegistration.configured).length,
    actionRequired: items.filter((i) => !i.qualified).length,
  };

  return NextResponse.json({
    success: true,
    data: {
      identity: {
        status: profile.verificationStatus,
        state: identityState,
        approved: identityApproved,
        nationalCardApproved: docStatus("national_card"),
        selfieApproved: docStatus("selfie"),
        licenseApproved: docStatus("license"),
        certificateApproved: docStatus("certificate"),
      },
      summary,
      services: items,
    },
  });
    },
  );
}
