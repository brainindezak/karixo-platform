import { getDate, getMonth, getYear, newDate } from "date-fns-jalali";
import { hasValidIranianNationalCodeChecksum } from "@/core/kiv/national-code";
import type { ServiceRiskLevel } from "@/db/service-risk";

export const IDENTITY_POLICY = "identity-pilot-v1";
export const IDENTITY_CONSENT = "identity-basic-purpose-v1";
export const statuses = ["VERIFIED", "MISMATCH", "PENDING", "PROVIDER_UNAVAILABLE", "PROVIDER_REJECTED", "MANUAL_REVIEW", "EXPIRED", "CANCELLED", "INCOMPLETE"] as const;
export type IdentityStatus = (typeof statuses)[number];
export type BasicStep = "otp" | "shahkar" | "person";
export type IdentityStep = BasicStep | "video" | "professional";
export type Level = 1 | 2 | 3;
export type EvidenceSource = "apiir-live" | "karixo-otp" | "synthetic" | "unavailable";
export type Evidence = { status: IdentityStatus; reason: string; source: EvidenceSource; latencyMs?: number; httpStatus?: number };

export type IdentityClaim = { nationalCode: string; birthDate: string; firstName: string; lastName: string; fatherName: string };
export type IdentitySubject = IdentityClaim & { mobile: string };
export type RiskSnapshot = { business?: boolean; services: readonly { risk: ServiceRiskLevel | null; requiresLicense: boolean }[] };
export function requiredLevel(snapshot: RiskSnapshot): Level {
  if (snapshot.business || snapshot.services.some((s) => s.requiresLicense || !s.risk || s.risk === "HIGH" || s.risk === "CRITICAL")) return 3;
  return snapshot.services.some((s) => s.risk === "MEDIUM") ? 2 : 1;
}
export function requiredSteps(level: Level): IdentityStep[] {
  return ["otp", "shahkar", "person", ...(level >= 2 ? ["video" as const] : []), ...(level === 3 ? ["professional" as const] : [])];
}
export function trustedPass(step: IdentityStep, evidence: Evidence | undefined): boolean {
  return evidence?.status === "VERIFIED" && evidence.source === (step === "otp" ? "karixo-otp" : "apiir-live");
}
export function achievedLevel(steps: Partial<Record<IdentityStep, Evidence>>, current: boolean): 0 | Level {
  if (!current || !requiredSteps(1).every((key) => trustedPass(key, steps[key]))) return 0;
  if (!trustedPass("video", steps.video)) return 1;
  return trustedPass("professional", steps.professional) ? 3 : 2;
}

const digits = (s: string) => s.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660));
export function canonicalNationalCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = digits(value.trim());
  return /^\d{10}$/.test(code) && hasValidIranianNationalCodeChecksum(code) ? code : null;
}
export function canonicalMobile(value: string): string | null {
  const mobile = digits(value.trim());
  return /^09\d{9}$/.test(mobile) ? mobile : null;
}
export function canonicalName(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 100) return null;
  // Preserve semantic boundaries and all diacritics. Never strip characters or
  // use phonetic, approximate, edit-distance or Latin-transliteration matches.
  const name = value.normalize("NFC").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[ \u00a0\u200c]+/g, " ").trim();
  return name && /^[\p{Script=Arabic}\p{M}]+(?: [\p{Script=Arabic}\p{M}]+)*$/u.test(name) && !/[\p{N}\p{P}\p{S}\p{Cf}]/u.test(name) ? name : null;
}
function jalaliParts(value: string): { year: number; month: number; day: number; time: number } | null {
  const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(digits(value.trim()));
  if (!match) return null;
  const [, y, m, d] = match;
  const [year, month, day] = [Number(y), Number(m), Number(d)];
  if (year < 1200 || year > 1600 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = newDate(year, month - 1, day);
  if (getYear(date) !== year || getMonth(date) !== month - 1 || getDate(date) !== day) return null;
  return { year, month, day, time: date.getTime() };
}
export function canonicalBirthDate(value: string, now = Date.now()): string | null {
  const parts = jalaliParts(value);
  return parts && parts.time <= now ? `${parts.year}/${parts.month}/${parts.day}` : null;
}
export function canonicalClaim(value: IdentityClaim): IdentityClaim | null {
  const nationalCode = canonicalNationalCode(value.nationalCode);
  const birthDate = canonicalBirthDate(value.birthDate);
  const firstName = canonicalName(value.firstName), lastName = canonicalName(value.lastName), fatherName = canonicalName(value.fatherName);
  return nationalCode && birthDate && firstName && lastName && fatherName ? { nationalCode, birthDate, firstName, lastName, fatherName } : null;
}
export function canonicalIban(value: string): string | null {
  const iban = digits(value.trim()).replace(/ /g, "").toUpperCase();
  if (!/^IR\d{24}$/.test(iban)) return null;
  let remainder = 0;
  for (const c of `${iban.slice(4)}1827${iban.slice(2, 4)}`) remainder = (remainder * 10 + Number(c)) % 97;
  return remainder === 1 ? iban : null;
}
export function result(status: IdentityStatus, reason: string, source: EvidenceSource = "unavailable"): Evidence {
  return { status, reason, source };
}
export type Outcome = Pick<Evidence, "status" | "reason">;
const outcome = (status: IdentityStatus, reason: string): Outcome => ({ status, reason });
export const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export function booleanDecision(v: unknown): Outcome {
  return v === true ? outcome("VERIFIED", "MATCH") : v === false ? outcome("MISMATCH", "NO_MATCH") : outcome("INCOMPLETE", "INVALID_RESPONSE");
}
export function personDecision(claim: IdentityClaim, v: unknown, genderCodes: readonly number[]): Outcome {
  if (!record(v) || typeof v.alive !== "boolean") return outcome("INCOMPLETE", "MISSING_VITAL_STATUS");
  if (!v.alive) return outcome("MISMATCH", "NOT_ALIVE");
  const national = canonicalNationalCode(v.nationalCode);
  const first = canonicalName(v.firstName), last = canonicalName(v.lastName), father = canonicalName(v.fatherName);
  if (!national || !first || !last || !father) return outcome("INCOMPLETE", "MISSING_IDENTITY_FIELDS");
  if (national !== claim.nationalCode || first !== claim.firstName || last !== claim.lastName || father !== claim.fatherName) return outcome("MISMATCH", "IDENTITY_FIELDS_DIFFER");
  const gender = typeof v.gender === "number" ? v.gender : typeof v.gender === "string" && /^-?\d{1,3}$/.test(v.gender) ? Number(v.gender) : NaN;
  if (!genderCodes.includes(gender)) return outcome("INCOMPLETE", "UNCONFIRMED_GENDER_CODE");
  return outcome("VERIFIED", "IDENTITY_MATCH");
}
export const videoThresholds = { matchingThreshold: 80, livenessThreshold: 80, speechThreshold: 50 } as const;
export function videoDecision(v: unknown): Outcome {
  if (!record(v) || [v.isPassed, v.isMatch, v.isLiveness, v.isSpeechMatched].some((f) => typeof f !== "boolean")) return outcome("INCOMPLETE", "MISSING_VIDEO_SIGNALS");
  if (!v.isLiveness) return outcome("MISMATCH", "LIVENESS_FAILED");
  if (!v.isMatch) return outcome("MISMATCH", "FACE_FAILED");
  if (!v.isSpeechMatched) return outcome("MISMATCH", "SPEECH_FAILED");
  if (!v.isPassed) return outcome("MISMATCH", "VIDEO_NOT_PASSED");
  const scores = [[v.matchingScore, videoThresholds.matchingThreshold], [v.livenessScore, videoThresholds.livenessThreshold], [v.speechScore, videoThresholds.speechThreshold]] as const;
  if (scores.some(([score]) => typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100)) return outcome("INCOMPLETE", "INVALID_VIDEO_SCORES");
  if (scores.some(([score, threshold]) => typeof score === "number" && score < threshold)) return outcome("INCOMPLETE", "INCONSISTENT_VIDEO_SCORES");
  return outcome("VERIFIED", "VIDEO_PASSED");
}
export function licenseDecision(claim: IdentityClaim, tracking: string, v: unknown, now = Date.now()): Outcome {
  if (!record(v) || v.trackingCode !== tracking || typeof v.expireDate !== "string") return outcome("INCOMPLETE", "LICENSE_CONTRACT_INCOMPLETE");
  const national = canonicalNationalCode(v.nationalCode), name = canonicalName(v.fullName), expiration = jalaliParts(v.expireDate);
  if (!national || !name || !expiration) return outcome("INCOMPLETE", "LICENSE_CONTRACT_INCOMPLETE");
  if (national !== claim.nationalCode || name !== `${claim.firstName} ${claim.lastName}`) return outcome("MISMATCH", "LICENSE_HOLDER_DIFFERS");
  if (expiration.time <= now) return outcome("EXPIRED", "LICENSE_EXPIRATION");
  // No explicit active/revoked field in this operation. Date and holder alone
  // cannot establish validity, scope, or eligibility for this exact activity.
  return outcome("MANUAL_REVIEW", "LICENSE_ACTIVE_SCOPE_UNPROVEN");
}
export function companyDecision(nationalId: string, v: unknown): Outcome {
  if (!record(v) || typeof v.active !== "boolean" || (!Number.isSafeInteger(v.nationalID) && typeof v.nationalID !== "string")) return outcome("INCOMPLETE", "COMPANY_STATE_UNKNOWN");
  if (String(v.nationalID) !== nationalId || !v.active) return outcome("MISMATCH", "COMPANY_INACTIVE_OR_DIFFERENT");
  return outcome("MANUAL_REVIEW", "COMPANY_AUTHORITY_REQUIRED");
}
export function authorityDecision(nationalCode: string, v: unknown): Outcome {
  if (!record(v) || !record(v.signholders)) return outcome("INCOMPLETE", "SIGNATORIES_UNKNOWN");
  const groups = [v.signholders.obligatorySignature, v.signholders.normalSignature, v.signholders.obligatoryAndNormalSignature];
  if (!groups.every((g) => Array.isArray(g) && g.every((member) => record(member) && canonicalNationalCode(member.personID)))) return outcome("INCOMPLETE", "SIGNATORIES_UNKNOWN");
  if (!groups.flat().some((member) => record(member) && canonicalNationalCode(member.personID) === nationalCode)) return outcome("MISMATCH", "PERSON_NOT_LISTED_AS_SIGNATORY");
  return outcome("MANUAL_REVIEW", "SIGNATURE_SCOPE_AND_JOINT_AUTHORITY");
}
