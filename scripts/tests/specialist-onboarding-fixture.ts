import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { withRlsUserTransaction } from "../../src/db/rls-identity";
import {
  categories,
  services,
  serviceBookingConfigs,
  specialistOnboardingIdentity,
  specialistPersonnelPhotos,
  specialistProfiles,
  specialistServices,
  storedFiles,
} from "../../src/db/schema";

// This fixture is only for runner-owned, socket-only PostgreSQL databases. It
// models the already-persisted facts needed by tests of unrelated marketplace,
// payment, chat, and browser behavior. Provider evidence is synthetic test data;
// photo submission and approval still pass through the signed user/staff RLS
// transaction scopes and the database write guard.
type FixtureDb = NodePgDatabase;
type RlsDb = Parameters<typeof withRlsUserTransaction>[0];

export async function seedCompletedSpecialistOnboardingFixture(
  db: FixtureDb & RlsDb,
  {
    specialistId,
    userId,
    reviewerId,
    serviceId: requestedServiceId,
  }: {
    specialistId: string;
    userId: string;
    reviewerId: string;
    serviceId?: string;
  },
): Promise<{ serviceId: string; fileId: string; photoId: string; providerCaseId: string }> {
  const [profile] = await db.select({ id: specialistProfiles.id })
    .from(specialistProfiles)
    .where(and(eq(specialistProfiles.id, specialistId), eq(specialistProfiles.userId, userId)))
    .limit(1);
  if (!profile) throw new Error("Completed-onboarding fixture requires its matching specialist profile");

  const [activeClaim] = await db.select({ serviceId: specialistServices.serviceId })
    .from(specialistServices)
    .where(and(eq(specialistServices.specialistId, specialistId), eq(specialistServices.isActive, true)))
    .limit(1);
  if (activeClaim && requestedServiceId && activeClaim.serviceId !== requestedServiceId) {
    throw new Error("Completed-onboarding fixture service does not match the active primary service");
  }

  let serviceId = activeClaim?.serviceId ?? requestedServiceId ?? "";
  if (!serviceId) {
    const suffix = randomUUID().replaceAll("-", "");
    const rootCategoryId = `onboarding-fixture-root-${suffix}`;
    const subcategoryId = `onboarding-fixture-subcategory-${suffix}`;
    serviceId = `onboarding-fixture-service-${suffix}`;
    await db.insert(categories).values([
      { id: rootCategoryId, name: "Onboarding fixture category", slug: `${rootCategoryId}-slug` },
      { id: subcategoryId, name: "Onboarding fixture subcategory", slug: `${subcategoryId}-slug`, parentId: rootCategoryId },
    ]);
    await db.insert(services).values({
      id: serviceId,
      categoryId: subcategoryId,
      name: "Onboarding fixture service",
      slug: `${serviceId}-slug`,
      isActive: true,
    });
  } else {
    const [service] = await db.select({ id: services.id })
      .from(services)
      .where(and(eq(services.id, serviceId), eq(services.isActive, true)))
      .limit(1);
    if (!service) throw new Error("Completed-onboarding fixture service must exist and be active");
  }

  if (!activeClaim) {
    await db.insert(specialistServices).values({ specialistId, serviceId, isActive: true })
      .onConflictDoUpdate({
        target: [specialistServices.specialistId, specialistServices.serviceId],
        set: { isActive: true },
      });
  }

  await db.insert(serviceBookingConfigs).values({
    specialistId,
    serviceId,
    isActive: true,
    deliveryModes: ["online"],
  }).onConflictDoUpdate({
    target: [serviceBookingConfigs.specialistId, serviceBookingConfigs.serviceId],
    set: { isActive: true, deliveryModes: ["online"], updatedAt: new Date() },
  });

  const now = new Date();
  const providerCaseId = randomUUID();
  await db.insert(specialistOnboardingIdentity).values({
    specialistId,
    status: "verified",
    shahkarStatus: "verified",
    personInfoStatus: "verified",
    providerSource: "apiir-live",
    providerCaseId,
    lastAttemptAt: now,
    verifiedAt: now,
    expiresAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
    updatedAt: now,
  }).onConflictDoUpdate({
    target: specialistOnboardingIdentity.specialistId,
    set: {
      status: "verified",
      shahkarStatus: "verified",
      personInfoStatus: "verified",
      providerSource: "apiir-live",
      providerCaseId,
      lastAttemptAt: now,
      verifiedAt: now,
      expiresAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
      updatedAt: now,
    },
  });

  const fileId = randomUUID();
  const photoId = randomUUID();
  await withRlsUserTransaction(db, { kind: "user", subject: userId }, async (tx) => {
    await tx.insert(storedFiles).values({
      id: fileId,
      ownerUserId: userId,
      bucket: "documents",
      objectKey: `personnel-photo/test-fixtures/${fileId}.jpg`,
      folder: "personnel-photo",
      contentType: "image/jpeg",
      byteSize: 1024,
      visibility: "private",
    });
    await tx.insert(specialistPersonnelPhotos).values({ id: photoId, specialistId, fileId, status: "pending" });
  });

  const [reviewed] = await withRlsUserTransaction(db, { kind: "user", subject: reviewerId }, (tx) =>
    tx.update(specialistPersonnelPhotos)
      .set({ status: "approved", reviewedBy: reviewerId, reviewedAt: new Date() })
      .where(eq(specialistPersonnelPhotos.id, photoId))
      .returning({ id: specialistPersonnelPhotos.id }),
  );
  if (!reviewed) throw new Error("Completed-onboarding fixture photo was not approved by its reviewer scope");

  return { serviceId, fileId, photoId, providerCaseId };
}
