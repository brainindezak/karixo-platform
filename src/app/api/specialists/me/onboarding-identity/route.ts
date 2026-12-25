import { eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDate, getMonth, getYear, newDate } from "date-fns-jalali";
import { db } from "@/db";
import { withRlsUserTransaction } from "@/db/rls-identity";
import { withCallerUser } from "@/app/api/_lib/slice";
import { getSpecialistContext } from "@/app/api/_lib/specialist";
import { enforceRateLimit } from "@/app/api/_lib/rate-limit";
import { readChatJson } from "@/app/api/_lib/chat-access";
import { logActivity } from "@/app/api/_lib/activity";
import {
  specialistOnboardingIdentity,
  specialistProfiles,
  users,
} from "@/db/schema";
import {
  canonicalBirthDate,
  canonicalMobile,
  canonicalNationalCode,
  providerFailureKind,
  type Evidence,
  type ProviderFailureKind,
} from "@/core/identity/domain";
import {
  apiIrOnboardingConfig,
  fetchOnboardingPersonInfo,
  verifyOnboardingShahkar,
} from "@/services/identity/apiir";
import { signedProfileTxCall } from "@/services/profile/signed-profile-db";
import { safeDbErrorDetail } from "@/core/observability/error-code";
import { reconcileQualificationsOnIdentityApproval } from "@/core/trust/qualification-db";
import { recomputeProfessionalTrustForOwner, notifyTrustTechnicalFailure, notifyTrustIdentityMismatch } from "@/core/trust/professionalTrust";
import { refreshProfileCompletionScoreInTransaction } from "@/core/specialist/profileCompletion-db";

// ─── SPECIALIST ONBOARDING IDENTITY (integrated registration flow) ───────────
// GET  → owner-only step state (locked mobile / national code / birth date,
//        per-inquiry statuses, inquiry-derived names). Never returns the raw
//        national code — only a masked form for the read-only step-2 display.
// POST {action:"shahkar"}    → step 1: Shahkar mobile <-> national-code match
//        via api.ir. The mobile is ALWAYS the registration phone (never from
//        the client). On success the national code + birth date become locked.
// POST {action:"personinfo"} → step 2: PersonInfo via api.ir using the LOCKED
//        national code / birth date. On success the official first/last name
//        from the inquiry becomes the account's non-editable legal name and
//        the specialist panel activates (verification_status='approved').
//
// The personnel photo is NOT part of this route: it never blocks activation.
// All persistence goes through the signed RPC from migration 0122, which
// enforces owner binding + immutability in the database itself.
//
// Access boundary (migration 0080): karixo_runtime / karixo_backend_api have
// NO column SELECT grant on specialist_private_profiles.national_code /
// birth_date, by design. This route therefore never selects those columns
// directly (that raises SQLSTATE 42501); the caller's own locked values are
// read only through the signed, owner-bound RPC from migration 0123.

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const EVIDENCE_VALIDITY_MS = 365 * 24 * 60 * 60 * 1000;
const shahkarSchema = z.strictObject({
  action: z.literal("shahkar"),
  nationalCode: z.string().min(1).max(32),
  birthDate: z.string().min(1).max(32),
});
const personInfoSchema = z.strictObject({ action: z.literal("personinfo") });
const error = (code: string, message: string, status: number, data?: unknown) =>
  NextResponse.json({ success: false, error: code, message, ...(data ? { data } : {}) }, { status, headers: PRIVATE_HEADERS });

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type SpecialistContext = NonNullable<Awaited<ReturnType<typeof getSpecialistContext>>>;
type SpecialistAuth = { ctx: SpecialistContext; userId: string };

function withSpecialist<T>(req: NextRequest, work: (auth: SpecialistAuth) => Promise<T>) {
  return withCallerUser(req, async ({ callerUser }) => {
    if (callerUser.user.role !== "specialist") return error("FORBIDDEN", "این مسیر مخصوص متخصصین است", 403);
    const ctx = await getSpecialistContext(callerUser);
    if (!ctx) return error("NOT_FOUND", "پروفایل متخصص یافت نشد", 404);
    return work({ ctx, userId: callerUser.user.id });
  });
}

function jalaliToDate(jalali: string): Date {
  const [y, m, d] = jalali.split("/").map(Number);
  return newDate(y, m - 1, d);
}
function formatJalali(date: Date): string {
  return `${getYear(date)}/${getMonth(date) + 1}/${getDate(date)}`;
}
function maskNationalCode(code: string): string {
  return `${code.slice(0, 3)}••••${code.slice(-4)}`;
}

interface EvidenceRow {
  status: string;
  shahkarStatus: string;
  personInfoStatus: string;
  providerSource: string;
  providerCaseId: string | null;
  reasonCode: string | null;
  verifiedAt: Date | null;
  expiresAt: Date | null;
}
function isFullyVerified(ev: EvidenceRow | undefined | null, now = Date.now()): boolean {
  return !!ev && ev.status === "verified" && ev.shahkarStatus === "verified" && ev.personInfoStatus === "verified" &&
    ev.providerSource === "apiir-live" && Boolean(ev.providerCaseId) &&
    ev.verifiedAt instanceof Date && ev.expiresAt instanceof Date && ev.expiresAt.getTime() > now;
}
function isEverVerified(ev: EvidenceRow | undefined | null): boolean {
  return !!ev && ev.status === "verified" && ev.shahkarStatus === "verified" && ev.personInfoStatus === "verified" &&
    ev.providerSource === "apiir-live" && Boolean(ev.providerCaseId) && ev.verifiedAt instanceof Date;
}

/**
 * The locked national code / birth date are readable ONLY through the signed
 * owner-bound RPC (migration 0123): generic runtime/backend roles hold no
 * SELECT grant on those columns (0080), so a direct Drizzle select raises
 * SQLSTATE 42501. The RPC re-checks signature + specialist<->user binding +
 * RLS audience, so a specialist can only ever receive their own values.
 */
async function readLockedIdentity(
  tx: Tx,
  userId: string,
  specialistId: string,
): Promise<{ nationalCode: string | null; birthDate: Date | null }> {
  const result = await signedProfileTxCall<{ rows: Array<{ national_code: string | null; birth_date: Date | string | null }> }>(
    tx,
    (xid, nonce) => `karixo.specialist.onboarding.identity.read.v1|${xid}|${nonce}|${specialistId}|${userId}`,
    (xid, nonce, signature) => sql`SELECT national_code, birth_date FROM public.karixo_specialist_onboarding_read_identity(
      ${specialistId}, ${userId}, ${xid}::bigint, ${nonce}::uuid, ${signature})`,
  );
  const row = result.rows[0];
  return {
    nationalCode: row?.national_code ?? null,
    birthDate: row?.birth_date ? new Date(row.birth_date) : null,
  };
}

function buildIdentityState(parts: {
  user: { phone: string | null; firstName: string | null; lastName: string | null } | undefined;
  priv: { nationalCode: string | null; birthDate: Date | null };
  ev: EvidenceRow | undefined;
  lockedReadable: boolean;
}) {
  const { user, priv, ev, lockedReadable } = parts;
  const provider = apiIrOnboardingConfig();
  const verified = isFullyVerified(ev);
  const everVerified = isEverVerified(ev);
  return {
    mobile: user?.phone ?? null,
    nationalCodeMasked: priv.nationalCode ? maskNationalCode(priv.nationalCode) : null,
    nationalCodeLast4: priv.nationalCode ? priv.nationalCode.slice(-4) : null,
    birthDate: priv.birthDate ? formatJalali(priv.birthDate) : null,
    status: ev?.status ?? "not_started",
    shahkarStatus: ev?.shahkarStatus ?? "not_started",
    personInfoStatus: ev?.personInfoStatus ?? "not_started",
    reasonCode: ev?.reasonCode ?? null,
    identityVerified: verified,
    identityEverVerified: everVerified,
    namesLocked: everVerified,
    firstName: user?.firstName ?? null,
    lastName: user?.lastName ?? null,
    verifiedAt: ev?.verifiedAt instanceof Date ? ev.verifiedAt.toISOString() : null,
    expiresAt: ev?.expiresAt instanceof Date ? ev.expiresAt.toISOString() : null,
    // False only on the degraded GET path (signed read unavailable): the two
    // locked display fields are then null instead of wrong, and the UI marks
    // the display incomplete. POST paths never degrade — they fail closed.
    lockedIdentityReadable: lockedReadable,
    providerConfigured: { shahkar: provider.shahkar, personInfo: provider.personInfo },
  };
}

async function readIdentityState(tx: Tx, userId: string, specialistId: string) {
  const [user] = await tx.select({
    phone: users.phone,
    firstName: users.firstName,
    lastName: users.lastName,
  }).from(users).where(eq(users.id, userId)).limit(1);
  const priv = await readLockedIdentity(tx, userId, specialistId);
  const [ev] = await tx.select({
    status: specialistOnboardingIdentity.status,
    shahkarStatus: specialistOnboardingIdentity.shahkarStatus,
    personInfoStatus: specialistOnboardingIdentity.personInfoStatus,
    providerSource: specialistOnboardingIdentity.providerSource,
    providerCaseId: specialistOnboardingIdentity.providerCaseId,
    reasonCode: specialistOnboardingIdentity.reasonCode,
    verifiedAt: specialistOnboardingIdentity.verifiedAt,
    expiresAt: specialistOnboardingIdentity.expiresAt,
  }).from(specialistOnboardingIdentity).where(eq(specialistOnboardingIdentity.specialistId, specialistId)).limit(1);
  return buildIdentityState({ user, priv, ev, lockedReadable: true });
}

interface RecordArgs {
  specialistId: string;
  userId: string;
  nationalCode: string | null;
  birthDate: Date | null;
  status: string;
  shahkarStatus: string;
  personInfoStatus: string;
  providerSource: string;
  providerCaseId: string | null;
  reasonCode: string | null;
  verifiedAt: Date | null;
  expiresAt: Date | null;
  firstName: string | null;
  lastName: string | null;
}

function recordPayload(xid: string, nonce: string, a: RecordArgs): string {
  const ms = (d: Date | null) => (d ? String(d.getTime()) : "");
  return [
    "karixo.specialist.onboarding.identity.v1", xid, nonce, a.specialistId, a.userId,
    a.nationalCode ?? "", ms(a.birthDate), a.status, a.shahkarStatus, a.personInfoStatus,
    a.providerSource, a.providerCaseId ?? "", a.reasonCode ?? "", ms(a.verifiedAt), ms(a.expiresAt),
    a.firstName ?? "", a.lastName ?? "",
  ].join("|");
}

async function recordIdentity(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], a: RecordArgs): Promise<void> {
  const applied = await signedProfileTxCall<{ rows: Array<{ applied: boolean }> }>(
    tx,
    (xid, nonce) => recordPayload(xid, nonce, a),
    (xid, nonce, signature) => sql`SELECT public.karixo_specialist_onboarding_record_identity(
      ${a.specialistId}, ${a.userId}, ${a.nationalCode}, ${a.birthDate},
      ${a.status}, ${a.shahkarStatus}, ${a.personInfoStatus}, ${a.providerSource},
      ${a.providerCaseId}, ${a.reasonCode}, ${a.verifiedAt}, ${a.expiresAt},
      ${a.firstName}, ${a.lastName}, ${xid}::bigint, ${nonce}::uuid, ${signature}) AS applied`,
  );
  if (applied.rows[0]?.applied !== true) throw new Error("IDENTITY_RECORD_NOT_APPLIED");
}

const UNAVAILABLE_MESSAGE = "سرویس استعلام هویتی در حال حاضر در دسترس نیست؛ کمی بعد دوباره تلاش کنید";

// Distinct provider-failure handling: a timeout, a credential rejection and a
// transport outage must never collapse into one message (and never into the
// mismatch verdict). Codes/messages carry no upstream text and no secrets.
const PROVIDER_FAILURES: Record<ProviderFailureKind, { code: string; message: string }> = {
  timeout: { code: "PROVIDER_TIMEOUT", message: "پاسخ سرویس استعلام بیش از حد طول کشید؛ کمی بعد دوباره تلاش کنید" },
  auth: { code: "PROVIDER_AUTH_FAILED", message: "احراز هویت سرویس استعلام ناموفق بوده و نتیجه‌ای ساخته نشد؛ با پشتیبانی تماس بگیرید" },
  rejected: { code: "PROVIDER_REJECTED", message: "سرویس استعلام درخواست را نپذیرفت؛ کمی بعد دوباره تلاش کنید" },
  invalid_response: { code: "PROVIDER_INVALID_RESPONSE", message: "پاسخ نامعتبر از سرویس استعلام دریافت شد؛ کمی بعد دوباره تلاش کنید" },
  unavailable: { code: "PROVIDER_UNAVAILABLE", message: UNAVAILABLE_MESSAGE },
};

function failureResponse(outcome: Evidence, code: string, mismatchMessage: string, data: unknown) {
  if (outcome.status === "MISMATCH") return error(code, mismatchMessage, 422, data);
  const failure = PROVIDER_FAILURES[providerFailureKind(outcome)];
  return error(failure.code, failure.message, 502, data);
}

export async function GET(req: NextRequest) {
  return withSpecialist(req, async (auth) => {
    const specialistId = auth.ctx.profile.id;
    // Display state (account mobile/names + evidence statuses) uses plain
    // granted reads — the same path getSpecialistContext already proves on
    // every authenticated page. Only the locked national code / birth date
    // need the signed RPC transaction (txid-bound signature, 0123). If that
    // machinery is unavailable (e.g. signing-secret misconfiguration), the
    // two locked display fields degrade to null with an explicit flag
    // instead of failing the whole read — writes and PersonInfo inputs
    // never use this degraded path and still fail closed.
    const [user] = await db.select({
      phone: users.phone,
      firstName: users.firstName,
      lastName: users.lastName,
    }).from(users).where(eq(users.id, auth.userId)).limit(1);
    const [ev] = await db.select({
      status: specialistOnboardingIdentity.status,
      shahkarStatus: specialistOnboardingIdentity.shahkarStatus,
      personInfoStatus: specialistOnboardingIdentity.personInfoStatus,
      providerSource: specialistOnboardingIdentity.providerSource,
      providerCaseId: specialistOnboardingIdentity.providerCaseId,
      reasonCode: specialistOnboardingIdentity.reasonCode,
      verifiedAt: specialistOnboardingIdentity.verifiedAt,
      expiresAt: specialistOnboardingIdentity.expiresAt,
    }).from(specialistOnboardingIdentity).where(eq(specialistOnboardingIdentity.specialistId, specialistId)).limit(1);

    let priv: { nationalCode: string | null; birthDate: Date | null } = { nationalCode: null, birthDate: null };
    let lockedReadable = false;
    try {
      priv = await withRlsUserTransaction(db, { kind: "user", subject: auth.userId }, (tx) =>
        readLockedIdentity(tx, auth.userId, specialistId));
      lockedReadable = true;
    } catch (cause) {
      // Drizzle wraps PostgreSQL errors (no top-level .code; the SQLSTATE
      // lives on .cause and the wrapper message embeds bound parameters).
      // Log only the extracted SQLSTATE + redacted database message.
      console.warn("Specialist onboarding locked-identity read degraded", safeDbErrorDetail(cause));
    }

    const data = buildIdentityState({ user, priv, ev, lockedReadable });
    return NextResponse.json({ success: true, data }, { headers: PRIVATE_HEADERS });
  });
}

export async function POST(req: NextRequest) {
  return withSpecialist(req, async (auth) => {
    const limited = await enforceRateLimit(req, "specialist:onboarding-identity", { max: 5, windowMs: 3_600_000 }, auth.userId);
    if (limited) return limited;

    const body = await readChatJson(req, 4096).catch(() => null);
    const isShahkar = !!body && typeof body === "object" && (body as { action?: unknown }).action === "shahkar";
    const parsed = isShahkar ? shahkarSchema.safeParse(body) : personInfoSchema.safeParse(body);
    if (!parsed.success) {
      return error("VALIDATION_ERROR", "درخواست معتبر نیست", 400);
    }

    try {
      return isShahkar
        ? await runShahkar(auth, parsed.data as z.infer<typeof shahkarSchema>)
        : await runPersonInfo(auth);
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "";
      if (code === "NATIONAL_CODE_LOCKED") return error(code, "کد ملی قبلاً ثبت شده و قابل تغییر نیست", 409);
      if (code === "BIRTH_DATE_LOCKED") return error(code, "تاریخ تولد ثبت‌شده قابل تغییر نیست", 409);
      if (code === "SHAHKAR_REQUIRED") return error(code, "ابتدا گام اول (تطبیق موبایل و کد ملی) را تکمیل کنید", 409);
      if (code === "MOBILE_UNAVAILABLE") return error(code, "شماره موبایل ثبت‌شدهٔ حساب یافت نشد", 409);
      console.warn("Specialist onboarding identity failed", {
        failure: code.replace(/[^A-Z0-9_]/g, "").slice(0, 80) || "DATABASE_ERROR",
        ...safeDbErrorDetail(cause),
      });
      return error("IDENTITY_UNCONFIRMED", "ثبت نتیجهٔ استعلام تایید نشد؛ پیش از تلاش دوباره وضعیت را بررسی کنید", 503);
    }
  });
}

async function runShahkar(auth: SpecialistAuth, input: z.infer<typeof shahkarSchema>) {
  const specialistId = auth.ctx.profile.id;
  const nationalCode = canonicalNationalCode(input.nationalCode);
  const birthJalali = canonicalBirthDate(input.birthDate);
  if (!nationalCode || !birthJalali) {
    return error("VALIDATION_ERROR", "کد ملی یا تاریخ تولد معتبر نیست", 400);
  }
  const birthDate = jalaliToDate(birthJalali);

  // Pre-reads run inside one RLS user transaction: the locked identity
  // values come from the signed read RPC (0123), never a direct column select.
  const preRead = await withRlsUserTransaction(db, { kind: "user", subject: auth.userId }, async (tx) => {
    const [user] = await tx.select({ phone: users.phone }).from(users).where(eq(users.id, auth.userId)).limit(1);
    const priv = await readLockedIdentity(tx, auth.userId, specialistId);
    const [ev] = await tx.select({
      status: specialistOnboardingIdentity.status,
      shahkarStatus: specialistOnboardingIdentity.shahkarStatus,
      personInfoStatus: specialistOnboardingIdentity.personInfoStatus,
      providerSource: specialistOnboardingIdentity.providerSource,
      providerCaseId: specialistOnboardingIdentity.providerCaseId,
      reasonCode: specialistOnboardingIdentity.reasonCode,
      verifiedAt: specialistOnboardingIdentity.verifiedAt,
      expiresAt: specialistOnboardingIdentity.expiresAt,
    }).from(specialistOnboardingIdentity).where(eq(specialistOnboardingIdentity.specialistId, specialistId)).limit(1);

    if (isFullyVerified(ev) || (ev?.shahkarStatus === "verified" && priv.nationalCode === nationalCode)) {
      return { state: await readIdentityState(tx, auth.userId, specialistId) };
    }
    return { user, priv, ev };
  });
  if ("state" in preRead) {
    return NextResponse.json({ success: true, data: preRead.state }, { headers: PRIVATE_HEADERS });
  }
  const { user, priv, ev } = preRead;

  if (priv.nationalCode && priv.nationalCode !== nationalCode) throw new Error("NATIONAL_CODE_LOCKED");
  if (priv.nationalCode && priv.birthDate && formatJalali(priv.birthDate) !== birthJalali) {
    throw new Error("BIRTH_DATE_LOCKED");
  }

  const mobile = user?.phone ? canonicalMobile(user.phone) : null;
  if (!mobile) throw new Error("MOBILE_UNAVAILABLE");

  const outcome = await verifyOnboardingShahkar({ mobile, nationalCode });

  const persisted = await withRlsUserTransaction(db, { kind: "user", subject: auth.userId }, async (tx) => {
    const [locked] = await tx.select({ id: specialistProfiles.id })
      .from(specialistProfiles).where(eq(specialistProfiles.id, specialistId)).for("update").limit(1);
    if (!locked) throw new Error("SPECIALIST_PROFILE_NOT_FOUND");
    const [current] = await tx.select({
      status: specialistOnboardingIdentity.status,
      shahkarStatus: specialistOnboardingIdentity.shahkarStatus,
      personInfoStatus: specialistOnboardingIdentity.personInfoStatus,
      providerSource: specialistOnboardingIdentity.providerSource,
      providerCaseId: specialistOnboardingIdentity.providerCaseId,
      reasonCode: specialistOnboardingIdentity.reasonCode,
      verifiedAt: specialistOnboardingIdentity.verifiedAt,
      expiresAt: specialistOnboardingIdentity.expiresAt,
    }).from(specialistOnboardingIdentity).where(eq(specialistOnboardingIdentity.specialistId, specialistId)).limit(1);
    if (isFullyVerified(current) || current?.shahkarStatus === "verified") {
      return readIdentityState(tx, auth.userId, specialistId);
    }

    const lockedNational = priv.nationalCode;
    const lockedBirth = priv.birthDate;
    const base: RecordArgs = {
      specialistId, userId: auth.userId,
      nationalCode: lockedNational, birthDate: lockedBirth,
      status: "pending", shahkarStatus: "not_started", personInfoStatus: "not_started",
      providerSource: "unavailable", providerCaseId: null, reasonCode: null,
      verifiedAt: null, expiresAt: null, firstName: null, lastName: null,
    };
    if (outcome.status === "VERIFIED") {
      // Lock the submitted national code + birth date from this moment on.
      await recordIdentity(tx, {
        ...base, nationalCode, birthDate, shahkarStatus: "verified", providerSource: "apiir-live",
      });
    } else if (outcome.status === "MISMATCH") {
      await recordIdentity(tx, {
        ...base, status: "rejected", shahkarStatus: "mismatch", providerSource: "apiir-live",
        reasonCode: "SHAHKAR_MISMATCH",
      });
    } else {
      await recordIdentity(tx, {
        ...base, status: "provider_unavailable", shahkarStatus: "provider_unavailable",
        reasonCode: outcome.reason,
      });
    }
    return readIdentityState(tx, auth.userId, specialistId);
  });

  if (outcome.status === "VERIFIED") {
    return NextResponse.json({ success: true, data: persisted }, { headers: PRIVATE_HEADERS });
  }
  // Distinct notices: a data mismatch (submitted values vs official
  // records) is never conflated with a technical provider failure.
  if (outcome.status === "MISMATCH") {
    await notifyTrustIdentityMismatch({ userId: auth.userId, inquiry: "shahkar" });
  } else {
    await notifyTrustTechnicalFailure({ userId: auth.userId, inquiry: "shahkar" });
  }
  return failureResponse(outcome, "SHAHKAR_MISMATCH", "شماره موبایل ثبت‌شده با این کد ملی مطابقت ندارد؛ کد ملی و تاریخ تولد را بررسی و دوباره تلاش کنید", persisted);
}

async function runPersonInfo(auth: SpecialistAuth) {
  const specialistId = auth.ctx.profile.id;

  // Pre-reads run inside one RLS user transaction: the locked identity
  // values come from the signed read RPC (0123), never a direct column select.
  const preRead = await withRlsUserTransaction(db, { kind: "user", subject: auth.userId }, async (tx) => {
    const priv = await readLockedIdentity(tx, auth.userId, specialistId);
    const [ev] = await tx.select({
      status: specialistOnboardingIdentity.status,
      shahkarStatus: specialistOnboardingIdentity.shahkarStatus,
      personInfoStatus: specialistOnboardingIdentity.personInfoStatus,
      providerSource: specialistOnboardingIdentity.providerSource,
      providerCaseId: specialistOnboardingIdentity.providerCaseId,
      reasonCode: specialistOnboardingIdentity.reasonCode,
      verifiedAt: specialistOnboardingIdentity.verifiedAt,
      expiresAt: specialistOnboardingIdentity.expiresAt,
    }).from(specialistOnboardingIdentity).where(eq(specialistOnboardingIdentity.specialistId, specialistId)).limit(1);
    if (isFullyVerified(ev)) return { state: await readIdentityState(tx, auth.userId, specialistId) };
    return { priv, ev };
  });
  if ("state" in preRead) {
    return NextResponse.json({ success: true, data: preRead.state }, { headers: PRIVATE_HEADERS });
  }
  const { priv, ev } = preRead;

  if (!priv.nationalCode || !priv.birthDate || ev?.shahkarStatus !== "verified") {
    throw new Error("SHAHKAR_REQUIRED");
  }

  const outcome = await fetchOnboardingPersonInfo({
    nationalCode: priv.nationalCode,
    birthDate: formatJalali(priv.birthDate),
  });

  let activated = false;
  const persisted = await withRlsUserTransaction(db, { kind: "user", subject: auth.userId }, async (tx) => {
    const [locked] = await tx.select({ id: specialistProfiles.id })
      .from(specialistProfiles).where(eq(specialistProfiles.id, specialistId)).for("update").limit(1);
    if (!locked) throw new Error("SPECIALIST_PROFILE_NOT_FOUND");
    const [current] = await tx.select({
      status: specialistOnboardingIdentity.status,
      shahkarStatus: specialistOnboardingIdentity.shahkarStatus,
      personInfoStatus: specialistOnboardingIdentity.personInfoStatus,
      providerSource: specialistOnboardingIdentity.providerSource,
      providerCaseId: specialistOnboardingIdentity.providerCaseId,
      reasonCode: specialistOnboardingIdentity.reasonCode,
      verifiedAt: specialistOnboardingIdentity.verifiedAt,
      expiresAt: specialistOnboardingIdentity.expiresAt,
    }).from(specialistOnboardingIdentity).where(eq(specialistOnboardingIdentity.specialistId, specialistId)).limit(1);
    if (isFullyVerified(current)) return readIdentityState(tx, auth.userId, specialistId);

    const base: RecordArgs = {
      specialistId, userId: auth.userId,
      nationalCode: priv.nationalCode, birthDate: priv.birthDate,
      status: "pending", shahkarStatus: "verified", personInfoStatus: "not_started",
      providerSource: "apiir-live", providerCaseId: current?.providerCaseId ?? null, reasonCode: null,
      verifiedAt: null, expiresAt: null, firstName: null, lastName: null,
    };
    if (outcome.status === "VERIFIED" && outcome.person) {
      const now = new Date();
      await recordIdentity(tx, {
        ...base,
        status: "verified", personInfoStatus: "verified",
        providerCaseId: crypto.randomUUID(),
        verifiedAt: now, expiresAt: new Date(now.getTime() + EVIDENCE_VALIDITY_MS),
        firstName: outcome.person.firstName, lastName: outcome.person.lastName,
      });
      activated = true;
      await reconcileQualificationsOnIdentityApproval(
        tx as unknown as Parameters<typeof reconcileQualificationsOnIdentityApproval>[0],
        { specialistId, identityApproved: true },
      );
      await refreshProfileCompletionScoreInTransaction(
        tx as unknown as Parameters<typeof refreshProfileCompletionScoreInTransaction>[0],
        specialistId,
      );
    } else if (outcome.status === "MISMATCH") {
      await recordIdentity(tx, {
        ...base, status: "rejected", personInfoStatus: "mismatch", reasonCode: outcome.reason,
      });
    } else {
      await recordIdentity(tx, {
        ...base, personInfoStatus: "provider_unavailable", reasonCode: outcome.reason,
      });
    }
    return readIdentityState(tx, auth.userId, specialistId);
  });

  if (activated) {
    await logActivity({
      userId: auth.userId,
      action: "specialist_onboarding_identity_verified",
      entityType: "specialist_profile",
      entityId: specialistId,
      metadata: { providerSource: "apiir-live", shahkar: "verified", personInfo: "verified" },
    }).catch(() => undefined);
  } else if (outcome.status === "VERIFIED" && outcome.person) {
    // A concurrent request already activated the account — report success.
    return NextResponse.json({ success: true, data: persisted }, { headers: PRIVATE_HEADERS });
  }

  if (outcome.status === "VERIFIED") {
    // Identity fully verified: refresh the professional trust score and
    // close/open suggestion cycles immediately — no dashboard visit needed.
    await recomputeProfessionalTrustForOwner(specialistId);
    return NextResponse.json({ success: true, data: persisted }, { headers: PRIVATE_HEADERS });
  }
  if (outcome.status === "MISMATCH") {
    await notifyTrustIdentityMismatch({ userId: auth.userId, inquiry: "personinfo" });
  } else {
    await notifyTrustTechnicalFailure({ userId: auth.userId, inquiry: "personinfo" });
  }
  return failureResponse(outcome, "PERSONINFO_MISMATCH", "استعلام اطلاعات هویتی نتیجهٔ منطبق نداد؛ در صورت اطمینان از صحت اطلاعات با پشتیبانی تماس بگیرید", persisted);
}
