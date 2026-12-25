// ─── QUALIFICATION DB HELPERS — thin DB glue over the shared engine ─────────
// The decision logic lives in core/trust/qualification.ts (pure, testable);
// this module only maps rows in/out of PostgreSQL. All writes here are
// server-side; client input can never set a qualification status.

import { createHash } from "node:crypto";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  qualificationReEvaluations,
  specialistPortfolio,
  specialistProfiles,
  specialistServiceQualifications,
  specialistServices,
  verificationDocuments,
} from "@/db/schema";
import {
  QUALIFICATION_ENGINE_VERSION,
  buildEvidenceSnapshot,
  computeInitialQualification,
  evaluateQualificationReview,
  getServiceEligibility,
  type Eligibility,
  type EvidenceSnapshot,
  type InitialQualification,
  type QualificationPath,
  type QualificationRowLike,
  type QualificationStatus,
  type ReviewVerdict,
} from "./qualification";
import { isDocumentEffective } from "./documentValidity";
import { isIdentityApproved } from "./identityStatus";
import { type ServiceRiskProfile, type ServiceRiskLevel } from "@/db/service-risk";
import { serviceSlugFromId } from "@/db/service-ids";
import { services } from "@/db/schema";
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
  /** True when an in-scope license exists but every such license is expired
   *  (drives the distinct `license_expired` reason instead of `license_missing`). */
  licenseExpired: boolean;
  /** Earliest expiry among EFFECTIVELY approved license documents
   *  (null when any effective license never expires or none exists). */
  licenseExpiresAt: Date | null;
  /** Effective professional documents (type + expiry) for fingerprinting. */
  effectiveDocs: { documentType: string; expiresAt: Date | null }[];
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
  const licenseDocs = approvedRows.filter((d) => d.documentType === "license");
  const licenseExpiresAt: Date | null =
    licenseDocs.length === 0 || licenseDocs.some((d) => !d.expiresAt)
      ? null
      : new Date(Math.min(...licenseDocs.map((d) => new Date(d.expiresAt as Date).getTime())));
  // Expired-license detection (distinct reasonCode): a license document that
  // exists + is in scope but whose expiry has passed. Scope is judged from
  // metadata.scope; unscoped/legacy licenses count as covering.
  const licenseExpired = docRows.some(
    (d) =>
      d.documentType === "license" &&
      d.status === "approved" &&
      d.expiresAt != null &&
      new Date(d.expiresAt).getTime() <= Date.now()
  );

  return {
    licenseExpired,
    licenseExpiresAt,
    effectiveDocs: approvedRows.map((d) => ({
      documentType: d.documentType,
      expiresAt: d.expiresAt ? new Date(d.expiresAt) : null,
    })),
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
  decisionSource: "engine" | "admin" | "legacy";
  engineVersion: string | null;
  evidenceFingerprint: string | null;
  evaluatedAt: Date | null;
  reasonCode: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Ensures a qualification row exists for each newly claimed service by
 * running the CENTRAL evaluation (`evaluateQualificationForSpecialist`).
 * Admin-decided rows are never overwritten. Pre-existing ENGINE rows are
 * re-determined (a re-claim after identity approval must not resurrect a
 * frozen pre-approval `pending`), which is a change from the old
 * insert-only semantics — deliberately: eligibility must follow the
 * evidence state, not the claim instant.
 *
 * `opts.identityApproved` is the caller-read DB profile truth at claim
 * time (claim writers lock the profile row first); it is forwarded as the
 * evaluation override so claim-time semantics match the locked read.
 * Returns the number of rows created or changed.
 */
export async function ensureQualificationRows(
  db: Db,
  opts: {
    specialistId: string;
    identityApproved: boolean;
    serviceIds: string[];
  }
): Promise<number> {
  let affected = 0;
  for (const serviceId of opts.serviceIds) {
    const evaluation = await evaluateQualificationForSpecialist(db, opts.specialistId, serviceId, {
      identityApprovedOverride: opts.identityApproved,
    });
    if (evaluation.changed) affected += 1;
    else if (evaluation.status === "missing") {
      // No risk rule for this service anywhere (data drift or an admin row
      // missing its override). Fail CLOSED: visible review_required, never a
      // silent skip and never an invented tier.
      const inserted = await db
        .insert(specialistServiceQualifications)
        .values({
          specialistId: opts.specialistId,
          serviceId,
          status: "review_required",
          path: "documented",
          decisionSource: "engine",
          engineVersion: QUALIFICATION_ENGINE_VERSION,
          evaluatedAt: new Date(),
          reasonCode: "risk_rule_missing",
          evidenceSummary: {
            reasonFa: "خدمت بدون قاعدهٔ ریسک است — تنظیم سطح ریسک توسط ادمین لازم است",
            missing: ["تنظیم قاعدهٔ ریسک خدمت توسط ادمین"],
          },
        })
        .onConflictDoNothing()
        .returning({ id: specialistServiceQualifications.id });
      affected += inserted.length;
    }
  }
  return affected;
}

/**
 * Re-determines all ENGINE-managed qualifications of a specialist at the
 * moment identity approval lands (live activation route + shared identity
 * review writer). Thin wrapper over the central evaluator
 * (`evaluateEngineQualificationsForSpecialist`) kept under its historical
 * name/signature for the existing callers and outcome reporting.
 * Returns the number of rows promoted to `approved`.
 */
export async function reconcileQualificationsOnIdentityApproval(
  db: Db,
  opts: { specialistId: string; identityApproved: boolean }
): Promise<number> {
  if (!opts.identityApproved) return 0;
  const { promoted } = await evaluateEngineQualificationsForSpecialist(db, opts.specialistId);
  return promoted;
}

// ─── CENTRAL EVALUATION (single determination path) ────────────────────────
// Every qualification decision — claim, identity approval, evidence change,
// risk-rule change, transacting gate — flows through
// `evaluateQualificationForSpecialist`. There is exactly one place that
// reads profile + risk + evidence and writes the row, so dashboard, admin
// and APIs can never disagree: they all read what this function persisted.
//
// Determinism & idempotency: the verdict depends only on (identity state,
// risk rules, evidence snapshot). A sha256 fingerprint of those inputs is
// stored on the row; re-evaluation with an unchanged fingerprint and engine
// version is a no-op (no write churn, no history spam). Writes are
// conditional on the read state, so a concurrent admin decision always wins
// and is never clobbered. Admin-decided rows (decision_source='admin') are
// returned as-is and NEVER re-determined by the engine.

export interface QualificationEvaluation {
  specialistId: string;
  serviceId: string;
  status: QualificationStatus | "missing";
  path: QualificationPath | null;
  decisionSource: "engine" | "admin" | "legacy" | null;
  reasonCode: string | null;
  reasonFa: string | null;
  missingEvidence: string[];
  engineVersion: string | null;
  evidenceFingerprint: string | null;
  evaluatedAt: Date | null;
  expiresAt: Date | null;
  reviewedBy: string | null;
  /** True when this call created or changed the persisted row. */
  changed: boolean;
  created: boolean;
  risk: ServiceRiskProfile | null;
  claimActive: boolean;
  identityApproved: boolean;
}

function computeEvidenceFingerprint(input: {
  identityApproved: boolean;
  risk: ServiceRiskProfile;
  ctx: QualificationEvidenceContext;
}): string {
  const canonical = {
    v: QUALIFICATION_ENGINE_VERSION,
    identityApproved: input.identityApproved,
    risk: {
      slug: input.risk.slug,
      risk: input.risk.risk,
      requiresLicense: input.risk.requiresLicense,
      allowExperiential: input.risk.allowExperiential,
      categorySlug: input.risk.categorySlug,
      subcategorySlug: input.risk.subcategorySlug,
    },
    evidence: {
      workHistoryYears: input.ctx.evidence.workHistoryYears,
      portfolioCount: input.ctx.evidence.portfolioCount,
      referencesCount: input.ctx.evidence.referencesCount,
      completedOrders: input.ctx.evidence.completedOrders,
      trustScore: input.ctx.evidence.trustScore,
      disputeCount: input.ctx.evidence.disputeCount,
      cancelledBySpecialist: input.ctx.evidence.cancelledBySpecialist,
      completionRate: input.ctx.evidence.completionRate ?? null,
      testScore: input.ctx.evidence.testScore ?? null,
      approvedDocTypes: [...input.ctx.evidence.approvedDocTypes].sort(),
    },
    licenseScopes: [...new Set(input.ctx.licenseScopes)].sort(),
    licenseExpired: input.ctx.licenseExpired,
    effectiveDocs: input.ctx.effectiveDocs
      .map((d) => `${d.documentType}@${d.expiresAt ? d.expiresAt.toISOString() : "never"}`)
      .sort(),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function storedEvaluation(
  row: QualificationRow | null,
  extra: { risk: ServiceRiskProfile | null; claimActive: boolean; identityApproved: boolean; serviceId: string; specialistId: string }
): QualificationEvaluation {
  const missing = row?.evidenceSummary?.missing;
  return {
    specialistId: extra.specialistId,
    serviceId: extra.serviceId,
    status: row?.status ?? "missing",
    path: row?.path ?? null,
    decisionSource: row?.decisionSource ?? null,
    reasonCode: row?.reasonCode ?? null,
    reasonFa: typeof row?.evidenceSummary?.reasonFa === "string" ? (row.evidenceSummary.reasonFa as string) : null,
    missingEvidence: Array.isArray(missing) ? missing.filter((x): x is string => typeof x === "string") : [],
    engineVersion: row?.engineVersion ?? null,
    evidenceFingerprint: row?.evidenceFingerprint ?? null,
    evaluatedAt: row?.evaluatedAt ?? null,
    expiresAt: row?.expiresAt ?? null,
    reviewedBy: row?.reviewedBy ?? null,
    changed: false,
    created: false,
    risk: extra.risk,
    claimActive: extra.claimActive,
    identityApproved: extra.identityApproved,
  };
}

/**
 * THE central qualification evaluation. Reads the authoritative profile,
 * risk rules and evidence, computes the deterministic verdict and persists
 * it on engine-managed rows. Admin rows are returned untouched. Throws on
 * infrastructure failure — callers at transacting gates map that to a
 * distinct 503 (fail-closed); it is never silently swallowed into a deny
 * that looks like an evidence problem.
 *
 * `lockRow` takes SELECT ... FOR UPDATE on the qualification row: use it
 * inside transacting-gate transactions so the decision and the gated write
 * are atomic against concurrent evaluators/admins.
 */
export async function evaluateQualificationForSpecialist(
  db: Db,
  specialistId: string,
  serviceId: string,
  opts?: { lockRow?: boolean; identityApprovedOverride?: boolean }
): Promise<QualificationEvaluation> {
  const [profile] = await db
    .select({ verificationStatus: specialistProfiles.verificationStatus })
    .from(specialistProfiles)
    .where(eq(specialistProfiles.id, specialistId))
    .limit(1);
  if (!profile) throw new Error("QUALIFICATION_PROFILE_NOT_FOUND");
  const identityApproved = opts?.identityApprovedOverride ?? isIdentityApproved(profile.verificationStatus);

  const [claim] = await db
    .select({ isActive: specialistServices.isActive })
    .from(specialistServices)
    .where(and(eq(specialistServices.specialistId, specialistId), eq(specialistServices.serviceId, serviceId)))
    .limit(1);
  const claimActive = Boolean(claim?.isActive);

  const risk = (await resolveProfilesForIds(db, [serviceId])).get(serviceId) ?? null;

  const rowQuery = db
    .select()
    .from(specialistServiceQualifications)
    .where(
      and(
        eq(specialistServiceQualifications.specialistId, specialistId),
        eq(specialistServiceQualifications.serviceId, serviceId)
      )
    )
    .limit(1);
  const [existingRaw] = opts?.lockRow ? await rowQuery.for("update") : await rowQuery;
  const existing = (existingRaw as QualificationRow | undefined) ?? null;
  const extra = { risk, claimActive, identityApproved, serviceId, specialistId };

  // Explicit human decision: authoritative, never re-determined.
  if (existing?.decisionSource === "admin") return storedEvaluation(existing, extra);
  // Engine never flips rejected/suspended (admin-owned outcomes, even on
  // legacy rows that predate the decision-source model).
  if (existing && (existing.status === "rejected" || existing.status === "suspended")) {
    return storedEvaluation(existing, extra);
  }
  // No risk rule: fail closed without writing (ensureQualificationRows owns
  // the visible fail-closed insert for brand-new claims).
  if (!risk) return storedEvaluation(existing, extra);

  const ctx = await loadQualificationEvidence(db, specialistId);
  // Mission 9 (free activity): identity approval no longer determines the
  // verdict. Evidence only shapes the trust badge path for non-license
  // services (approved/auto when evidence is absent); the legal license
  // requirement remains the sole activity gate.
  let verdict: InitialQualification | ReviewVerdict;
  if (risk.requiresLicense) {
    verdict = evaluateQualificationForApprovedIdentity(risk, ctx);
  } else {
    const reviewed = evaluateQualificationForApprovedIdentity(risk, ctx);
    verdict = reviewed.pass
      ? reviewed
      : {
          status: "approved",
          path: "auto",
          reasonFa: "فعالیت این خدمت آزاد است؛ شواهد تکمیلی فقط بر اعتبار حرفه‌ای می‌افزاید",
          reasonCode: "ok_free_activity",
        };
  }
  const missing = "missing" in verdict ? verdict.missing : [];
  const fingerprint = computeEvidenceFingerprint({ identityApproved, risk, ctx });
  // Distinct expired-license reason: an in-scope (or unscoped) license exists
  // but is expired → `license_expired`, not the generic `license_missing`.
  if (risk.requiresLicense && verdict.reasonCode === "license_missing" && ctx.licenseExpired) {
    verdict = {
      ...verdict,
      reasonCode: "license_expired",
      reasonFa: "اعتبار مجوز قانونی این خدمت به پایان رسیده است — پروانه جدید بارگذاری کنید",
    };
  }
  const expiresAt =
    verdict.status === "approved" && risk.requiresLicense ? ctx.licenseExpiresAt : null;
  const now = new Date();

  // Idempotent no-op: same inputs, same engine, same outcome → no write.
  if (
    existing &&
    existing.decisionSource !== "legacy" &&
    existing.evidenceFingerprint === fingerprint &&
    existing.engineVersion === QUALIFICATION_ENGINE_VERSION &&
    existing.status === verdict.status &&
    existing.path === verdict.path
  ) {
    return storedEvaluation(existing, extra);
  }

  if (!existing) {
    const inserted = await db
      .insert(specialistServiceQualifications)
      .values({
        specialistId,
        serviceId,
        status: verdict.status,
        path: verdict.path,
        expiresAt,
        decisionSource: "engine",
        engineVersion: QUALIFICATION_ENGINE_VERSION,
        evidenceFingerprint: fingerprint,
        evaluatedAt: now,
        reasonCode: verdict.reasonCode,
        evidenceSummary: { reasonFa: verdict.reasonFa, missing },
      })
      .onConflictDoNothing()
      .returning({ id: specialistServiceQualifications.id });
    if (inserted.length === 0) {
      // Concurrent creator won; return the persisted row as-is.
      return storedEvaluation(await getQualification(db, specialistId, serviceId), extra);
    }
    const result = storedEvaluation(await getQualification(db, specialistId, serviceId), extra);
    return { ...result, changed: true, created: true, evaluatedAt: now };
  }

  const updated = await db
    .update(specialistServiceQualifications)
    .set({
      status: verdict.status,
      path: verdict.path,
      expiresAt,
      decisionSource: "engine",
      engineVersion: QUALIFICATION_ENGINE_VERSION,
      evidenceFingerprint: fingerprint,
      evaluatedAt: now,
      reasonCode: verdict.reasonCode,
      evidenceSummary: { ...(existing.evidenceSummary ?? {}), reasonFa: verdict.reasonFa, missing },
      updatedAt: now,
    })
    .where(
      and(
        eq(specialistServiceQualifications.id, existing.id),
        eq(specialistServiceQualifications.status, existing.status),
        eq(specialistServiceQualifications.decisionSource, existing.decisionSource)
      )
    )
    .returning({ id: specialistServiceQualifications.id });
  if (updated.length === 0) {
    // Lost the race (admin decided or a peer evaluator wrote first):
    // return the now-current persisted row, never our stale verdict.
    return storedEvaluation(await getQualification(db, specialistId, serviceId), extra);
  }
  const result = storedEvaluation(await getQualification(db, specialistId, serviceId), extra);
  return { ...result, changed: true, evaluatedAt: now };
}

/** Re-evaluates every recomputable (engine/legacy) row of a specialist. */
export async function evaluateEngineQualificationsForSpecialist(
  db: Db,
  specialistId: string,
  opts?: { serviceId?: string; identityApprovedOverride?: boolean }
): Promise<{ evaluated: number; changed: number; promoted: number }> {
  const rows = await db
    .select({ serviceId: specialistServiceQualifications.serviceId, status: specialistServiceQualifications.status })
    .from(specialistServiceQualifications)
    .where(
      and(
        eq(specialistServiceQualifications.specialistId, specialistId),
        inArray(specialistServiceQualifications.decisionSource, ["engine", "legacy"]),
        inArray(specialistServiceQualifications.status, ["pending", "review_required", "approved"]),
        opts?.serviceId ? eq(specialistServiceQualifications.serviceId, opts.serviceId) : undefined
      )
    );
  let changed = 0;
  let promoted = 0;
  for (const row of rows) {
    const result = await evaluateQualificationForSpecialist(db, specialistId, row.serviceId, { identityApprovedOverride: opts?.identityApprovedOverride });
    if (result.changed) changed += 1;
    if (result.status === "approved" && row.status !== "approved") promoted += 1;
  }
  return { evaluated: rows.length, changed, promoted };
}

/**
 * Maps a central evaluation to the shared eligibility decision. One mapping
 * for every consumer (offers, bookings, capability presentation) so codes
 * and Persian messages always agree with the persisted decision.
 */
export function eligibilityFromEvaluation(ev: QualificationEvaluation): Eligibility {
  if (!ev.identityApproved) {
    return {
      allowed: false,
      code: "VERIFICATION_REQUIRED",
      messageFa: "برای انجام این خدمت ابتدا باید هویت شما تایید شود",
    };
  }
  if (!ev.risk) {
    return {
      allowed: false,
      code: "QUALIFICATION_REQUIRED",
      messageFa: "خدمت موردنظر در سامانه تعریف نشده است",
    };
  }
  if (!ev.claimActive) {
    return {
      allowed: false,
      code: "SERVICE_NOT_ACTIVE",
      messageFa: "این خدمت در حساب شما فعال نیست — ابتدا آن را به‌عنوان خدمت اصلی فعال کنید",
    };
  }
  return getServiceEligibility({
    identityApproved: true,
    risk: ev.risk,
    qualification:
      ev.status === "missing"
        ? null
        : { status: ev.status, path: ev.path, expiresAt: ev.expiresAt },
  });
}

// ─── Re-evaluation outbox ────────────────────────────────────────────────────
// Evidence writers enqueue in the SAME transaction as the evidence change
// (no lost events), then drain synchronously after commit. The drain is
// idempotent (fingerprint no-ops) and concurrency-safe (SKIP LOCKED claims +
// conditional writes). Failures are recorded (attempts + sanitized SQLSTATE
// code only — never evidence payloads) and retried up to 5 times, then the
// row stays visible as `failed` instead of being silently dropped.

export async function enqueueQualificationReEvaluation(
  db: Db,
  opts: { specialistId: string; serviceId?: string | null; reason: string }
): Promise<void> {
  await db
    .insert(qualificationReEvaluations)
    .values({ specialistId: opts.specialistId, serviceId: opts.serviceId ?? null, reason: opts.reason })
    .onConflictDoNothing();
}

/** Fan-out for risk-rule changes: enqueue every non-admin-decided holder. */
export async function enqueueQualificationReEvaluationsForService(
  db: Db,
  serviceId: string,
  reason: string
): Promise<number> {
  const holders = await db
    .selectDistinct({ specialistId: specialistServiceQualifications.specialistId })
    .from(specialistServiceQualifications)
    .where(
      and(
        eq(specialistServiceQualifications.serviceId, serviceId),
        inArray(specialistServiceQualifications.decisionSource, ["engine", "legacy"])
      )
    );
  if (holders.length === 0) return 0;
  await db
    .insert(qualificationReEvaluations)
    .values(holders.map((h) => ({ specialistId: h.specialistId, serviceId, reason })))
    .onConflictDoNothing();
  return holders.length;
}

function sanitizeEvaluationErrorCode(err: unknown): string {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  const raw = e?.cause?.code ?? e?.code;
  return typeof raw === "string" && /^[0-9A-Z]{5}$/.test(raw) ? raw : "EVALUATION_ERROR";
}

/**
 * Processes pending outbox rows (oldest first), one transaction per row.
 * A claim failure (DB unreachable) propagates — callers at transacting
 * gates translate it to 503; writer-side drains treat a propagated error
 * as "rows remain pending" (visible, retried later), never as success.
 */
export async function drainQualificationReEvaluations(
  db: Db,
  opts?: { limit?: number; specialistId?: string }
): Promise<{ processed: number; failed: number }> {
  const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 500);
  let processed = 0;
  let failed = 0;
  for (let i = 0; i < limit; i += 1) {
    const claimHolder: { row: { id: string; specialistId: string; serviceId: string | null; attempts: number } | null } = { row: null };
    try {
      await db.transaction(async (tx) => {
        const [row] = await tx
          .select({
            id: qualificationReEvaluations.id,
            specialistId: qualificationReEvaluations.specialistId,
            serviceId: qualificationReEvaluations.serviceId,
            attempts: qualificationReEvaluations.attempts,
          })
          .from(qualificationReEvaluations)
          .where(
            and(
              eq(qualificationReEvaluations.status, "pending"),
              opts?.specialistId ? eq(qualificationReEvaluations.specialistId, opts.specialistId) : undefined
            )
          )
          .orderBy(asc(qualificationReEvaluations.createdAt))
          .limit(1)
          .for("update", { skipLocked: true });
        if (!row) return;
        claimHolder.row = row;
        const txDb = tx as unknown as Db;
        if (row.serviceId) {
          await evaluateQualificationForSpecialist(txDb, row.specialistId, row.serviceId, { lockRow: true });
        } else {
          await evaluateEngineQualificationsForSpecialist(txDb, row.specialistId);
        }
        const now = new Date();
        await tx
          .update(qualificationReEvaluations)
          .set({ status: "done", processedAt: now, lastError: null, updatedAt: now })
          .where(eq(qualificationReEvaluations.id, row.id));
      });
      if (!claimHolder.row) break;
      processed += 1;
    } catch (err) {
      if (!claimHolder.row) throw err;
      failed += 1;
      const attempts = claimHolder.row.attempts + 1;
      await db
        .update(qualificationReEvaluations)
        .set({
          status: attempts >= 5 ? "failed" : "pending",
          attempts,
          lastError: sanitizeEvaluationErrorCode(err),
          updatedAt: new Date(),
        })
        .where(eq(qualificationReEvaluations.id, claimHolder.row.id));
    }
  }
  return { processed, failed };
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
      and exists (
        select 1 from ${specialistServices}
        where ${specialistServices.specialistId} = ${col("id")}
          and ${specialistServices.serviceId} = ${serviceIdExpr}
          and ${specialistServices.isActive}
      )
  )`;
}

/**
 * Pure-read eligibility over the PERSISTED decision (no writes). Freshness
 * is owned by evidence-change events (outbox drains) and by the explicit
 * central evaluation transacting gates run inside their writing
 * transaction — never by hidden write-on-read. Also enforces the
 * active-claim fact: an approved row for a service the specialist no
 * longer actively claims does not confer eligibility.
 */
export async function checkServiceEligibility(
  db: Db,
  opts: { specialistId: string; identityApproved: boolean; serviceId: string; now?: Date }
): Promise<ReturnType<typeof getServiceEligibility> & { risk: ServiceRiskProfile | null; claimActive: boolean }> {
  const profiles = await resolveProfilesForIds(db, [opts.serviceId]);
  const risk = profiles.get(opts.serviceId) ?? null;
  if (!risk) {
    return {
      allowed: false,
      code: "QUALIFICATION_REQUIRED",
      messageFa: "خدمت موردنظر در سامانه تعریف نشده است",
      risk: null,
      claimActive: false,
    };
  }
  const [claim] = await db
    .select({ isActive: specialistServices.isActive })
    .from(specialistServices)
    .where(
      and(
        eq(specialistServices.specialistId, opts.specialistId),
        eq(specialistServices.serviceId, opts.serviceId)
      )
    )
    .limit(1);
  const claimActive = Boolean(claim?.isActive);
  const qualification = await getQualification(db, opts.specialistId, opts.serviceId);
  // Mission 9: for license-gated services, fold the LIVE license-document
  // facts into the decision (approved + in-scope + unexpired). A stale row
  // alone must neither grant nor deny when the documents say otherwise.
  let licenseApproved = false;
  let licenseExpired = false;
  if (risk.requiresLicense) {
    const ctx = await loadQualificationEvidence(db, opts.specialistId);
    licenseExpired = ctx.licenseExpired;
    const scopes = ctx.licenseScopes;
    licenseApproved =
      ctx.effectiveDocs.some((d) => d.documentType === "license") &&
      (scopes.length === 0 || scopes.includes(risk.slug) || scopes.includes(risk.categorySlug));
  }
  const eligibility = getServiceEligibility({
    identityApproved: opts.identityApproved,
    risk,
    qualification,
    licenseApproved,
    licenseExpired,
    now: opts.now,
  });
  if (eligibility.allowed && !claimActive) {
    return {
      allowed: false,
      code: "SERVICE_NOT_ACTIVE",
      messageFa: "این خدمت در حساب شما فعال نیست — ابتدا آن را به‌عنوان خدمت اصلی فعال کنید",
      risk,
      claimActive,
    };
  }
  return { ...eligibility, risk, claimActive };
}
