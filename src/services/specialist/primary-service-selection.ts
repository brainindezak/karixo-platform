import { and, eq, inArray, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { specialistProfiles, specialistServices, serviceBookingConfigs } from "@/db/schema";
import { ensureQualificationRows } from "@/core/trust/qualification-db";

type Db = NodePgDatabase;

export type PrimaryServicePersistenceStage =
  | { operation: "profile.lock"; table: "specialist_profiles" }
  | { operation: "claims.read"; table: "specialist_services" }
  | { operation: "claims.deactivate"; table: "specialist_services" }
  | { operation: "configuration.deactivate_stale"; table: "service_booking_configs" }
  | { operation: "claim.upsert"; table: "specialist_services" }
  | { operation: "profile.skills.sync"; table: "specialist_profiles" }
  | { operation: "qualification.ensure"; table: "specialist_service_qualifications" };

export interface PersistPrimaryServiceSelectionInput {
  specialistId: string;
  userId: string;
  serviceId: string;
  serviceName: string;
  subcategoryIds: string[];
  identityApproved: boolean;
  /** Optional safe operation/table tags for endpoint-level failure diagnostics. */
  onStage?: (stage: PrimaryServicePersistenceStage) => void;
}

/**
 * Replaces the specialist's single active primary service inside the caller's
 * owner-bound transaction. Prior claims/configs are retired, not deleted, so
 * contracts and qualification history remain intact. Subcategories stay on
 * the one primary claim and never create additional service rows.
 */
export async function persistPrimaryServiceSelection(
  tx: Db,
  input: PersistPrimaryServiceSelectionInput,
): Promise<{ deactivatedServiceIds: string[] }> {
  input.onStage?.({ operation: "profile.lock", table: "specialist_profiles" });
  const [lockedProfile] = await tx
    .select({ id: specialistProfiles.id })
    .from(specialistProfiles)
    .where(and(
      eq(specialistProfiles.id, input.specialistId),
      eq(specialistProfiles.userId, input.userId),
    ))
    .for("update")
    .limit(1);
  if (!lockedProfile) throw new Error("PRIMARY_SERVICE_PROFILE_NOT_FOUND");

  // Serialize every primary-service writer on specialist_profiles before
  // inspecting the current claims; concurrent tabs cannot leave two active.
  input.onStage?.({ operation: "claims.read", table: "specialist_services" });
  const activeRows = await tx
    .select({ serviceId: specialistServices.serviceId })
    .from(specialistServices)
    .where(and(
      eq(specialistServices.specialistId, input.specialistId),
      eq(specialistServices.isActive, true),
    ));
  const deactivatedServiceIds = [...new Set(activeRows
    .map((row) => row.serviceId)
    .filter((serviceId) => serviceId !== input.serviceId))];

  if (deactivatedServiceIds.length > 0) {
    input.onStage?.({ operation: "claims.deactivate", table: "specialist_services" });
    await tx
      .update(specialistServices)
      .set({ isActive: false })
      .where(and(
        eq(specialistServices.specialistId, input.specialistId),
        inArray(specialistServices.serviceId, deactivatedServiceIds),
        eq(specialistServices.isActive, true),
      ));
  }

  // Keep old delivery settings as inactive history. Only the chosen primary
  // service may retain an active service-booking configuration.
  input.onStage?.({ operation: "configuration.deactivate_stale", table: "service_booking_configs" });
  await tx
    .update(serviceBookingConfigs)
    .set({ isActive: false, updatedAt: new Date() })
    .where(and(
      eq(serviceBookingConfigs.specialistId, input.specialistId),
      sql`${serviceBookingConfigs.serviceId} <> ${input.serviceId}`,
      eq(serviceBookingConfigs.isActive, true),
    ));

  // The normal Drizzle insert emits DEFAULT columns too. Keep this statement
  // to the explicit, least-privilege column grant, including the selected tags.
  input.onStage?.({ operation: "claim.upsert", table: "specialist_services" });
  await tx.execute(sql`INSERT INTO public.specialist_services
    (specialist_id,service_id,is_active,subcategory_ids)
    VALUES (${lockedProfile.id},${input.serviceId},true,${sql.param(input.subcategoryIds)}::text[])
    ON CONFLICT (specialist_id,service_id)
    DO UPDATE SET is_active=true,subcategory_ids=EXCLUDED.subcategory_ids`);

  input.onStage?.({ operation: "profile.skills.sync", table: "specialist_profiles" });
  await tx
    .update(specialistProfiles)
    .set({ skills: [input.serviceName], updatedAt: new Date() })
    .where(and(
      eq(specialistProfiles.id, input.specialistId),
      eq(specialistProfiles.userId, input.userId),
    ));

  // Server-derived qualification is never supplied by the specialist. The
  // helper preserves an existing admin decision via ON CONFLICT DO NOTHING.
  input.onStage?.({ operation: "qualification.ensure", table: "specialist_service_qualifications" });
  await ensureQualificationRows(tx, {
    specialistId: input.specialistId,
    identityApproved: input.identityApproved,
    serviceIds: [input.serviceId],
  });

  return { deactivatedServiceIds };
}
