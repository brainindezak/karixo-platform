-- Professional trust center (Mission 9): photo kinds, portfolio human
-- review, the persisted professional trust score, and the trust_event
-- notification operation. Additive and backward-compatible: legacy
-- personnel photos are personal photos, legacy portfolio items keep their
-- long-public visibility (review_status backfilled 'approved'), and no
-- applied migration is rewritten.
--> statement-breakpoint
ALTER TABLE public.specialist_personnel_photos
  ADD COLUMN IF NOT EXISTS photo_kind varchar(16) NOT NULL DEFAULT 'personal';--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'specialist_personnel_photos_kind_check'
  ) THEN
    ALTER TABLE public.specialist_personnel_photos
      ADD CONSTRAINT specialist_personnel_photos_kind_check
      CHECK (photo_kind IN ('personal', 'profile'));
  END IF;
END $$;--> statement-breakpoint
-- One pending photo per KIND (a profile photo and a personal photo may each
-- be awaiting review at the same time).
DROP INDEX IF EXISTS public.idx_specialist_personnel_photos_one_pending;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS idx_specialist_personnel_photos_one_pending_kind
  ON public.specialist_personnel_photos (specialist_id, photo_kind)
  WHERE status = 'pending';--> statement-breakpoint
-- Insert policy: kind-branched private-file rules, service-ready required,
-- but identity verification is NO LONGER required — photos are optional
-- trust evidence, not onboarding gates.
DROP POLICY IF EXISTS karixo_specialist_personnel_photos_insert ON public.specialist_personnel_photos;--> statement-breakpoint
CREATE POLICY karixo_specialist_personnel_photos_insert ON public.specialist_personnel_photos FOR INSERT TO karixo_runtime
  WITH CHECK (status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL
  AND public.karixo_rls_specialist_onboarding_service_ready(specialist_id)
  AND (
    (photo_kind='personal' AND EXISTS(
      SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=file_id
      WHERE sp.id=specialist_id AND sp.user_id=public.karixo_rls_user_id() AND f.owner_user_id=sp.user_id
        AND f.bucket='documents' AND lower(f.folder)='personnel-photo' AND f.visibility='private'
        AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
    ))
    OR
    (photo_kind='profile' AND EXISTS(
      SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=file_id
      WHERE sp.id=specialist_id AND sp.user_id=public.karixo_rls_user_id() AND f.owner_user_id=sp.user_id
        AND f.bucket='avatars' AND lower(f.folder) IN ('avatar','avatars','profile')
        AND f.visibility='private'
        AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
    ))
  ));--> statement-breakpoint
-- Portfolio human review. Existing rows were already publicly visible, so
-- the backfill default 'approved' preserves them exactly as-is.
ALTER TABLE public.specialist_portfolio
  ADD COLUMN IF NOT EXISTS review_status varchar(16) NOT NULL DEFAULT 'approved';--> statement-breakpoint
ALTER TABLE public.specialist_portfolio
  ADD COLUMN IF NOT EXISTS reviewed_by text REFERENCES public.users(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE public.specialist_portfolio
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;--> statement-breakpoint
ALTER TABLE public.specialist_portfolio
  ADD COLUMN IF NOT EXISTS rejection_reason text;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'specialist_portfolio_review_state_check'
  ) THEN
    ALTER TABLE public.specialist_portfolio
      ADD CONSTRAINT specialist_portfolio_review_state_check
      CHECK (
        (review_status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL)
        OR (review_status = 'approved' AND rejection_reason IS NULL)
        OR (review_status = 'rejected' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
            AND rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) BETWEEN 5 AND 500)
      );
  END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_specialist_portfolio_review_queue
  ON public.specialist_portfolio (review_status, created_at);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_specialist_portfolio_reviewed_by
  ON public.specialist_portfolio (reviewed_by);--> statement-breakpoint
-- Persisted professional trust score (0-100) with its evidence breakdown.
-- Separate from specialist_private_profiles.profile_completion_score (the
-- 8-item profile-completion figure) and from the marketplace performance
-- score on specialist_profiles.trust_score.
ALTER TABLE public.specialist_private_profiles
  ADD COLUMN IF NOT EXISTS professional_trust_score integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE public.specialist_private_profiles
  ADD COLUMN IF NOT EXISTS professional_trust_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE public.specialist_private_profiles
  ADD COLUMN IF NOT EXISTS professional_trust_updated_at timestamptz;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'specialist_private_profiles_professional_trust_score_check'
  ) THEN
    ALTER TABLE public.specialist_private_profiles
      ADD CONSTRAINT specialist_private_profiles_professional_trust_score_check
      CHECK (professional_trust_score BETWEEN 0 AND 100);
  END IF;
END $$;--> statement-breakpoint
-- trust_event notification operation (professional trust suggestions,
-- review outcomes, technical retry notices). Same signed one-use-nonce
-- machinery as every other operation; only the allowlist grows.
CREATE OR REPLACE FUNCTION public.karixo_rls_create_notification(
  p_id uuid, p_user_id text, p_type public.notification_type, p_title text,
  p_body text, p_link text, p_metadata jsonb, p_operation text,
  p_nonce uuid, p_xid bigint, p_signature text
)
RETURNS SETOF public.notifications
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  actor_id text;
  signed_payload text;
BEGIN
  IF p_operation NOT IN ('chat_message','request_lifecycle','review_event','offer_event',
      'payment_event','withdrawal_event','ticket_event','ticket_routing_system','agent_matchmaking','trust_event')
     OR p_id IS NULL OR p_user_id IS NULL OR p_user_id = '' OR p_title IS NULL
     OR p_nonce IS NULL OR p_xid IS NULL OR p_xid <> txid_current()
     OR p_signature IS NULL OR p_signature !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid notification operation proof' USING ERRCODE='42501';
  END IF;
  actor_id := public.karixo_rls_user_id();
  IF actor_id IS NULL AND p_operation <> 'ticket_routing_system' THEN
    RAISE EXCEPTION 'notification operation requires a verified user or explicit ticket system operation' USING ERRCODE='42501';
  END IF;
  IF actor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.users u WHERE u.id=actor_id AND u.is_active
      AND u.deleted_at IS NULL AND u.suspended_at IS NULL
  ) THEN
    RAISE EXCEPTION 'notification actor is not active' USING ERRCODE='42501';
  END IF;
  signed_payload := jsonb_build_array('karixo.notification.v1',p_xid::text,p_nonce::text,p_id::text,
    p_user_id,p_type::text,p_title,p_body,p_link,coalesce(p_metadata,'{}'::jsonb),p_operation)::text;
  IF public.karixo_rls_verify_signature(signed_payload,p_signature) IS DISTINCT FROM TRUE OR
     public.karixo_rls_consume_signed_proof(p_xid,p_nonce,p_signature) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'invalid notification operation signature' USING ERRCODE='42501';
  END IF;
  RETURN QUERY INSERT INTO public.notifications(id,user_id,type,title,body,link,metadata)
    VALUES (p_id,p_user_id,p_type,p_title,p_body,p_link,coalesce(p_metadata,'{}'::jsonb))
    RETURNING *;
END
$function$;
