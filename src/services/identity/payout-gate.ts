import { sql, type SQL } from "drizzle-orm";
import { IDENTITY_POLICY, canonicalIban, canonicalMobile } from "@/core/identity/domain";
import { identityFingerprint } from "./otp-proof";
import { gerdooIdentityTarget, pilotEnvironment, pilotFingerprintKey } from "./pilot-config";

/** Extra barrier only for an explicitly enrolled isolated Staging acceptance run. */
export async function identityPayoutAllowed(tx: { execute(query: SQL): Promise<{ rows: Record<string, unknown>[] }> }, userId: string, cardId: string, rawIban: string) {
  if (process.env.IDENTITY_ENFORCE_STAGING_SETTLEMENT !== "true") return true;
  const key = pilotFingerprintKey(process.env), iban = canonicalIban(rawIban);
  if (!pilotEnvironment(process.env) || !key || !iban) return false;
  if (process.env.KARIXO_GERDOO === "true") {
    const proof = gerdooIdentityTarget(process.env);
    if (!proof) return false;
    const query = sql.fromList(proof.text.split(/(\$[123])/).map((chunk)=>/^\$[123]$/.test(chunk) ? sql.param(proof.values[Number(chunk[1])-1]) : sql.raw(chunk)));
    if ((await tx.execute(query)).rows[0]?.matched !== true) return false;
  }
  const fingerprint = identityFingerprint(key, "iban", iban);
  // Lock profile in the caller's existing money transaction: no TOCTOU gap
  // between checking ownership and locking/transitioning the payment ledger.
  const r = await tx.execute(sql`SELECT u.phone,p.phone_fingerprint FROM identity_profiles p INNER JOIN users u ON u.id=p.user_id
    WHERE p.user_id=${userId} AND u.is_active AND u.is_verified AND u.deleted_at IS NULL AND u.suspended_at IS NULL
    AND p.state='VERIFIED' AND p.policy_version=${IDENTITY_POLICY} AND p.expires_at>now() AND EXISTS (
      SELECT 1 FROM settlement_account_verifications a JOIN identity_verification_cases v ON a.case_id=v.id
      JOIN identity_verification_steps i ON i.case_id=v.id AND i.step='iban' AND i.status='VERIFIED' AND i.source='apiir-live'
      JOIN identity_provider_results ir ON ir.case_id=i.case_id AND ir.step=i.step AND ir.http_status=200
      JOIN identity_verification_steps b ON b.case_id=v.id AND b.step='iban_info' AND b.status='VERIFIED' AND b.source='apiir-live'
      JOIN identity_provider_results br ON br.case_id=b.case_id AND br.step=b.step AND br.http_status=200
      WHERE a.card_id=${cardId}::uuid AND a.iban_fingerprint=${fingerprint} AND a.owner_kind='PERSON' AND v.kind='SETTLEMENT' AND v.status='VERIFIED'
        AND v.user_id=p.user_id AND v.profile_version=p.version AND v.claim_fingerprint=p.claim_fingerprint AND v.policy_version=p.policy_version AND v.valid_until>now()
        AND NOT EXISTS (SELECT 1 FROM identity_review_decisions d WHERE d.case_id=v.id AND d.decision IN ('REJECT','SUSPEND'))
    ) FOR SHARE OF u,p`);
  const row = r.rows[0];
  const phone = typeof row?.phone === "string" ? canonicalMobile(row.phone) : null;
  return r.rows.length === 1 && !!phone && row.phone_fingerprint === identityFingerprint(key,"phone",phone);
}
