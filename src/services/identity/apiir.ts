import { booleanDecision, personDecision, result, record, videoDecision, videoThresholds, canonicalIban, canonicalBirthDate, canonicalNationalCode, type Evidence, type IdentitySubject, type IdentityClaim, type Outcome, licenseDecision, medicalDecision, companyDecision, authorityDecision, companyMembersDecision, companyNewspapersDecision, ibanInfoDecision, videoScores } from "@/core/identity/domain";

import { identityFingerprint } from "./otp-proof";
import { pilotEnvironment,pilotFingerprintKey } from "./pilot-config";

export type PilotOperation = "Shahkar" | "PersonInfo" | "IbanMatch" | "IbanMatchPro" | "IbanInfo" | "License" | "MedicalLicense" | "CompanyInfo" | "CompanySignatories" | "CompanyMembers" | "CompanyNewspapers" | "VideoVerify" | "VideoVerifySpeechText";
export type Thresholds = Readonly<{ matchingThreshold: number; livenessThreshold: number; speechThreshold: number }>;
export type VideoInput = { nationalCode: string; birthDate: string; serialNumber: string; speechText: string; videoBase64: string };
export interface IdentityProvider {
  verifyMobileOwnership(subject: IdentitySubject): Promise<Evidence>;
  fetchIdentityInformation(subject: IdentitySubject): Promise<Evidence>;
  issueVideoPhrase(): Promise<Evidence>;
  verifyVideoIdentity(input?: VideoInput, thresholds?: Thresholds): Promise<Evidence>;
  verifyProfessionalLicense(claim: IdentityClaim, trackingCode: string): Promise<Evidence>;
  verifyMedicalLicense(claim: IdentityClaim, medicalCode: string): Promise<Evidence>;
  verifyBusinessIdentity(nationalID: string): Promise<Evidence>;
  verifyCompanyAuthority(nationalID: string, nationalCode: string): Promise<Evidence>;
  getCompanyMembers(nationalID: string): Promise<Evidence>;
  getCompanyNotices(nationalID: string): Promise<Evidence>;
  verifySettlementAccount(subject: IdentitySubject, iban: string, usePro?: boolean): Promise<Evidence>;
  getSettlementAccountInfo(iban: string): Promise<Evidence>;
}
const root = "https://s.api.ir/api/sw1/";
const maxResponseBytes = 64 * 1024;
const unavailable = () => Promise.resolve(result("PROVIDER_UNAVAILABLE", "CAPABILITY_NOT_ENABLED"));
export const apiIrVideoContract = Object.freeze({ ...videoThresholds, timeoutMs: 120_000, maxEncodedBytes: 5_000_000 });
export function videoRequest(input: VideoInput, thresholds: Thresholds = videoThresholds) {
  const { videoBase64, speechText, serialNumber } = input;
  const nationalCode = canonicalNationalCode(input.nationalCode), birthDate = canonicalBirthDate(input.birthDate);
  if (!nationalCode || !birthDate || !/^[A-Za-z0-9]{5,64}$/.test(serialNumber) || speechText.length < 10 || speechText.length > 500 ||
      !videoBase64 || videoBase64.length > apiIrVideoContract.maxEncodedBytes || videoBase64.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(videoBase64)) return null;
  return { nationalCode, birthDate, serialNumber, speechText, videoBase64,
    ...thresholds };
}
export { videoDecision };

export function apiIrGrant(env: Readonly<Record<string, string | undefined>>, op: PilotOperation): string | null {
  if (env.NODE_ENV !== "production" || !pilotEnvironment(env) || env.APIIR_LIVE_CONFIRMATION !== "owner-approved-staging-only" ||
      env.NODE_TLS_REJECT_UNAUTHORIZED === "0" || env.OTP_PROVIDER !== "melipayamak") return null;
  if (op !== "Shahkar" && op !== "PersonInfo" && env.IDENTITY_EXTENDED_PROVIDER_CONFIRMATION !== "owner-approved-fixtures-only") return null;
  if ((op === "VideoVerify" || op === "VideoVerifySpeechText") && (!configuredVideoThresholds(env) || !["video/webm", "video/mp4"].includes(env.IDENTITY_VIDEO_MIME ?? ""))) return null;
  if (op === "PersonInfo" && parseGenderCodes(env.APIIR_PERSONINFO_GENDER_CODES).length === 0) return null;
  if (!env.APIIR_STAGING_SERVICES?.split(",").map((value) => value.trim()).includes(op)) return null;
  const token = env.APIIR_TOKEN;
  return token && /^[A-Za-z0-9._~+/=-]{16,4096}$/.test(token) ? token : null;
}

async function boundedJson(response: Response): Promise<unknown> {
  if (!/^(application\/(?:json|[\w.+-]+\+json)|text\/(?:json|plain))(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxResponseBytes) return null;
      text += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally { void reader.cancel().catch(() => undefined); }
}

async function request(token: string, op: PilotOperation, body: object, decode: (v: unknown) => Outcome,
  transport: typeof fetch, source: "apiir-live" | "synthetic", timeoutMs: number): Promise<Evidence> {
  const start = Date.now();
  const meta = (outcome: Outcome, response?: Response): Evidence => ({ ...outcome, source,
    latencyMs: Math.max(0, Date.now() - start), httpStatus: response?.status });
  try {
    const response = await transport(`${root}${op}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => undefined);
      const unavailable = response.status === 401 || response.status === 403 || response.status === 429 || response.status >= 500;
      return meta({ status: unavailable ? "PROVIDER_UNAVAILABLE" : "PROVIDER_REJECTED", reason: "HTTP_FAILURE" }, response);
    }
    let raw: unknown;
    try { raw = await boundedJson(response); } catch (error) {
      if (error instanceof SyntaxError || error instanceof TypeError && (error as TypeError & { code?: string }).code === "ERR_ENCODING_INVALID_ENCODED_DATA") raw = null;
      else throw error;
    }
    if (!record(raw) || typeof raw.success !== "boolean") return meta({ status: "INCOMPLETE", reason: "INVALID_ENVELOPE" }, response);
    // Account-specific numeric codes are unverified. Do not retain the raw
    // message or unknown codes (an upstream response may echo input).
    if (!raw.success) return meta({ status: "PROVIDER_REJECTED", reason: "UPSTREAM_NOT_SUCCESSFUL" }, response);
    return meta(decode(raw.data), response);
  } catch (error) {
    return meta({ status: "PROVIDER_UNAVAILABLE", reason: error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name) ? "TIMEOUT" : "CONNECTION_FAILED" });
  }
}

function provider(call: (op: PilotOperation, body: object, decode: (v: unknown) => Outcome) => Promise<Evidence>, genderCodes: readonly number[]): IdentityProvider {
  return {
    verifyMobileOwnership: (s) => call("Shahkar", { mobile: s.mobile, nationalCode: s.nationalCode, isCompany: false }, booleanDecision),
    fetchIdentityInformation: (s) => call("PersonInfo", { birthDate: s.birthDate, nationalCode: s.nationalCode }, (v) => personDecision(s, v, genderCodes)),
    verifySettlementAccount: (s, input, usePro) => {
      const iban = canonicalIban(input);
      return iban ? call(usePro ? "IbanMatchPro" : "IbanMatch", { iban, nationalCode: s.nationalCode, ...(usePro ? {} : { birthDate: s.birthDate }) }, booleanDecision) : Promise.resolve(result("INCOMPLETE", "INVALID_IBAN"));
    },
    getSettlementAccountInfo: (iban) => call("IbanInfo", { iban }, ibanInfoDecision),
    issueVideoPhrase: () => call("VideoVerifySpeechText", {}, (phrase) => typeof phrase === "string" && phrase.length >= 10 && phrase.length <= 500 && /[\p{L}]/u.test(phrase) && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(phrase) ? { status: "VERIFIED", reason: "PHRASE_ISSUED", phrase } : result("INCOMPLETE", "INVALID_PHRASE")),
    verifyVideoIdentity: (v, thresholds = videoThresholds) => {
      if (!v) return unavailable();
      const payload = videoRequest(v, thresholds);
      return payload ? call("VideoVerify", payload, (raw) => ({ ...videoDecision(raw, thresholds), scores: videoScores(raw) })) : Promise.resolve(result("INCOMPLETE", "INVALID_VIDEO"));
    },
    verifyProfessionalLicense: (claim, trackingCode) => call("License", { trackingCode }, (v) => licenseDecision(claim, trackingCode, v)),
    verifyMedicalLicense: (claim, medicalCode) => call("MedicalLicense", { medicalCode }, (v) => medicalDecision(claim, medicalCode, v)),
    verifyBusinessIdentity: (nationalID) => call("CompanyInfo", { nationalID }, (v) => companyDecision(nationalID, v)),
    verifyCompanyAuthority: (nationalID, nationalCode) => call("CompanySignatories", { nationalID }, (v) => authorityDecision(nationalCode, v)),
    getCompanyMembers: (nationalID) => call("CompanyMembers", { nationalID }, companyMembersDecision),
    getCompanyNotices: (nationalID) => call("CompanyNewspapers", { nationalID }, (v) => companyNewspapersDecision(nationalID, v)),
  };
}
/** Only owner-enrolled official fixture tuples may cross the staging egress boundary. */
export function apiIrFixtureFingerprint(key: Buffer, op: PilotOperation, body: Record<string,unknown>): string {
  const fields = ({ Shahkar:["nationalCode","mobile"], PersonInfo:["nationalCode","birthDate"], IbanMatch:["nationalCode","birthDate","iban"], IbanMatchPro:["nationalCode","iban"], IbanInfo:["iban"], License:["trackingCode"], MedicalLicense:["medicalCode"], CompanyInfo:["nationalID"], CompanyMembers:["nationalID"], CompanySignatories:["nationalID"], CompanyNewspapers:["nationalID"], VideoVerifySpeechText:[], VideoVerify:["nationalCode","birthDate","serialNumber"] } as const)[op];
  return identityFingerprint(key,"scope",JSON.stringify(["apiir-fixture-v1",op,...fields.map((field)=>body[field]??null)]));
}
function isApprovedTuple(op: PilotOperation, body: object): boolean {
  const key=pilotFingerprintKey(process.env);
  if(!key) return false;
  const digest=apiIrFixtureFingerprint(key,op,body as Record<string,unknown>);
  return (process.env.APIIR_STAGING_FIXTURE_HMACS??"").split(",").some((entry)=>entry.trim()===digest);
}
export function apiIrForStaging(): IdentityProvider {
  return provider((op, body, decode) => {
    const token = apiIrGrant(process.env, op);
    return token && isApprovedTuple(op,body) ? request(token, op, body, decode, fetch, "apiir-live", op === "VideoVerify" ? 120_000 : ["MedicalLicense", "CompanySignatories", "CompanyNewspapers"].includes(op) ? 60_000 : 30_000) : unavailable();
  }, parseGenderCodes(process.env.APIIR_PERSONINFO_GENDER_CODES));
}

export function configuredVideoThresholds(env: Readonly<Record<string, string | undefined>>): Thresholds | null {
  const raw = env.IDENTITY_VIDEO_THRESHOLDS;
  if (!raw || !/^\d{1,3},\d{1,3},\d{1,3}$/.test(raw)) return null;
  const [matchingThreshold, livenessThreshold, speechThreshold] = raw.split(",").map(Number);
  return matchingThreshold >= videoThresholds.matchingThreshold && livenessThreshold >= videoThresholds.livenessThreshold && speechThreshold >= videoThresholds.speechThreshold && [matchingThreshold, livenessThreshold, speechThreshold].every((x) => x <= 100) ? { matchingThreshold, livenessThreshold, speechThreshold } : null;
}

export function parseGenderCodes(value: string | undefined): number[] {
  if (!value || !/^-?[0-9]{1,3}(?:,-?[0-9]{1,3})*$/.test(value)) return [];
  return [...new Set(value.split(",").map(Number))];
}
/** Test seam always stamps synthetic provenance; production entrypoints do not import it. */
export function syntheticApiIr(transport: typeof fetch, timeoutMs = 100): IdentityProvider {
  if (process.env.NODE_ENV !== "test") throw new Error("SYNTHETIC_IDENTITY_REFUSED");
  return provider((op, body, decode) => request("synthetic-only-token", op, body, decode, transport, "synthetic", timeoutMs), [1, 2]);
}
