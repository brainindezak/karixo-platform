// ─── PROFESSIONAL TRUST CENTER — score, tags, notifications ───────────────
// Mission 9: ONE central engine for the specialist-facing professional
// trust score (0–100). Every point comes from REAL evidence only:
//
//   identity inquiries (live api.ir Shahkar + PersonInfo)     20
//   approved profile photo                                     5
//   completed professional introduction (bio)                  5
//   approved portfolio items (up to 5 × 5)                    25
//   approved valuable documents/certificates (capped)         20
//   documented experience / references (capped)               15
//   delivery-mode / area / essential activity settings        10
//                                                              ──
//   total                                                    100
//
// Pending/rejected evidence earns NOTHING. The score is informational
// only — it never gates marketplace activity. This module is the single
// definition: pages and APIs read the persisted breakdown, never
// re-implement the arithmetic. It is deliberately separate from the
// marketplace performance score (specialist_profiles.trust_score:
// completed orders/reviews/quality), which a new specialist starts at
// zero without penalty.

import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import {
  notifications,
  serviceBookingConfigs,
  specialistOnboardingIdentity,
  specialistPersonnelPhotos,
  specialistPrivateProfiles,
  specialistPortfolio,
  specialistProfiles,
  specialistServices,
  verificationDocuments,
} from "@/db/schema";
import { isDocumentEffective } from "./documentValidity";
import { createNotification } from "@/app/api/_lib/notify";

type Db = typeof db;

export const PROFESSIONAL_TRUST_MAX = {
  identity: 20,
  profilePhoto: 5,
  introduction: 5,
  portfolio: 25,
  documents: 20,
  experience: 15,
  activitySettings: 10,
} as const;

/** Valuable professional document types and their points (before the cap). */
const DOCUMENT_POINTS: Record<string, number> = {
  license: 10,
  certificate: 10,
  education: 5,
  experience: 5,
  professional_experience: 5,
  business: 5,
};

export interface TrustComponent {
  points: number;
  max: number;
  done: boolean;
  detailFa: string;
  source: "apiir" | "admin_review" | "profile";
}

export interface ProfessionalTrustBreakdown {
  score: number;
  components: {
    identity: TrustComponent;
    profilePhoto: TrustComponent;
    introduction: TrustComponent;
    portfolio: TrustComponent;
    documents: TrustComponent;
    experience: TrustComponent;
    activitySettings: TrustComponent;
  };
  computedAt: string;
}

export type ProfileTagKey =
  | "identity_verified"
  | "profile_photo_approved"
  | "personal_photo_reviewed"
  | "portfolio_reviewed"
  | "professional_documents"
  | "valid_certificate"
  | "valid_license"
  | "documented_experience"
  | "introduction_completed"
  | "in_person_activity"
  | "remote_activity"
  | "covered_areas";

export const PROFILE_TAG_LABELS_FA: Record<ProfileTagKey, string> = {
  identity_verified: "هویت تایید شده",
  profile_photo_approved: "عکس پروفایل تایید شده",
  personal_photo_reviewed: "عکس پرسنلی بررسی شده",
  portfolio_reviewed: "نمونه‌کار بررسی‌شده دارد",
  professional_documents: "مدارک حرفه‌ای تایید شده",
  valid_certificate: "گواهینامه معتبر",
  valid_license: "مجوز قانونی معتبر",
  documented_experience: "سابقه مستند",
  introduction_completed: "معرفی حرفه‌ای کامل",
  in_person_activity: "فعالیت حضوری",
  remote_activity: "فعالیت از راه دور",
  covered_areas: "محدوده فعالیت ثبت شده",
};

export interface ProfessionalTrustEvidence {
  specialistId: string;
  userId: string;
  /** Live, unexpired Shahkar + PersonInfo success from api.ir. */
  identityVerified: boolean;
  identityLastCheckedAt: string | null;
  identityStatus: string;
  shahkarStatus: string;
  personInfoStatus: string;
  profilePhotoApproved: boolean;
  personalPhotoApproved: boolean;
  introductionCompleted: boolean;
  approvedPortfolioCount: number;
  valuableApprovedDocTypes: string[];
  hasValidCertificate: boolean;
  hasValidLicense: boolean;
  experienceYears: number;
  workHistoryCount: number;
  hasExperienceDocument: boolean;
  activitySettingsCompleted: boolean;
  deliveryModes: string[];
  hasCoveredArea: boolean;
}

export interface TrustSuggestion {
  key: string;
  kind: "identity" | "profilePhoto" | "personalPhoto" | "portfolio" | "documents" | "introduction";
  titleFa: string;
  bodyFa: string;
  href: string;
  pointsAvailable: number;
}

const TRUST_PAGE = "/specialist/trust";

/** Encouraging copy: activity is ALREADY allowed; steps only add trust. */
export function trustSuggestionsFor(ev: ProfessionalTrustEvidence): TrustSuggestion[] {
  const out: TrustSuggestion[] = [];
  if (!ev.identityVerified) {
    out.push({
      key: "identity",
      kind: "identity",
      titleFa: "استعلام هویت را تکمیل کنید",
      bodyFa: "فعالیت شما همین حالا آزاد است؛ با استعلام شاهکار و اطلاعات هویتی، برچسب «هویت تایید شده» و ۲۰ امتیاز اعتماد می‌گیرید.",
      href: `${TRUST_PAGE}#identity`,
      pointsAvailable: PROFESSIONAL_TRUST_MAX.identity,
    });
  }
  if (!ev.profilePhotoApproved) {
    out.push({
      key: "profile_photo",
      kind: "profilePhoto",
      titleFa: "عکس پروفایل بفرستید",
      bodyFa: "فعالیت شما آزاد است؛ عکس پروفایل پس از بررسی نمایش داده می‌شود و ۵ امتیاز اعتماد دارد.",
      href: `${TRUST_PAGE}#photos`,
      pointsAvailable: PROFESSIONAL_TRUST_MAX.profilePhoto,
    });
  }
  if (!ev.personalPhotoApproved) {
    out.push({
      key: "personal_photo",
      kind: "personalPhoto",
      titleFa: "عکس پرسنلی ارسال کنید",
      bodyFa: "فعالیت شما آزاد است؛ عکس پرسنلی خصوصی می‌ماند و پس از بررسی، برچسب اعتماد می‌سازد.",
      href: `${TRUST_PAGE}#photos`,
      pointsAvailable: 0,
    });
  }
  if (ev.approvedPortfolioCount === 0) {
    out.push({
      key: "portfolio",
      kind: "portfolio",
      titleFa: "نمونه‌کار اضافه کنید",
      bodyFa: "فعالیت شما آزاد است؛ هر نمونه‌کار تاییدشده ۵ امتیاز اعتماد دارد (تا ۵ نمونه).",
      href: `${TRUST_PAGE}#portfolio`,
      pointsAvailable: PROFESSIONAL_TRUST_MAX.portfolio,
    });
  }
  if (ev.valuableApprovedDocTypes.length === 0) {
    out.push({
      key: "documents",
      kind: "documents",
      titleFa: "مدارک و گواهینامه اضافه کنید",
      bodyFa: "فعالیت شما آزاد است؛ مدارک حرفه‌ای تاییدشده تا ۲۰ امتیاز اعتماد می‌سازند.",
      href: `${TRUST_PAGE}#documents`,
      pointsAvailable: PROFESSIONAL_TRUST_MAX.documents,
    });
  }
  if (!ev.introductionCompleted) {
    out.push({
      key: "introduction",
      kind: "introduction",
      titleFa: "معرفی حرفه‌ای خود را کامل کنید",
      bodyFa: "فعالیت شما آزاد است؛ یک معرفی کوتاه از تجربه و تخصصتان ۵ امتیاز اعتماد دارد.",
      href: `${TRUST_PAGE}#introduction`,
      pointsAvailable: PROFESSIONAL_TRUST_MAX.introduction,
    });
  }
  return out;
}

export function computeProfessionalTrust(ev: ProfessionalTrustEvidence): {
  breakdown: ProfessionalTrustBreakdown;
  tags: ProfileTagKey[];
  suggestions: TrustSuggestion[];
} {
  const documentsPoints = Math.min(
    PROFESSIONAL_TRUST_MAX.documents,
    [...new Set(ev.valuableApprovedDocTypes)].reduce((s, t) => s + (DOCUMENT_POINTS[t] ?? 0), 0),
  );
  const experienceBase = ev.experienceYears >= 5 ? 12 : ev.experienceYears >= 3 ? 9 : ev.experienceYears >= 1 ? 5 : 0;
  const documented = experienceBase > 0 && (ev.workHistoryCount > 0 || ev.hasExperienceDocument);
  const experiencePoints = documented
    ? Math.min(PROFESSIONAL_TRUST_MAX.experience, experienceBase + (ev.workHistoryCount > 0 ? 3 : 0))
    : 0;

  const components: ProfessionalTrustBreakdown["components"] = {
    identity: {
      points: ev.identityVerified ? PROFESSIONAL_TRUST_MAX.identity : 0,
      max: PROFESSIONAL_TRUST_MAX.identity,
      done: ev.identityVerified,
      detailFa: ev.identityVerified
        ? "استعلام شاهکار و اطلاعات هویتی با موفقیت از api.ir تایید شده است"
        : "استعلام خودکار هویت هنوز انجام نشده است",
      source: "apiir",
    },
    profilePhoto: {
      points: ev.profilePhotoApproved ? PROFESSIONAL_TRUST_MAX.profilePhoto : 0,
      max: PROFESSIONAL_TRUST_MAX.profilePhoto,
      done: ev.profilePhotoApproved,
      detailFa: ev.profilePhotoApproved
        ? "عکس پروفایل توسط تیم کاریکسو تایید و منتشر شده است"
        : "عکس پروفایل تاییدشده‌ای ثبت نشده است",
      source: "admin_review",
    },
    introduction: {
      points: ev.introductionCompleted ? PROFESSIONAL_TRUST_MAX.introduction : 0,
      max: PROFESSIONAL_TRUST_MAX.introduction,
      done: ev.introductionCompleted,
      detailFa: ev.introductionCompleted
        ? "معرفی حرفه‌ای ثبت شده است"
        : "معرفی حرفه‌ای هنوز نوشته نشده است",
      source: "profile",
    },
    portfolio: {
      points: Math.min(ev.approvedPortfolioCount, 5) * 5,
      max: PROFESSIONAL_TRUST_MAX.portfolio,
      done: ev.approvedPortfolioCount > 0,
      detailFa: `${Math.min(ev.approvedPortfolioCount, 5)} از ۵ نمونه‌کار تاییدشده`,
      source: "admin_review",
    },
    documents: {
      points: documentsPoints,
      max: PROFESSIONAL_TRUST_MAX.documents,
      done: documentsPoints > 0,
      detailFa:
        documentsPoints > 0
          ? `${[...new Set(ev.valuableApprovedDocTypes)].length} مدرک حرفه‌ای تاییدشده و معتبر`
          : "مدرک حرفه‌ای تاییدشده و معتبری ثبت نشده است",
      source: "admin_review",
    },
    experience: {
      points: experiencePoints,
      max: PROFESSIONAL_TRUST_MAX.experience,
      done: experiencePoints > 0,
      detailFa: documented
        ? `${ev.experienceYears} سال سابقه مستند`
        : "سابقه کاری مستند (سابقه + شرح تجربه یا مدرک تجربه) ثبت نشده است",
      source: "profile",
    },
    activitySettings: {
      points: ev.activitySettingsCompleted ? PROFESSIONAL_TRUST_MAX.activitySettings : 0,
      max: PROFESSIONAL_TRUST_MAX.activitySettings,
      done: ev.activitySettingsCompleted,
      detailFa: ev.activitySettingsCompleted
        ? "خدمت اصلی، حالت ارائه و تنظیمات فعالیت تکمیل شده است"
        : "تنظیمات فعالیت هنوز کامل نشده است",
      source: "profile",
    },
  };

  const score = Object.values(components).reduce((s, c) => s + c.points, 0);
  const tags: ProfileTagKey[] = [];
  if (ev.identityVerified) tags.push("identity_verified");
  if (ev.profilePhotoApproved) tags.push("profile_photo_approved");
  if (ev.personalPhotoApproved) tags.push("personal_photo_reviewed");
  if (ev.approvedPortfolioCount > 0) tags.push("portfolio_reviewed");
  if (documentsPoints > 0) tags.push("professional_documents");
  if (ev.hasValidCertificate) tags.push("valid_certificate");
  if (ev.hasValidLicense) tags.push("valid_license");
  if (experiencePoints > 0) tags.push("documented_experience");
  if (ev.introductionCompleted) tags.push("introduction_completed");
  if (ev.deliveryModes.includes("in_person") || ev.deliveryModes.includes("on_site")) tags.push("in_person_activity");
  if (ev.deliveryModes.includes("online")) tags.push("remote_activity");
  if (ev.hasCoveredArea) tags.push("covered_areas");

  return {
    breakdown: { score, components, computedAt: new Date().toISOString() },
    tags,
    suggestions: trustSuggestionsFor(ev),
  };
}

export async function loadProfessionalTrustEvidence(
  db: Db,
  specialistId: string,
): Promise<ProfessionalTrustEvidence | null> {
  const [profile] = await db
    .select({
      id: specialistProfiles.id,
      userId: specialistProfiles.userId,
      bio: specialistProfiles.bio,
      experienceYears: specialistProfiles.experienceYears,
      workHistory: specialistProfiles.workHistory,
      provinceId: specialistProfiles.provinceId,
      cityId: specialistProfiles.cityId,
    })
    .from(specialistProfiles)
    .where(eq(specialistProfiles.id, specialistId))
    .limit(1);
  if (!profile) return null;

  const now = new Date();
  const [identity, profilePhoto, personalPhoto, portfolioCount, docRows, configs] = await Promise.all([
    db.select().from(specialistOnboardingIdentity)
      .where(eq(specialistOnboardingIdentity.specialistId, specialistId)).limit(1),
    db.select({ status: specialistPersonnelPhotos.status })
      .from(specialistPersonnelPhotos)
      .where(and(eq(specialistPersonnelPhotos.specialistId, specialistId), eq(specialistPersonnelPhotos.photoKind, "profile")))
      .orderBy(desc(specialistPersonnelPhotos.submittedAt), desc(specialistPersonnelPhotos.id)).limit(1),
    db.select({ status: specialistPersonnelPhotos.status })
      .from(specialistPersonnelPhotos)
      .where(and(eq(specialistPersonnelPhotos.specialistId, specialistId), eq(specialistPersonnelPhotos.photoKind, "personal")))
      .orderBy(desc(specialistPersonnelPhotos.submittedAt), desc(specialistPersonnelPhotos.id)).limit(1),
    db.select({ value: sql<number>`count(*)::int` }).from(specialistPortfolio)
      .where(and(eq(specialistPortfolio.specialistId, specialistId), eq(specialistPortfolio.reviewStatus, "approved"))),
    db.select({
      documentType: verificationDocuments.documentType,
      status: verificationDocuments.status,
      expiresAt: verificationDocuments.expiresAt,
    }).from(verificationDocuments).where(eq(verificationDocuments.specialistId, specialistId)),
    db.select({ deliveryModes: serviceBookingConfigs.deliveryModes, isActive: serviceBookingConfigs.isActive })
      .from(serviceBookingConfigs)
      .where(eq(serviceBookingConfigs.specialistId, specialistId)),
  ]);

  const idRow = identity[0];
  const identityVerified = Boolean(
    idRow &&
    idRow.status === "verified" &&
    idRow.shahkarStatus === "verified" &&
    idRow.personInfoStatus === "verified" &&
    idRow.providerSource === "apiir-live" &&
    idRow.providerCaseId &&
    idRow.verifiedAt &&
    idRow.expiresAt &&
    new Date(idRow.expiresAt) > now,
  );

  const effective = docRows.filter((d) => isDocumentEffective({ status: d.status, expiresAt: d.expiresAt }));
  const valuable = [...new Set(effective.map((d) => d.documentType).filter((t) => DOCUMENT_POINTS[t] !== undefined))];

  const activeModes = configs.filter((c) => c.isActive).flatMap((c) => c.deliveryModes ?? []);
  const [claim] = await db.select({ isActive: specialistServices.isActive })
    .from(specialistServices)
    .where(eq(specialistServices.specialistId, specialistId)).limit(1);

  return {
    specialistId,
    userId: profile.userId,
    identityVerified,
    identityLastCheckedAt: idRow?.lastAttemptAt ? new Date(idRow.lastAttemptAt).toISOString() : null,
    identityStatus: idRow?.status ?? "not_started",
    shahkarStatus: idRow?.shahkarStatus ?? "not_started",
    personInfoStatus: idRow?.personInfoStatus ?? "not_started",
    profilePhotoApproved: profilePhoto[0]?.status === "approved",
    personalPhotoApproved: personalPhoto[0]?.status === "approved",
    introductionCompleted: Boolean(profile.bio && profile.bio.trim().length > 0),
    approvedPortfolioCount: Number(portfolioCount[0]?.value ?? 0),
    valuableApprovedDocTypes: valuable,
    hasValidCertificate: effective.some((d) => d.documentType === "certificate"),
    hasValidLicense: effective.some((d) => d.documentType === "license"),
    experienceYears: Number(profile.experienceYears ?? 0),
    workHistoryCount: Array.isArray(profile.workHistory) ? profile.workHistory.length : 0,
    hasExperienceDocument: effective.some((d) => d.documentType === "experience" || d.documentType === "professional_experience"),
    activitySettingsCompleted: Boolean(claim?.isActive) && configs.some((c) => c.isActive && (c.deliveryModes?.length ?? 0) > 0),
    deliveryModes: [...new Set(activeModes)],
    hasCoveredArea: Boolean(profile.provinceId || profile.cityId),
  };
}

// ─── Notifications (idempotent, status-aware) ───────────────────────────────

function trustKey(scope: string, key: string): string {
  return `trust:${scope}:${key}`;
}

/** Find an unread notification carrying this trust dedupe key. */
async function findUnreadTrustNotification(userId: string, key: string) {
  const [row] = await db.select({ id: notifications.id }).from(notifications)
    .where(and(
      eq(notifications.userId, userId),
      eq(notifications.isRead, false),
      sql`${notifications.metadata}->>'trustKey' = ${key}`,
    )).limit(1);
  return row ?? null;
}

async function createTrustNotification(input: {
  userId: string;
  key: string;
  type: "info" | "success" | "verification";
  title: string;
  body: string;
  link: string;
  kind: string;
}): Promise<void> {
  if (await findUnreadTrustNotification(input.userId, input.key)) return;
  await runWithRlsUserIdentity({ kind: "user", subject: input.userId }, async () => {
    await createNotification({
      userId: input.userId,
      actorUserId: input.userId,
      operation: "trust_event",
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
      metadata: { trustKey: input.key, kind: input.kind, source: "professional_trust" },
    });
  });
}

async function resolveTrustNotification(userId: string, key: string): Promise<void> {
  await db.update(notifications)
    .set({ isRead: true, readAt: sql`coalesce(${notifications.readAt}, now())` })
    .where(and(
      eq(notifications.userId, userId),
      eq(notifications.isRead, false),
      sql`${notifications.metadata}->>'trustKey' = ${key}`,
    ));
}

/**
 * Sync suggestion notifications with reality: create encouraging,
 * deep-linked unread notifications for incomplete optional steps and
 * auto-resolve them once the step is really complete. Idempotent.
 */
export async function syncTrustNotifications(
  userId: string,
  suggestions: TrustSuggestion[],
): Promise<void> {
  const activeKeys = new Set(suggestions.map((s) => trustKey("suggestion", s.key)));
  for (const s of suggestions) {
    await createTrustNotification({
      userId,
      key: trustKey("suggestion", s.key),
      type: "info",
      title: s.titleFa,
      body: s.bodyFa,
      link: s.href,
      kind: "trust_suggestion",
    }).catch(() => undefined);
  }
  const stale = await db.select({ metadata: notifications.metadata }).from(notifications)
    .where(and(
      eq(notifications.userId, userId),
      eq(notifications.isRead, false),
      sql`${notifications.metadata}->>'source' = 'professional_trust'`,
      sql`${notifications.metadata}->>'kind' = 'trust_suggestion'`,
    ));
  for (const row of stale) {
    const key = (row.metadata as Record<string, unknown> | null)?.trustKey;
    if (typeof key === "string" && !activeKeys.has(key)) {
      await resolveTrustNotification(userId, key).catch(() => undefined);
    }
  }
}

/** Correction notice after a human-review rejection (dedupe per entity). */
export async function notifyTrustRejection(input: {
  userId: string;
  kind: string;
  entityId: string;
  titleFa: string;
  bodyFa: string;
  link: string;
}): Promise<void> {
  await createTrustNotification({
    userId: input.userId,
    key: trustKey("rejected", `${input.kind}:${input.entityId}`),
    type: "verification",
    title: input.titleFa,
    body: input.bodyFa,
    link: input.link,
    kind: "trust_rejection",
  }).catch(() => undefined);
}

/** Retry notice after a TECHNICAL api.ir failure (once per day per user). */
export async function notifyTrustTechnicalFailure(input: {
  userId: string;
  inquiry: "shahkar" | "personinfo";
}): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  await createTrustNotification({
    userId: input.userId,
    key: trustKey("retry", `identity:${input.inquiry}:${day}`),
    type: "info",
    title: "استعلام هویت انجام نشد؛ کمی بعد دوباره تلاش کنید",
    body: "مشکلی فنی در ارتباط با سرویس استعلام پیش آمد و این موضوع ربطی به هویت شما ندارد. فعالیتتان آزاد است و می‌توانید هر وقت خواستید استعلام را دوباره انجام دهید.",
    link: `${TRUST_PAGE}#identity`,
    kind: "trust_retry",
  }).catch(() => undefined);
}

// ─── Recompute + persist ────────────────────────────────────────────────────

export interface ProfessionalTrustResult {
  score: number;
  breakdown: ProfessionalTrustBreakdown;
  tags: ProfileTagKey[];
  suggestions: TrustSuggestion[];
  evidence: ProfessionalTrustEvidence;
}

/**
 * The ONE recompute entry point. Loads real evidence, computes the score,
 * persists it with its breakdown, syncs notifications, and returns the
 * display model. Called after every evidence transition (approval,
 * rejection, deletion, expiry-aware reads) — never implemented per page.
 */
export async function recomputeProfessionalTrust(
  specialistId: string,
  opts?: { db?: Db; syncNotifications?: boolean },
): Promise<ProfessionalTrustResult | null> {
  const conn = opts?.db ?? db;
  const ev = await loadProfessionalTrustEvidence(conn, specialistId);
  if (!ev) return null;
  const { breakdown, tags, suggestions } = computeProfessionalTrust(ev);

  await conn.insert(specialistPrivateProfiles)
    .values({
      specialistId,
      professionalTrustScore: breakdown.score,
      professionalTrustBreakdown: breakdown as unknown as Record<string, unknown>,
      professionalTrustUpdatedAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: specialistPrivateProfiles.specialistId,
      set: {
        professionalTrustScore: breakdown.score,
        professionalTrustBreakdown: breakdown as unknown as Record<string, unknown>,
        professionalTrustUpdatedAt: new Date(),
        updatedAt: new Date(),
      },
    });

  if (opts?.syncNotifications !== false) {
    await syncTrustNotifications(ev.userId, suggestions).catch(() => undefined);
  }
  return { score: breakdown.score, breakdown, tags, suggestions, evidence: ev };
}

/** Owner user id for a specialist profile (notification recipient). */
export async function specialistOwnerUserId(specialistId: string): Promise<string | null> {
  const [row] = await db.select({ userId: specialistProfiles.userId })
    .from(specialistProfiles).where(eq(specialistProfiles.id, specialistId)).limit(1);
  return row?.userId ?? null;
}

/**
 * Recompute under the specialist's OWN RLS identity so owner-bound reads
 * and notification inserts work identically from specialist requests,
 * admin reviews and background drains. Best-effort: never throws.
 */
export async function recomputeProfessionalTrustForOwner(
  specialistId: string,
): Promise<ProfessionalTrustResult | null> {
  try {
    const userId = await specialistOwnerUserId(specialistId);
    if (!userId) return null;
    return await runWithRlsUserIdentity({ kind: "user", subject: userId }, () =>
      recomputeProfessionalTrust(specialistId),
    );
  } catch {
    return null;
  }
}
