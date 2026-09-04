// ─── QUALIFICATION DB HELPERS — thin DB glue over the shared engine ─────────
// The decision logic lives in core/trust/qualification.ts (pure, testable);
// this module only maps rows in/out of PostgreSQL. All writes here are
// server-side; client input can never set a qualification status.

import { and, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { specialistServiceQualifications } from "@/db/schema";
import {
  computeInitialQualification,
  getServiceEligibility,
  type QualificationRowLike,
} from "./qualification";
import { getServiceRiskProfile, type ServiceRiskProfile } from "@/db/service-risk";
import { serviceSlugFromId } from "@/db/taxonomy";

type Db = NodePgDatabase;

/** Resolves a `svc_<slug>` service id (or a raw slug) to its taxonomy slug. */
export function slugFromServiceId(serviceId: string): string {
  return serviceSlugFromId(serviceId) ?? serviceId;
}

export interface QualificationRow extends QualificationRowLike {
  id: string;
  specialistId: string;
  serviceId: string;
  evidenceSummary: Record<string, unknown>;
  reviewNote: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Creates qualification rows for newly claimed services using the engine's
 * deterministic initial qualification. Existing rows are NEVER overwritten
 * (admin reviews and prior decisions are preserved). Identity status comes
 * from the DB profile — never from the caller.
 */
export async function ensureQualificationRows(
  db: Db,
  opts: {
    specialistId: string;
    identityApproved: boolean;
    serviceIds: string[];
  }
): Promise<number> {
  const created: (typeof specialistServiceQualifications.$inferInsert)[] = [];
  for (const serviceId of opts.serviceIds) {
    const risk = getServiceRiskProfile(slugFromServiceId(serviceId));
    if (!risk) continue;
    const initial = computeInitialQualification({
      identityApproved: opts.identityApproved,
      risk,
    });
    created.push({
      specialistId: opts.specialistId,
      serviceId,
      status: initial.status,
      path: initial.path,
      evidenceSummary: { reasonFa: initial.reasonFa },
    });
  }
  if (created.length === 0) return 0;
  const inserted = await db
    .insert(specialistServiceQualifications)
    .values(created)
    .onConflictDoNothing()
    .returning({ id: specialistServiceQualifications.id });
  return inserted.length;
}

/**
 * Reconciles engine-managed qualifications after a specialist's identity is
 * approved. A LOW-risk service claimed BEFORE identity approval is created
 * `pending` (path `auto`); once identity is approved it should become
 * `approved` automatically — exactly what `computeInitialQualification`
 * returns for LOW + identity-approved. This closes the gap where such rows
 * stayed `pending` forever because nothing re-ran the engine at approval time.
 *
 * SAFETY: only rows that are still `pending` are ever touched, and only when
 * the engine's fresh decision is `approved` (LOW auto path). Admin decisions
 * (approved/rejected/suspended/review_required) and rows awaiting manual
 * review (MEDIUM/HIGH/CRITICAL, legacy) are NEVER modified — this can only
 * upgrade a pending LOW claim, never downgrade or bypass a real review.
 */
export async function reconcileQualificationsOnIdentityApproval(
  db: Db,
  opts: { specialistId: string; identityApproved: boolean }
): Promise<number> {
  if (!opts.identityApproved) return 0;

  const pending = await db
    .select()
    .from(specialistServiceQualifications)
    .where(
      and(
        eq(specialistServiceQualifications.specialistId, opts.specialistId),
        eq(specialistServiceQualifications.status, "pending")
      )
    );

  const now = new Date();
  let promoted = 0;
  for (const row of pending as QualificationRow[]) {
    const risk = getServiceRiskProfile(slugFromServiceId(row.serviceId));
    if (!risk) continue;
    const initial = computeInitialQualification({ identityApproved: true, risk });
    if (initial.status !== "approved") continue;
    await db
      .update(specialistServiceQualifications)
      .set({
        status: initial.status,
        path: initial.path,
        evidenceSummary: { ...(row.evidenceSummary ?? {}), reasonFa: initial.reasonFa },
        updatedAt: now,
      })
      .where(eq(specialistServiceQualifications.id, row.id));
    promoted += 1;
  }
  return promoted;
}

/** Qualification rows for a specialist, indexed by serviceId. */
export async function getQualificationMap(
  db: Db,
  specialistId: string
): Promise<Map<string, QualificationRow>> {
  const rows = await db
    .select()
    .from(specialistServiceQualifications)
    .where(eq(specialistServiceQualifications.specialistId, specialistId));
  const map = new Map<string, QualificationRow>();
  for (const r of rows) map.set(r.serviceId, r as QualificationRow);
  return map;
}

/** Single qualification row for (specialistId, serviceId). */
export async function getQualification(
  db: Db,
  specialistId: string,
  serviceId: string
): Promise<QualificationRow | null> {
  const [row] = await db
    .select()
    .from(specialistServiceQualifications)
    .where(
      and(
        eq(specialistServiceQualifications.specialistId, specialistId),
        eq(specialistServiceQualifications.serviceId, serviceId)
      )
    )
    .limit(1);
  return (row as QualificationRow | undefined) ?? null;
}

/** All qualification rows for a service (admin / marketplace views). */
export async function getQualificationsForService(
  db: Db,
  serviceId: string
): Promise<QualificationRow[]> {
  const rows = await db
    .select()
    .from(specialistServiceQualifications)
    .where(eq(specialistServiceQualifications.serviceId, serviceId));
  return rows as QualificationRow[];
}

/**
 * SQL fragment: the EXISTS condition that restricts a marketplace / search
 * query to specialists who hold an approved (non-expired) qualification for a
 * given service id or slug. Shared by /api/specialists filters and any other
 * service-scoped consumer, so no query can bypass the qualification gate.
 */
export function approvedQualificationExistsSql(serviceIdExpr: ReturnType<typeof sql>, tablePrefix = "") {
  const col = (name: string) => (tablePrefix ? sql`${sql.raw(tablePrefix)}.${sql.raw(name)}` : sql.raw(name));
  return sql`exists (
    select 1 from ${specialistServiceQualifications}
    where ${specialistServiceQualifications.specialistId} = ${col("id")}
      and ${specialistServiceQualifications.serviceId} = ${serviceIdExpr}
      and ${specialistServiceQualifications.status} = 'approved'
      and (${specialistServiceQualifications.expiresAt} is null or ${specialistServiceQualifications.expiresAt} > now())
  )`;
}

/**
 * Server-side per-service gate used by offers / bookings. Resolves risk +
 * qualification row and returns the shared eligibility decision.
 */
export async function checkServiceEligibility(
  db: Db,
  opts: { specialistId: string; identityApproved: boolean; serviceId: string; now?: Date }
): Promise<ReturnType<typeof getServiceEligibility> & { risk: ServiceRiskProfile | null }> {
  const risk = getServiceRiskProfile(slugFromServiceId(opts.serviceId));
  if (!risk) {
    return {
      allowed: false,
      code: "QUALIFICATION_REQUIRED",
      messageFa: "خدمت موردنظر در سامانه تعریف نشده است",
      risk: null,
    };
  }
  const qualification = await getQualification(db, opts.specialistId, opts.serviceId);
  const eligibility = getServiceEligibility({
    identityApproved: opts.identityApproved,
    risk,
    qualification,
    now: opts.now,
  });
  return { ...eligibility, risk };
}
