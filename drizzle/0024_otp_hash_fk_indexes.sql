-- KARIXO Migration 0024: OTP hashing at rest + FK index coverage
-- Safe, non-destructive migration.
--
-- 1. Widens otp_challenges.code so it can hold an HMAC-SHA256 hex digest
--    (64 chars) instead of a plaintext 6-digit code. Existing plaintext
--    challenges become unverifiable, which is safe: OTP TTL is 2 minutes,
--    so at worst an in-flight login must request a fresh code once.
-- 2. Consumes any still-active plaintext challenges outright so no
--    plaintext code remains verifiable after the deploy.
-- 3. Adds the two missing foreign-key indexes flagged by the schema-health
--    suite (reports.reviewed_by, account_deletions.processed_by).

-- ── 1. Widen the code column for digests ───────────────────────────────────
ALTER TABLE otp_challenges ALTER COLUMN code TYPE VARCHAR(128);

-- ── 2. Invalidate legacy plaintext challenges ───────────────────────────────
UPDATE otp_challenges SET consumed_at = now()
WHERE consumed_at IS NULL AND length(code) < 32;

-- Also clear any plaintext OTP residue in the legacy users columns.
UPDATE users SET otp_code = NULL, otp_expires_at = NULL
WHERE otp_code IS NOT NULL;

-- ── 3. FK index coverage ────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_reports_reviewed_by ON reports(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_account_deletions_processed_by ON account_deletions(processed_by);
