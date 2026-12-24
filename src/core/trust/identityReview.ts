// ─── IDENTITY REVIEW OUTCOME — the ONLY writer of identity state ───────────
// Approving or rejecting a verification document has FIVE consequences, and
// they must all land together or the platform drifts:
//
//   1. `specialist_profiles.verification_status`  (the identity gate)
//   2. `specialist_profiles.verification_level`   (read by the trust engine,
//                                                 weight 15/100)
//   3. `verification_events`                      (the audit trail)
//   4. `specialist_private_profiles.profile_completion_score` (the "verification"
//                                                 completion item just changed)
//   5. central engine re-evaluation of recomputable qualification rows
//                                                 auto-promote once identity is
//                                                 approved)
//
// There were TWO admin endpoints doing this, and they did not agree:
//
//   • `admin/specialists/[id]/documents/[docId]/review` (the one the admin UI
//     actually calls) wrote 1 and 5 only — no audit row, and it NEVER wrote
//     `verification_level`, so a specialist approved through the canonical UI
//     stayed `BASIC` forever and had their trust score (and therefore the
//     booking ladder) permanently suppressed.
//   • `admin/verification/review` (legacy) wrote 1, 2, 3 and 5, using its own
//     level rule.
//
// This module is now the single implementation; both routes call it. Adding a
// third review surface means calling this function, not re-deriving the rules.

import { desc, eq, sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import {
  specialistOnboardingIdentity,
  specialistProfiles,
  verificationDocuments,
  verificationEvents,
} from "@/db/schema";
import { deriveIdentityLevel, isIdentityApproved } from "./qualification";
import { latestEffectiveByType } from "./documentValidity";
import { IDENTITY_REQUIRED_DOCUMENT_TYPES } from "./identityStatus";
import { evaluateEngineQualificationsForSpecialist } from "./qualification-db";
import { refreshProfileCompletionScoreInTransaction } from "@/core/specialist/profileCompletion-db";
import { setRlsUserIdentity } from "@/db/rls-identity";
import { signedProfileTxCall } from "@/services/profile/signed-profile-db";
import type { db as rootDb } from "@/db";

type Db = PgDatabase<any, any, any>;
type DatabaseTx = Parameters<Parameters<typeof rootDb.transaction>[0]>[0];

/**
 * Re-exported so review routes and tests import it from the review writer.
 * The definition lives in the dependency-free `./identityStatus` leaf so the
 * seed and client UI can share it without importing the DB layer.
 */
export { IDENTITY_REQUIRED_DOCUMENT_TYPES };

/** The `verification_level` enum values this module may write. */
export type IdentityVerificationLevel =
  | "BASIC"
  | "VERIFIED"
  | "PROFESSIONALLY_VERIFIED";

/**
 * `deriveIdentityLevel()` (basic/verified/professional) is the single identity
 * ladder; the DB column is a derived cache of it. `TRUSTED` is deliberately NOT
 * reachable from a document review — it is a trust-engine tier, not an identity
 * tier, and letting a reviewer grant it would be a privilege escalation.
 */
const LEVEL_TO_DB: Record<"basic" | "verified" | "professional", IdentityVerificationLevel> = {
  basic: "BASIC",
  verified: "VERIFIED",
  professional: "PROFESSIONALLY_VERIFIED",
};

/** Persian audit-trail reason per recomputed identity status. */
const IDENTITY_STATUS_REASON_FA: Record<IdentityReviewStatus, string> = {
  approved: "تایید شد",
  rejected: "رد شد",
  pending: "در انتظار تکمیل مدارک",
};

export interface IdentityReviewActor {
  id: string;
  role: string | null | undefined;
}

/** Optional context about the document that triggered the recompute. */
export interface IdentityReviewEventContext {
  documentId?: string | null;
  documentType?: string | null;
  fromDocumentStatus?: string | null;
  toDocumentStatus?: string | null;
  reason?: string | null;
}

/**
 * The identity status this writer persists. Always the canonical spelling —
 * `"approved"`, never the legacy `"verified"` — so reads accept both spellings
 * while writes converge on one.
 */
export type IdentityReviewStatus = "approved" | "rejected" | "pending";

/**
 * Decide the persisted identity status for one document review.
 *
 * The legacy rule derives the status purely from the identity documents:
 * both approved → approved, any required document rejected → rejected,
 * otherwise pending. That rule is correct ONLY for specialists whose
 * identity came from those documents.
 *
 * A specialist whose identity was completed through the live inquiries
 * (Shahkar + PersonInfo, `apiir-live` evidence in
 * `specialist_onboarding_identity`) holds the strongest identity proof the
 * platform has. A later document review — including a review of an old
 * pending upload, or of an unrelated professional document — must NEVER
 * recompute that approval away to pending/rejected: the two paths would
 * contradict each other on the same account. So when live evidence exists
 * and the profile is currently approved, approval is preserved verbatim.
 * An explicit non-approved current status (e.g. an admin suspension) is
 * still respected — preservation only refuses to DOWNGRADE an approval.
 */
export function resolveIdentityReviewStatus(input: {
  requiredDocumentsApproved: boolean;
  anyRequiredDocumentRejected: boolean;
  liveIdentityEverVerified: boolean;
  currentStatus: string | null | undefined;
}): IdentityReviewStatus {
  if (input.liveIdentityEverVerified && isIdentityApproved(input.currentStatus)) {
    return "approved";
  }
  if (input.requiredDocumentsApproved) return "approved";
  if (input.anyRequiredDocumentRejected) return "rejected";
  return "pending";
}

export interface IdentityReviewOutcome {
  specialistId: string;
  verificationStatus: IdentityReviewStatus;
  previousVerificationStatus: string | null;
  verificationLevel: IdentityVerificationLevel;
  previousVerificationLevel: string | null;
  identityApproved: boolean;
  requiredApproved: boolean;
  approvedDocumentCount: number;
  /** document_type → status, for every document the specialist has uploaded. */
  documentsByType: Record<string, string>;
  /** Persisted completion score after the review (null if the profile vanished). */
  profileCompletionScore: number | null;
  qualificationsReconciled: boolean;
}

/**
 * Recomputes and persists EVERY consequence of an identity-document review.
 *
 * Idempotent: calling it twice with the same document state writes the same
 * values (and a second audit row, which is correct — reviews are events).
 * Returns `null` when the specialist profile does not exist.
 */
export async function applyIdentityReviewOutcome(
  db: Db,
  specialistId: string,
  actor: IdentityReviewActor,
  event?: IdentityReviewEventContext
): Promise<IdentityReviewOutcome | null> {
  return db.transaction((tx) =>
    applyIdentityReviewOutcomeInTransaction(tx as unknown as DatabaseTx, specialistId, actor, event)
  );
}

/**
 * Transaction-scoped variant: the caller owns the transaction boundary so the
 * document decision and every derived consequence commit or roll back
 * together. The caller must have bound the acting staff identity on `tx`.
 */
export async function applyIdentityReviewOutcomeInTransaction(
  tx: DatabaseTx,
  specialistId: string,
  actor: IdentityReviewActor,
  event?: IdentityReviewEventContext
): Promise<IdentityReviewOutcome | null> {
  // Bind the acting reviewer before any RLS-protected read. Callers normally
  // run inside `withStaffAccess`, but direct/service callers must not depend on
  // ambient identity surviving into this transaction.
  await setRlsUserIdentity(tx, { kind: "user", subject: actor.id });

  const [profile] = await tx
    .select({
      verificationStatus: specialistProfiles.verificationStatus,
      verificationLevel: specialistProfiles.verificationLevel,
    })
    .from(specialistProfiles)
    .where(eq(specialistProfiles.id, specialistId))
    .limit(1);
  if (!profile) return null;

  // Live-inquiry evidence (Shahkar + PersonInfo) is the strongest identity
  // proof on the account. Read it under the reviewer's RLS identity (the
  // 0121 policy grants `admin.specialists.verify` holders this SELECT) so a
  // document review can never recompute a live approval away — see
  // `resolveIdentityReviewStatus`. Expiry is deliberately ignored, matching
  // `identityEverVerified` in onboarding-facts: once the inquiries have
  // succeeded, the identity they proved does not lapse back into the legacy
  // document flow.
  const [liveIdentity] = await tx
    .select({
      status: specialistOnboardingIdentity.status,
      shahkarStatus: specialistOnboardingIdentity.shahkarStatus,
      personInfoStatus: specialistOnboardingIdentity.personInfoStatus,
      providerSource: specialistOnboardingIdentity.providerSource,
      providerCaseId: specialistOnboardingIdentity.providerCaseId,
      verifiedAt: specialistOnboardingIdentity.verifiedAt,
    })
    .from(specialistOnboardingIdentity)
    .where(eq(specialistOnboardingIdentity.specialistId, specialistId))
    .limit(1);
  const liveIdentityEverVerified = Boolean(liveIdentity) &&
    liveIdentity?.status === "verified" &&
    liveIdentity.shahkarStatus === "verified" &&
    liveIdentity.personInfoStatus === "verified" &&
    liveIdentity.providerSource === "apiir-live" &&
    Boolean(liveIdentity.providerCaseId) &&
    Boolean(liveIdentity.verifiedAt);
  const liveIdentityPreserved = liveIdentityEverVerified &&
    isIdentityApproved(profile.verificationStatus);

  const docRows = await tx
    .select({
      documentType: verificationDocuments.documentType,
      status: verificationDocuments.status,
      submittedAt: verificationDocuments.submittedAt,
      createdAt: verificationDocuments.createdAt,
      expiresAt: verificationDocuments.expiresAt,
    })
    .from(verificationDocuments)
    .where(eq(verificationDocuments.specialistId, specialistId))
    .orderBy(desc(verificationDocuments.submittedAt), desc(verificationDocuments.createdAt));

  // Latest EFFECTIVE status wins per type: a re-upload replaces the prior
  // submission, and an approved-but-expired document no longer counts as a
  // usable approval (history is preserved — rows are never rewritten).
  const statusByType = new Map<string, string>(Object.entries(latestEffectiveByType(docRows)));
  const docApproved = (type: string) => statusByType.get(type) === "approved";

  const requiredApproved = IDENTITY_REQUIRED_DOCUMENT_TYPES.every((t) => docApproved(t));
  const anyRequiredRejected = IDENTITY_REQUIRED_DOCUMENT_TYPES.some(
    (t) => statusByType.get(t) === "rejected"
  );
  const verificationStatus: IdentityReviewStatus = resolveIdentityReviewStatus({
    requiredDocumentsApproved: requiredApproved,
    anyRequiredDocumentRejected: anyRequiredRejected,
    liveIdentityEverVerified,
    currentStatus: profile.verificationStatus,
  });

  // Level comes from the SAME derivation the profile/verification UI shows, so
  // the badge a specialist sees and the number the trust engine reads can never
  // disagree. (The legacy endpoint used "≥3 approved docs of any type", which
  // could grant PROFESSIONALLY_VERIFIED without a license or certificate.)
  const identityLevel = deriveIdentityLevel({
    verificationStatus,
    nationalCardApproved: docApproved("national_card"),
    selfieApproved: docApproved("selfie"),
    licenseOrCertificateApproved: docApproved("license") || docApproved("certificate"),
  });
  const computedLevel = LEVEL_TO_DB[identityLevel.level];
  // Status preservation extends to level: a document review must not strip
  // the level a live-verified identity already holds. This writer only ever
  // writes the three document-derived levels in LEVEL_TO_DB; a HIGHER tier
  // the trust engine already granted (anything outside that writable set)
  // is preserved verbatim while an approval is preserved — never granted
  // here, and never revoked by an unrelated document review either.
  const LEVEL_RANK: Record<string, number> = {
    BASIC: 1,
    VERIFIED: 2,
    PROFESSIONALLY_VERIFIED: 3,
  };
  let verificationLevel: IdentityVerificationLevel = computedLevel;
  if (liveIdentityPreserved) {
    const existingLevel = profile.verificationLevel as string | null;
    if (existingLevel && LEVEL_RANK[existingLevel] === undefined) {
      verificationLevel = existingLevel as IdentityVerificationLevel;
    } else if (
      existingLevel &&
      LEVEL_RANK[existingLevel]! > LEVEL_RANK[computedLevel]!
    ) {
      verificationLevel = existingLevel as IdentityVerificationLevel;
    }
  }

  const approvedDocumentCount = [...statusByType.values()].filter((s) => s === "approved").length;
  const now = new Date();

  const lastVerificationAt = requiredApproved ? now : null;
  await signedProfileTxCall(
    tx,
    (xid, nonce) => `karixo.profile.identity.review.v1|${xid}|${nonce}|${specialistId}|${verificationStatus}|${verificationLevel}|${lastVerificationAt?.getTime() ?? ""}`,
    (xid, nonce, signature) => sql`SELECT public.karixo_profile_apply_identity_review(
      ${specialistId},${verificationStatus},${verificationLevel},${lastVerificationAt},${xid}::bigint,${nonce}::uuid,${signature})`,
  );

  // Audit trail — written by EVERY review path now, including the canonical
  // admin document review, which previously persisted no event at all.
  await tx.insert(verificationEvents).values({
    specialistId,
    actorId: actor.id,
    actorRole: actor.role ?? null,
    fromStatus: (profile.verificationStatus ?? null) as never,
    toStatus: verificationStatus as never,
    fromLevel: (profile.verificationLevel ?? null) as never,
    toLevel: verificationLevel as never,
    reason: event?.reason ?? IDENTITY_STATUS_REASON_FA[verificationStatus],
    metadata: {
      source: "applyIdentityReviewOutcome",
      documentId: event?.documentId ?? null,
      documentType: event?.documentType ?? null,
      fromDocumentStatus: event?.fromDocumentStatus ?? null,
      toDocumentStatus: event?.toDocumentStatus ?? null,
      requiredDocuments: [...IDENTITY_REQUIRED_DOCUMENT_TYPES],
      approvedDocumentCount,
    },
  } as never);

  // Identity ≠ qualification, but every DOCUMENT review changes the
  // evidence base: when identity is approved, re-determine all ENGINE rows
  // through the central evaluator in this same transaction (fingerprint
  // no-ops keep unchanged rows untouched). Admin-decided rows are never
  // modified. Runs on every review so a newly approved license/certificate
  // takes effect immediately, not only at identity-transition time.
  let qualificationsReconciled = false;
  if (isIdentityApproved(verificationStatus)) {
    const evaluated = await evaluateEngineQualificationsForSpecialist(
      tx as unknown as Parameters<typeof evaluateEngineQualificationsForSpecialist>[0],
      specialistId
    );
    qualificationsReconciled = evaluated.changed > 0;
  }

  // The "verification" completion item just changed → recompute and persist the
  // score the booking ladder reads (H-4). Runs in the SAME transaction.
  const profileCompletionScore = await refreshProfileCompletionScoreInTransaction(tx, specialistId);

  return {
    specialistId,
    verificationStatus,
    previousVerificationStatus: profile.verificationStatus ?? null,
    verificationLevel,
    previousVerificationLevel: profile.verificationLevel ?? null,
    identityApproved: isIdentityApproved(verificationStatus),
    requiredApproved,
    approvedDocumentCount,
    documentsByType: Object.fromEntries(statusByType),
    profileCompletionScore,
    qualificationsReconciled,
  };
}
