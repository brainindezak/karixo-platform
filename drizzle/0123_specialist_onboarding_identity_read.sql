-- Owner-bound read of the locked onboarding identity values.
--
-- Migration 0080 deliberately grants karixo_runtime / karixo_backend_api only
-- SELECT(specialist_id,address,onboarding_state,profile_completion_score,
-- last_verification_at) on specialist_private_profiles — national_code and
-- birth_date are never column-readable through generic queries, and that
-- boundary must not be widened. The integrated onboarding flow nevertheless
-- needs the specialist's OWN locked national code / birth date (masked
-- display, locked-value comparisons, PersonInfo inputs). This single-purpose
-- signed RPC returns exactly those two values for exactly the authenticated
-- owner (signature + specialist<->user binding + RLS identity audience),
-- mirroring karixo_specialist_onboarding_record_identity from 0122. No new
-- table/column grants are issued and RLS policies are untouched.
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_specialist_onboarding_read_identity(
  p_specialist_id text, p_user_id text, p_xid bigint, p_nonce uuid, p_signature text)
RETURNS TABLE(national_code text, birth_date timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE payload text;
BEGIN
  IF p_specialist_id IS NULL OR length(p_specialist_id) NOT BETWEEN 1 AND 255
     OR p_user_id IS NULL OR length(p_user_id) NOT BETWEEN 1 AND 255
     OR p_xid <> txid_current() OR p_nonce IS NULL THEN
    RAISE EXCEPTION 'invalid specialist onboarding identity read proof' USING ERRCODE='42501';
  END IF;
  IF public.karixo_rls_user_id() IS NOT NULL AND public.karixo_rls_user_id() <> p_user_id THEN
    RAISE EXCEPTION 'onboarding identity read audience mismatch' USING ERRCODE='42501';
  END IF;
  payload := 'karixo.specialist.onboarding.identity.read.v1'
    || '|' || p_xid::text || '|' || p_nonce::text || '|' || p_specialist_id || '|' || p_user_id;
  IF NOT public.karixo_rls_verify_signature(payload, p_signature) THEN
    RAISE EXCEPTION 'invalid specialist onboarding identity read signature' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.specialist_profiles sp
    JOIN public.users u ON u.id = sp.user_id
    WHERE sp.id = p_specialist_id AND u.id = p_user_id AND u.role::text = 'specialist'
      AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL
  ) THEN
    RAISE EXCEPTION 'active specialist owner binding required' USING ERRCODE='42501';
  END IF;
  RETURN QUERY
    SELECT spp.national_code, spp.birth_date
    FROM public.specialist_private_profiles spp
    WHERE spp.specialist_id = p_specialist_id;
  RETURN;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_specialist_onboarding_read_identity(text,text,bigint,uuid,text) FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_specialist_onboarding_read_identity(text,text,bigint,uuid,text) TO karixo_runtime;--> statement-breakpoint
DO $specialist_onboarding_identity_read_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_specialist_onboarding_read_identity(text,text,bigint,uuid,text) TO karixo_backend_api;
  END IF;
END
$specialist_onboarding_identity_read_backend$;
