-- Widen the verification-document type taxonomy for the professional trust
-- center (Mission 9 refinement): specialists can now submit education,
-- experience, professional-experience and business evidence documents for
-- human review. The previous allowlist (migration 0032, validated in 0033)
-- made those evidence categories impossible to store at all, which silently
-- disabled the trust engine's documented-experience points, its education /
-- business document points, and the experience-document upload path.
-- Additive only: every existing row already satisfies the wider check, and
-- no applied migration is rewritten.
ALTER TABLE "verification_documents" DROP CONSTRAINT IF EXISTS "verification_documents_document_type_check";--> statement-breakpoint
ALTER TABLE "verification_documents"
  ADD CONSTRAINT "verification_documents_document_type_check"
  CHECK ("document_type" IN ('national_card', 'selfie', 'license', 'certificate', 'education', 'experience', 'professional_experience', 'business'));--> statement-breakpoint
