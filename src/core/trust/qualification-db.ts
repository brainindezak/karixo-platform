// ─── QUALIFICATION DB HELPERS — thin DB glue over the shared engine ─────────
// The decision logic lives in core/trust/qualification.ts (pure, testable);
// this module only maps rows in/out of PostgreSQL. All writes here are
// server-side; client input can never set a qualification status.

import { and, count, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  specialistPortfolio,
  specialistProfiles,
  specialistServiceQualifications,
  verificationDocuments,
} from "@/db/schema";
import {
  buildEvidenceSnapshot,
  computeInitialQualification,
  evaluateQualificationReview,
  getServiceEligibility,
  type EvidenceSnapshot,
  type QualificationRowLike,
  type ReviewVerdict,
} from "./qualification";
import { isDocumentEffective } from "./documentValidity";
import { type ServiceRiskProfile, type ServiceRiskLevel } from "@/db/service-risk";
import { serviceSlugFromId } from "@/db/service-ids";
import { services } from "@/db/schema";
import { inArray } from "drizzle-orm";
import { resolveRiskProfiles } from "@/db/catalog";

type Db = NodePgDatabase;

/** Resolves a `svc_<slug>` service id (or a raw slug) to its taxonomy slug. */
export function slugFromServiceId(serviceId: string): string {
  return serviceSlugFromId(serviceId) ?? serviceId;
}

/**
 * DB-aware risk resolution for a set of service ids (override → classifier).
 * Never guesses: services with no rule resolve to `profile: null` and callers
 * must fail closed (review_required / denied).
 */
async function resolveProfilesForIds(
  db: Db,
  serviceIds: readonly string[]
): Promise<Map<string, ServiceRiskProfile | null>> {
  const unique = [...new Set(serviceIds)];
  if (unique.length === 0) return new Map();
  const rows = await db
    .select({ id: services.id, slug: services.slug, name: services.name })
    .from(services)
    .where(inArray(services.id, unique));
  const resolved = await resolveRiskProfiles(db, rows);
  const byId = new Map<string, ServiceRiskProfile | null>();
  for (const id of unique) byId.set(id, resolved.get(id)?.profile ?? null);
  return byId;
}

interface QualificationEvidenceContext {
  evidence: EvidenceSnapshot;
  licenseScopes: string[];
}

/**
 * Loads the DB evidence an identity-approved qualification decision is made
 * from — the SAME inputs the admin qualification review uses (profile
 * counters + effectively-approved professional documents + license scopes),
 * minus anything an admin would only know from the review form itself
 * (references/disputes default to 0, exactly the admin route's defaults
 * when its request body omits them). Identity proof itself is NOT part of
 * this snapshot: the caller has already established `identityApproved`
 * through the live Shahkar + PersonInfo process (or the legacy review that
 * converged on the same gate) — documents here are professional evidence
 * only.
 */
async function loadQualificationEvidence(
  db: Db,
  specialistId: string
): Promise<QualificationEvidenceContext> {
  const [[profile], [portfolio], docRows] = await Promise.all([
    db
      .select({
        experienceYears: specialistProfiles.experienceYears,
        completedJobs: specialistProfiles.completedJobs,
        cancelledJobs: specialistProfiles.cancelledJobs,
        trustScore: specialistProfiles.trustScore,
      })
      .from(specialistProfiles)
      .where(eq(specialistProfiles.id, specialistId))
      .limit(1),
    db
      .select({ value: count() })
      .from(specialistPortfolio)
      .where(eq(specialistPortfolio.specialistId, specialistId)),
    db
      .select({
        documentType: verificationDocuments.documentType,
        status: verificationDocuments.status,
        metadata: verificationDocuments.metadata,
        expiresAt: verificationDocuments.expiresAt,
      })
      .from(verificationDocuments)
      .where(eq(verificationDocuments.specialistId, specialistId)),
  ]);

  // Only EFFECTIVELY approved documents may back a qualification decision —
  // an expired license/certificate proves nothing today (admin-route rule).
  const approvedRows = docRows.filter((d) =>
    isDocumentEffective({ status: d.status, expiresAt: d.expiresAt })
  );
  const licenseScopes = approvedRows
    .filter((d) => d.documentType === "license")
    .flatMap((d) => {
      const scope = (d.metadata as Record<string, unknown> | null)?.scope;
      return Array.isArray(scope) ? scope.filter((x): x is string => typeof x === "string") : [];
    });

  return {
    evidence: buildEvidenceSnapshot({
      trustScore: Number(profile?.trustScore ?? 0),
      approvedDocTypes: [...new Set(approvedRows.map((d) => d.documentType))],
      workHistoryYears: Number(profile?.experienceYears ?? 0),
      completedOrders: Number(profile?.completedJobs ?? 0),
      portfolioCount: Number(portfolio?.value ?? 0),
      referencesCount: 0,
      disputeCount: 0,
      cancelledBySpecialist: Number(profile?.cancelledJobs ?? 0),
    }),
    licenseScopes,
  };
}

/**
 * The deterministic qualification decision for a specialist whose identity
 * is approved. This is THE moment service qualification is determined in
 * the new process: identity first (live Shahkar + PersonInfo), then the
 * shared engine evaluates the service against DB evidence — never the
 * legacy identity-document rows. License-gated services only ever pass
 * through the documented path; other tiers try experiential evidence,
 * then documented professional evidence. A non-pass verdict is
 * `review_required` with the engine's missing-evidence list — the row
 * leaves the stale pre-identity `pending` limbo with an accurate reason.
 */
export function evaluateQualificationForApprovedIdentity(
  risk: ServiceRiskProfile,
  ctx: QualificationEvidenceContext
): ReviewVerdict {
  const base = {
    identityApproved: true,
    risk,
    evidence: ctx.evidence,
    licenseScopes: ctx.licenseScopes,
    serviceCategorySlug: risk.categorySlug,
  };
  if (risk.requiresLicense) {
    return evaluateQualificationReview({ ...base, path: "documented" });
  }
  const experiential = evaluateQualificationReview({ ...base, path: "experiential" });
  if (experiential.pass) return experiential;
  const documented = evaluateQualificationReview({ ...base, path: "documented" });
  return documented.pass ? documented : experiential;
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
 *
 * When the identity is ALREADY approved at claim time, the row is created
 * with the engine's full approved-identity decision
 * (`evaluateQualificationForApprovedIdentity`) — the same determination
 * `reconcileQualificationsOnIdentityApproval` makes at the moment identity
 * approval lands. Qualification therefore always follows the completed
 * identity process, whichever side of it the claim happens on.
 */
export async function ensureQualificationRows(
  db: Db,
  opts: {
    specialistId: string;
    identityApproved: boolean;
    serviceIds: string[];
  }
): Promise<number> {
  const profiles = await resolveProfilesForIds(db, opts.serviceIds);
  const created: (typeof specialistServiceQualifications.$inferInsert)[] = [];
  let evidenceCtx: QualificationEvidenceContext | null = null;
  for (const serviceId of opts.serviceIds) {
    const risk = profiles.get(serviceId) ?? null;
    if (!risk) {
      // No risk rule for this service anywhere (data drift or an admin row
      // missing its override). Fail CLOSED: visible review_required, never a
      // silent skip and never an invented tier.
      created.push({
        specialistId: opts.specialistId,
        serviceId,
        status: "review_required",
        path: "documented",
        evidenceSummary: {
          reasonFa: "خدمت بدون قاعدهٔ ریسک است — تنظیم سطح ریسک توسط ادمین لازم است",
        },
      });
      continue;
    }
    if (opts.identityApproved) {
      evidenceCtx ??= await loadQualificationEvidence(db, opts.specialistId);
      const verdict = evaluateQualificationForApprovedIdentity(risk, evidenceCtx);
      created.push({
        specialistId: opts.specialistId,
        serviceId,
        status: verdict.status,
        path: verdict.path,
        evidenceSummary: { reasonFa: verdict.reasonFa },
      });
      continue;
    }
    const initial = computeInitialQualification({
      identityApproved: false,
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
  const rows = created.map((row) => sql`(
    ${row.specialistId},${row.serviceId},${row.status},${row.path},${JSON.stringify(row.evidenceSummary)}::jsonb
  )`);
  const result = await db.execute(sql`INSERT INTO public.specialist_service_qualifications
    (specialist_id,service_id,status,path,evidence_summary)
    VALUES ${sql.join(rows, sql`, `)}
    ON CONFLICT (specialist_id,service_id) DO NOTHING
    RETURNING id`);
  return (result as unknown as { rows: unknown[] }).rows.length;
}

/**
 * Determines engine-managed qualifications at the moment identity approval
 * lands — the single qualification trigger of the new process, called by
 * both the live activation route (Shahkar + PersonInfo) and the shared
 * legacy review writer the moment the profile becomes approved.
 *
 * Every still-`pending` row (claimed before identity approval) is
 * re-evaluated through the shared engine with DB evidence
 * (`evaluateQualificationForApprovedIdentity`):
 *   - LOW-risk auto-approves with the identity, as before;
 *   - MEDIUM/HIGH approve when profile evidence (experience, portfolio,
 *     completed orders) or approved professional documents satisfy the
 *     engine — no legacy identity documents are consulted;
 *   - otherwise the row moves to `review_required` with the engine's
 *     missing-evidence reason, replacing the stale pre-identity `pending`
 *     ("awaiting identity") state it can no longer truthfully claim.
 *
 * SAFETY: only rows still `pending` are ever touched. Admin decisions
 * (approved/rejected/suspended/review_required) are NEVER modified, and
 * this only ever applies the deterministic engine verdict for an already
 * identity-approved specialist — it cannot approve anyone the engine
 * would not approve in manual review with the same evidence.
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
  if (pending.length === 0) return 0;

  const profiles = await resolveProfilesForIds(db, pending.map((r) => r.serviceId));
  const evidenceCtx = await loadQualificationEvidence(db, opts.specialistId);
  const now = new Date();
  let promoted = 0;
  for (const row of pending as QualificationRow[]) {
    const risk = profiles.get(row.serviceId) ?? null;
    if (!risk) continue;
    const verdict = evaluateQualificationForApprovedIdentity(risk, evidenceCtx);
    await db
      .update(specialistServiceQualifications)
      .set({
        status: verdict.status,
        path: verdict.path,
        evidenceSummary: { ...(row.evidenceSummary ?? {}), reasonFa: verdict.reasonFa },
        updatedAt: now,
      })
      .where(eq(specialistServiceQualifications.id, row.id));
    if (verdict.status === "approved") promoted += 1;
  }
  return promoted;
}

/**
 * Re-determines ENGINE-MANAGED qualification rows from CURRENT DB evidence.
 *
 * Why this exists (offers 403 root cause): the deterministic determination
 * runs at claim time and at identity-approval time. Evidence that arrives
 * AFTER those instants — profile experience/counters, portfolio, completed
 * orders, an admin-approved license/certificate — never re-ran the engine,
 * so the row stayed frozen at `review_required` (or legacy `pending`)
 * forever and every transacting gate read that frozen status, even when
 * the DB evidence now satisfies the engine. Eligibility must be a function
 * of the evidence STATE, not of event ordering: the same final DB state
 * must not approve because evidence preceded the claim (R2) and deny
 * because it followed it (R3).
 *
 * SAFETY — this can only ever apply the SAME deterministic verdict the
 * claim/approval moments already produce (`evaluateQualificationForApprovedIdentity`):
 *   - identity must be approved (DB profile status, checked by caller);
 *   - only `pending`/`review_required` rows are candidates;
 *   - only rows NO ADMIN has decided (`reviewed_by IS NULL`) — an admin's
 *     review_required/rejected/suspended decision, possibly based on
 *     evidence only the review form knew (disputes, test score), is NEVER
 *     flipped here;
 *   - license-gated services still require an effectively approved,
 *     in-scope license through the documented path;
 *   - writes are conditional on the row still being in the state that was
 *     read, so a concurrent admin decision can never be clobbered.
 * Rows without a resolvable risk profile are left untouched (fail closed).
 * Returns the number of rows whose status/path changed.
 */
export async function refreshEngineManagedQualifications(
  db: Db,
  opts: { specialistId: string; identityApproved: boolean }
): Promise<number> {
  if (!opts.identityApproved) return 0;

  const candidates = await db
    .select()
    .from(specialistServiceQualifications)
    .where(
      and(
        eq(specialistServiceQualifications.specialistId, opts.specialistId),
        inArray(specialistServiceQualifications.status, ["pending", "review_required"]),
        isNull(specialistServiceQualifications.reviewedBy)
      )
    );
  if (candidates.length === 0) return 0;

  const profiles = await resolveProfilesForIds(db, candidates.map((r) => r.serviceId));
  const evidenceCtx = await loadQualificationEvidence(db, opts.specialistId);
  const now = new Date();
  let changed = 0;
  for (const row of candidates as QualificationRow[]) {
    const risk = profiles.get(row.serviceId) ?? null;
    if (!risk) continue;
    const verdict = evaluateQualificationForApprovedIdentity(risk, evidenceCtx);
    if (verdict.status === row.status && verdict.path === row.path) continue;
    const updated = await db
      .update(specialistServiceQualifications)
      .set({
        status: verdict.status,
        path: verdict.path,
        evidenceSummary: { ...(row.evidenceSummary ?? {}), reasonFa: verdict.reasonFa },
        updatedAt: now,
      })
      .where(
        and(
          eq(specialistServiceQualifications.id, row.id),
          eq(specialistServiceQualifications.status, row.status),
          isNull(specialistServiceQualifications.reviewedBy)
        )
      )
      .returning({ id: specialistServiceQualifications.id });
    changed += updated.length;
  }
  return changed;
}

/**
 * Best-effort wrapper for read paths: a failed refresh must never widen
 * access — the persisted (stale) row still gates the decision, fail-closed.
 * Returns the number of refreshed rows (0 on failure).
 */
export async function refreshEngineManagedQualificationsBestEffort(
  db: Db,
  opts: { specialistId: string; identityApproved: boolean }
): Promise<number> {
  try {
    return await refreshEngineManagedQualifications(db, opts);
  } catch {
    return 0;
  }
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
  const profiles = await resolveProfilesForIds(db, [opts.serviceId]);
  const risk = profiles.get(opts.serviceId) ?? null;
  if (!risk) {
    return {
      allowed: false,
      code: "QUALIFICATION_REQUIRED",
      messageFa: "خدمت موردنظر در سامانه تعریف نشده است",
      risk: null,
    };
  }
  // Evidence-state determination: an engine-managed row frozen before the
  // specialist's evidence became sufficient must not deny a transacting
  // gate forever. Refresh (best-effort, fail-closed) before reading the row.
  // Admin-decided rows are never touched by the refresh.
  await refreshEngineManagedQualificationsBestEffort(db, {
    specialistId: opts.specialistId,
    identityApproved: opts.identityApproved,
  });
  const qualification = await getQualification(db, opts.specialistId, opts.serviceId);
  const eligibility = getServiceEligibility({
    identityApproved: opts.identityApproved,
    risk,
    qualification,
    now: opts.now,
  });
  return { ...eligibility, risk };
}
