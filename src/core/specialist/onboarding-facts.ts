import { and, desc, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { activeServiceCategoryChain } from "@/db/catalog";
import {
  serviceBookingConfigs,
  services,
  specialistOnboardingIdentity,
  specialistPersonnelPhotos,
  specialistProfiles,
  specialistServices,
} from "@/db/schema";
import type { OnboardingFacts } from "./onboardingState";

type Db = NodePgDatabase;

/**
 * Resolve the facts that can complete specialist activation (service +
 * delivery configuration, then live Shahkar + PersonInfo success). The
 * personnel photo is reported for UX only and never gates activation.
 * Callers must already be inside the verified account's RLS identity scope.
 * No client-supplied role, service id, progress JSON, or legacy document status
 * participates in this predicate.
 */
export async function readSpecialistOnboardingFacts(db: Db, specialistId: string): Promise<OnboardingFacts> {
  const [serviceRow, identityRow, photoRow] = await Promise.all([
    db.select({
      serviceId: specialistServices.serviceId,
      configActive: serviceBookingConfigs.isActive,
      deliveryModes: serviceBookingConfigs.deliveryModes,
    })
      .from(specialistServices)
      .innerJoin(services, eq(specialistServices.serviceId, services.id))
      .leftJoin(serviceBookingConfigs, and(
        eq(serviceBookingConfigs.specialistId, specialistServices.specialistId),
        eq(serviceBookingConfigs.serviceId, specialistServices.serviceId),
      ))
      .where(and(
        eq(specialistServices.specialistId, specialistId),
        eq(specialistServices.isActive, true),
        eq(services.isActive, true),
        activeServiceCategoryChain(services.categoryId),
      ))
      .limit(1)
      .then((rows) => rows[0]),
    db.select({
      status: specialistOnboardingIdentity.status,
      shahkarStatus: specialistOnboardingIdentity.shahkarStatus,
      personInfoStatus: specialistOnboardingIdentity.personInfoStatus,
      providerSource: specialistOnboardingIdentity.providerSource,
      providerCaseId: specialistOnboardingIdentity.providerCaseId,
      verifiedAt: specialistOnboardingIdentity.verifiedAt,
      expiresAt: specialistOnboardingIdentity.expiresAt,
    })
      .from(specialistOnboardingIdentity)
      .where(eq(specialistOnboardingIdentity.specialistId, specialistId))
      .limit(1)
      .then((rows) => rows[0]),
    db.select({ status: specialistPersonnelPhotos.status })
      .from(specialistPersonnelPhotos)
      .where(eq(specialistPersonnelPhotos.specialistId, specialistId))
      .orderBy(desc(specialistPersonnelPhotos.submittedAt), desc(specialistPersonnelPhotos.createdAt), desc(specialistPersonnelPhotos.id))
      .limit(1)
      .then((rows) => rows[0]),
  ]);

  // Keep the profile read explicit: a dangling specialist id must fail closed
  // instead of appearing service/identity complete from orphan rows.
  const [profile] = await db.select({ id: specialistProfiles.id })
    .from(specialistProfiles)
    .where(eq(specialistProfiles.id, specialistId))
    .limit(1);
  if (!profile) {
    return {
      hasClaimedService: false,
      hasServiceConfiguration: false,
      identityVerified: false,
      hasSubmittedPersonnelPhoto: false,
      personnelPhotoApproved: false,
      identityEverVerified: false,
    };
  }

  const identityVerified = identityRow?.status === "verified" &&
    identityRow.shahkarStatus === "verified" && identityRow.personInfoStatus === "verified" &&
    identityRow.providerSource === "apiir-live" && Boolean(identityRow.providerCaseId) &&
    identityRow.verifiedAt instanceof Date && identityRow.expiresAt instanceof Date &&
    identityRow.expiresAt.getTime() > Date.now();
  // "Ever verified" ignores expiry: once the inquiries have succeeded, the
  // inquiry-derived name/surname stay locked for the life of the account.
  const identityEverVerified = identityRow?.status === "verified" &&
    identityRow.shahkarStatus === "verified" && identityRow.personInfoStatus === "verified" &&
    identityRow.providerSource === "apiir-live" && Boolean(identityRow.providerCaseId) &&
    identityRow.verifiedAt instanceof Date;
  const hasServiceConfiguration = Boolean(serviceRow && serviceRow.configActive === true &&
    Array.isArray(serviceRow.deliveryModes) && serviceRow.deliveryModes.length > 0);
  return {
    // Service selection and its configuration are deliberately separate facts;
    // either can be repaired while the remaining onboarding steps stay locked.
    hasClaimedService: Boolean(serviceRow),
    hasServiceConfiguration,
    identityVerified,
    hasSubmittedPersonnelPhoto: Boolean(photoRow),
    personnelPhotoApproved: photoRow?.status === "approved",
    identityEverVerified,
  };
}
