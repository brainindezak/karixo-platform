-- Specialist onboarding identity activation (integrated registration flow).
--
-- The two live api.ir inquiries (Shahkar mobile<->national-code match, then
-- PersonInfo) are executed server-side by
-- /api/specialists/me/onboarding-identity. This migration adds the single
-- signed, owner-bound RPC that persists their outcomes atomically:
--   * the national code / birth date locked in step 1 (specialist_private_profiles)
--   * the per-step evidence (specialist_onboarding_identity)
--   * on full success only: the inquiry-derived legal first/last name on
--     public.users plus verification_status='approved', level 'BASIC'.
-- The personnel photo is intentionally NOT part of this activation path.
--
-- The existing immutable-identity trigger gains a transaction-local bypass
-- GUC that ONLY this RPC sets (after signature + owner-binding checks), and a
-- lifetime lock: once national_code/birth_date are set they can never change.
-- A matching trigger locks users.first_name/last_name for every specialist
-- whose live inquiries have ever verified, so the official names stay exactly
-- as PersonInfo returned them (general profile edits included).
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_guard_specialist_private_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $function$
BEGIN
  IF current_setting('app.karixo_identity_write', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF (NEW.national_code IS DISTINCT FROM OLD.national_code AND NEW.national_code IS NOT NULL)
     OR (NEW.birth_date IS DISTINCT FROM OLD.birth_date AND NEW.birth_date IS NOT NULL)
     OR (OLD.national_code IS NOT NULL AND NEW.national_code IS DISTINCT FROM OLD.national_code)
     OR (OLD.birth_date IS NOT NULL AND NEW.birth_date IS DISTINCT FROM OLD.birth_date) THEN
    RAISE EXCEPTION 'specialist identity fields are immutable through runtime SQL' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_guard_specialist_server_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $function$
BEGIN
  IF (NEW.verification_status IS DISTINCT FROM OLD.verification_status OR NEW.verification_level IS DISTINCT FROM OLD.verification_level)
     AND current_setting('app.karixo_identity_write', true) <> 'on'
     AND NOT public.karixo_rls_active_staff() THEN
    RAISE EXCEPTION 'specialist verification requires authorized staff' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_guard_specialist_identity_names()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
BEGIN
  IF current_setting('app.karixo_identity_write', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF (NEW.first_name IS DISTINCT FROM OLD.first_name OR NEW.last_name IS DISTINCT FROM OLD.last_name)
     AND EXISTS (
       SELECT 1 FROM public.specialist_profiles sp
       JOIN public.specialist_onboarding_identity soi ON soi.specialist_id = sp.id
       WHERE sp.user_id = OLD.id
         AND soi.status = 'verified'
         AND soi.shahkar_status = 'verified'
         AND soi.person_info_status = 'verified'
         AND soi.provider_source = 'apiir-live'
         AND soi.provider_case_id IS NOT NULL
         AND soi.verified_at IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'specialist legal name is locked by the identity inquiries' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_guard_specialist_identity_names() FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
DROP TRIGGER IF EXISTS karixo_guard_specialist_identity_names ON public.users;--> statement-breakpoint
CREATE TRIGGER karixo_guard_specialist_identity_names BEFORE UPDATE OF first_name,last_name
ON public.users FOR EACH ROW EXECUTE FUNCTION public.karixo_guard_specialist_identity_names();--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_specialist_onboarding_record_identity(
  p_specialist_id text, p_user_id text, p_national_code text, p_birth_date timestamptz,
  p_status text, p_shahkar_status text, p_person_info_status text, p_provider_source text,
  p_provider_case_id uuid, p_reason_code text, p_verified_at timestamptz, p_expires_at timestamptz,
  p_first_name text, p_last_name text, p_xid bigint, p_nonce uuid, p_signature text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE
  payload text;
  existing_national text;
  existing_birth timestamptz;
  existing_status text;
  current_first text;
  current_last text;
BEGIN
  -- National code + birth date are nullable ONLY for pre-lock failure
  -- recording (e.g. a Shahkar mismatch on a mistyped code): the evidence row
  -- then records the attempt without locking any identity value. Once set,
  -- the immutability guards below forbid ever changing them.
  IF p_specialist_id IS NULL OR length(p_specialist_id) NOT BETWEEN 1 AND 255
     OR p_user_id IS NULL OR length(p_user_id) NOT BETWEEN 1 AND 255
     OR (p_national_code IS NULL) <> (p_birth_date IS NULL)
     OR (p_national_code IS NOT NULL AND p_national_code !~ '^[0-9]{10}$')
     OR p_status NOT IN ('not_started','pending','verified','rejected','provider_unavailable')
     OR p_shahkar_status NOT IN ('not_started','pending','verified','mismatch','provider_unavailable')
     OR p_person_info_status NOT IN ('not_started','pending','verified','mismatch','provider_unavailable')
     OR p_provider_source NOT IN ('apiir-live','unavailable','synthetic')
     OR (p_reason_code IS NOT NULL AND length(p_reason_code) > 80)
     OR (p_first_name IS NOT NULL AND length(p_first_name) NOT BETWEEN 1 AND 100)
     OR (p_last_name IS NOT NULL AND length(p_last_name) NOT BETWEEN 1 AND 100)
     OR p_xid <> txid_current() OR p_nonce IS NULL THEN
    RAISE EXCEPTION 'invalid specialist onboarding identity proof' USING ERRCODE='42501';
  END IF;
  IF p_status = 'verified' AND (
       p_provider_source <> 'apiir-live'
       OR p_shahkar_status <> 'verified'
       OR p_person_info_status <> 'verified'
       OR p_provider_case_id IS NULL
       OR p_verified_at IS NULL
       OR p_expires_at IS NULL
       OR p_expires_at <= p_verified_at
       OR p_expires_at <= statement_timestamp()
       OR p_national_code IS NULL OR p_birth_date IS NULL
       OR p_first_name IS NULL OR p_last_name IS NULL) THEN
    RAISE EXCEPTION 'verified onboarding identity requires complete live evidence' USING ERRCODE='42501';
  END IF;
  payload := 'karixo.specialist.onboarding.identity.v1'
    || '|' || p_xid::text || '|' || p_nonce::text || '|' || p_specialist_id || '|' || p_user_id
    || '|' || coalesce(p_national_code, '') || '|' || coalesce((extract(epoch FROM p_birth_date) * 1000)::bigint::text, '')
    || '|' || p_status || '|' || p_shahkar_status || '|' || p_person_info_status || '|' || p_provider_source
    || '|' || coalesce(p_provider_case_id::text, '')
    || '|' || coalesce(p_reason_code, '')
    || '|' || coalesce((extract(epoch FROM p_verified_at) * 1000)::bigint::text, '')
    || '|' || coalesce((extract(epoch FROM p_expires_at) * 1000)::bigint::text, '')
    || '|' || coalesce(p_first_name, '') || '|' || coalesce(p_last_name, '');
  IF NOT public.karixo_rls_verify_signature(payload, p_signature) THEN
    RAISE EXCEPTION 'invalid specialist onboarding identity signature' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.specialist_profiles sp
    JOIN public.users u ON u.id = sp.user_id
    WHERE sp.id = p_specialist_id AND u.id = p_user_id AND u.role::text = 'specialist'
      AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL
  ) THEN
    RAISE EXCEPTION 'active specialist owner binding required' USING ERRCODE='42501';
  END IF;
  SELECT spp.national_code, spp.birth_date INTO existing_national, existing_birth
    FROM public.specialist_private_profiles spp WHERE spp.specialist_id = p_specialist_id;
  IF p_national_code IS NOT NULL AND existing_national IS NOT NULL AND existing_national <> p_national_code THEN
    RAISE EXCEPTION 'national code is locked for this account' USING ERRCODE='42501';
  END IF;
  IF p_birth_date IS NOT NULL AND existing_birth IS NOT NULL AND existing_birth <> p_birth_date THEN
    RAISE EXCEPTION 'birth date is locked for this account' USING ERRCODE='42501';
  END IF;
  IF p_national_code IS NULL AND existing_national IS NOT NULL THEN
    RAISE EXCEPTION 'locked national code must be asserted on every later write' USING ERRCODE='42501';
  END IF;
  SELECT soi.status INTO existing_status
    FROM public.specialist_onboarding_identity soi WHERE soi.specialist_id = p_specialist_id;
  IF existing_status = 'verified' AND p_status <> 'verified' THEN
    RAISE EXCEPTION 'verified onboarding identity cannot be downgraded' USING ERRCODE='42501';
  END IF;
  IF p_status = 'verified' THEN
    SELECT u.first_name, u.last_name INTO current_first, current_last FROM public.users u WHERE u.id = p_user_id;
    IF existing_status = 'verified'
       AND (current_first IS DISTINCT FROM p_first_name OR current_last IS DISTINCT FROM p_last_name) THEN
      RAISE EXCEPTION 'inquiry legal name is locked for this account' USING ERRCODE='42501';
    END IF;
  END IF;
  PERFORM set_config('app.karixo_identity_write', 'on', true);
  IF p_national_code IS NOT NULL THEN
    INSERT INTO public.specialist_private_profiles(specialist_id, national_code, birth_date, updated_at)
    VALUES(p_specialist_id, p_national_code, p_birth_date, statement_timestamp())
    ON CONFLICT(specialist_id) DO UPDATE SET
      national_code = EXCLUDED.national_code,
      birth_date = EXCLUDED.birth_date,
      updated_at = statement_timestamp();
  ELSE
    INSERT INTO public.specialist_private_profiles(specialist_id, updated_at)
    VALUES(p_specialist_id, statement_timestamp())
    ON CONFLICT(specialist_id) DO NOTHING;
  END IF;
  INSERT INTO public.specialist_onboarding_identity(
    specialist_id, status, shahkar_status, person_info_status, provider_source, provider_case_id,
    reason_code, last_attempt_at, verified_at, expires_at, updated_at)
  VALUES(p_specialist_id, p_status, p_shahkar_status, p_person_info_status, p_provider_source, p_provider_case_id,
    p_reason_code, statement_timestamp(), p_verified_at, p_expires_at, statement_timestamp())
  ON CONFLICT(specialist_id) DO UPDATE SET
    status = EXCLUDED.status,
    shahkar_status = EXCLUDED.shahkar_status,
    person_info_status = EXCLUDED.person_info_status,
    provider_source = EXCLUDED.provider_source,
    provider_case_id = EXCLUDED.provider_case_id,
    reason_code = EXCLUDED.reason_code,
    last_attempt_at = statement_timestamp(),
    verified_at = EXCLUDED.verified_at,
    expires_at = EXCLUDED.expires_at,
    updated_at = statement_timestamp();
  IF p_status = 'verified' THEN
    UPDATE public.users SET first_name = p_first_name, last_name = p_last_name, updated_at = statement_timestamp()
      WHERE id = p_user_id;
    UPDATE public.specialist_profiles SET verification_status = 'approved', verification_level = 'BASIC',
      updated_at = statement_timestamp() WHERE id = p_specialist_id;
    UPDATE public.specialist_private_profiles SET verification_level_updated_at = statement_timestamp(),
      last_verification_at = p_verified_at, updated_at = statement_timestamp()
      WHERE specialist_id = p_specialist_id;
  END IF;
  PERFORM set_config('app.karixo_identity_write', 'off', true);
  RETURN true;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_specialist_onboarding_record_identity(text,text,text,timestamptz,text,text,text,text,uuid,text,timestamptz,timestamptz,text,text,bigint,uuid,text) FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_specialist_onboarding_record_identity(text,text,text,timestamptz,text,text,text,text,uuid,text,timestamptz,timestamptz,text,text,bigint,uuid,text) TO karixo_runtime;--> statement-breakpoint
DO $specialist_onboarding_identity_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_specialist_onboarding_record_identity(text,text,text,timestamptz,text,text,text,text,uuid,text,timestamptz,timestamptz,text,text,bigint,uuid,text) TO karixo_backend_api;
  END IF;
END
$specialist_onboarding_identity_backend$;
