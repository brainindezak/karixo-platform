// ─── VERIFICATION SYSTEM — SERVICE/CATEGORY AWARE ────────────────────────
// Verification types: identity, phone, email, professional, license, certificate, portfolio, business
// Statuses: NOT_STARTED, PENDING, UNDER_REVIEW, VERIFIED, REJECTED, EXPIRED, SUSPENDED
// Levels: BASIC, VERIFIED, PROFESSIONALLY_VERIFIED, TRUSTED

import { CATEGORIES } from "@/db/taxonomy";

export type VerificationType = "identity" | "phone" | "email" | "professional" | "license" | "certificate" | "portfolio" | "business";
export type VerificationStatus = "NOT_STARTED" | "PENDING" | "UNDER_REVIEW" | "VERIFIED" | "REJECTED" | "EXPIRED" | "SUSPENDED";
export type VerificationLevel = "BASIC" | "VERIFIED" | "PROFESSIONALLY_VERIFIED" | "TRUSTED";

export interface VerificationRequirement {
  serviceSlug?: string;
  categorySlug?: string;
  requiredTypes: VerificationType[];
  requiresLicense: boolean;
  descriptionFa: string;
}

// Medical / licensed services that require license
const LICENSE_REQUIRED_KEYWORDS = ["پزشک", "پرستار", "دامپزشک", "وکیل", "مهندس", "دارو", "بیمه"];

export function getVerificationRequirementsForService(serviceSlug: string, categorySlug?: string): VerificationRequirement {
  // Find service in taxonomy
  const allSpecs = CATEGORIES.flatMap(c => c.subcategories.flatMap(s => s.specialties.map(sp => ({ ...sp, categorySlug: c.slug, categoryName: c.name }))));
  const spec = allSpecs.find(s => s.slug === serviceSlug);

  const serviceName = spec?.name || serviceSlug;
  const catSlug = categorySlug || spec?.categorySlug || "";

  const requiresLicense = LICENSE_REQUIRED_KEYWORDS.some(kw => serviceName.includes(kw));

  // Base requirements
  if (requiresLicense) {
    return {
      serviceSlug,
      categorySlug: catSlug,
      requiredTypes: ["identity", "phone", "email", "professional", "license"],
      requiresLicense: true,
      descriptionFa: `خدمت ${serviceName} نیاز به مجوز قانونی دارد`,
    };
  }

  // Professional services
  if (["professional-services", "health-care", "legal", "financial"].some(k => catSlug.includes(k) || serviceSlug.includes(k))) {
    return {
      serviceSlug,
      categorySlug: catSlug,
      requiredTypes: ["identity", "phone", "email", "professional", "certificate"],
      requiresLicense: false,
      descriptionFa: `خدمت تخصصی ${serviceName} نیاز به تایید حرفه‌ای دارد`,
    };
  }

  // Technical
  if (["building-repair", "facilities", "auto", "industrial"].includes(catSlug)) {
    return {
      serviceSlug,
      categorySlug: catSlug,
      requiredTypes: ["identity", "phone", "email", "portfolio"],
      requiresLicense: false,
      descriptionFa: `خدمت فنی ${serviceName} نیاز به نمونه کار و تجربه دارد`,
    };
  }

  // General services
  return {
    serviceSlug,
    categorySlug: catSlug,
    requiredTypes: ["identity", "phone", "email"],
    requiresLicense: false,
    descriptionFa: `خدمت عمومی ${serviceName}`,
  };
}

export function calculateVerificationLevel(
  completedRequirements: VerificationType[],
  trustScore: number,
  completedJobs: number,
  hasLicense: boolean
): VerificationLevel {
  const hasIdentity = completedRequirements.includes("identity");
  const hasPhone = completedRequirements.includes("phone");
  const hasEmail = completedRequirements.includes("email");
  const hasProfessional = completedRequirements.includes("professional");
  const hasLicenseDoc = completedRequirements.includes("license");
  const hasCertificate = completedRequirements.includes("certificate");

  if (hasIdentity && hasPhone && hasEmail && hasProfessional && hasLicenseDoc && trustScore >= 90 && completedJobs >= 20) {
    return "TRUSTED";
  }
  if (hasIdentity && hasProfessional && (hasLicenseDoc || hasCertificate) && trustScore >= 75 && completedJobs >= 10) {
    return "PROFESSIONALLY_VERIFIED";
  }
  if (hasIdentity && hasPhone && hasEmail && trustScore >= 60) {
    return "VERIFIED";
  }
  return "BASIC";
}

export function canServiceBeVerified(serviceSlug: string, verificationLevel: VerificationLevel, hasLicense: boolean): { allowed: boolean; reason?: string } {
  const req = getVerificationRequirementsForService(serviceSlug);
  if (req.requiresLicense && !hasLicense) {
    return { allowed: false, reason: `خدمت ${req.serviceSlug} نیاز به مجوز قانونی دارد — لطفا مجوز را بارگذاری کنید` };
  }
  // For professionally verified, need at least VERIFIED level
  if (req.requiredTypes.includes("professional") && verificationLevel === "BASIC") {
    return { allowed: false, reason: "این خدمت نیاز به تایید حرفه‌ای دارد" };
  }
  return { allowed: true };
}

export interface VerificationEvent {
  specialistId: string;
  actorId?: string | null;
  actorRole?: string | null;
  fromStatus: VerificationStatus | null;
  toStatus: VerificationStatus;
  fromLevel?: VerificationLevel | null;
  toLevel?: VerificationLevel;
  reason?: string;
  metadata?: Record<string, any>;
}
