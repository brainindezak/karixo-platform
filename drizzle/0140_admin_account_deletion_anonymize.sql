-- Super Admin account deletion (admin-initiated counterpart of 0138 §3):
-- karixo_account_deletion_anonymize_admin is the signed SECURITY DEFINER RPC
-- that lets an ACTIVE SUPER-ADMIN caller anonymize an already-deleted
-- account through the same 0122 identity-write guard path. It mirrors the
-- self-service RPC exactly (same payload binding shape, distinct signature
-- domain) except the RLS-bound caller must be a super-admin instead of the
-- account owner. The API layer additionally requires step-up verification,
-- a recorded reason and typed confirmation before the deletion pipeline may
-- mark the account deleted (deleted_at) — this RPC refuses to run on any
-- account that is not already marked deleted, and can never write a new
-- identity value.
CREATE OR REPLACE FUNCTION public.karixo_account_deletion_anonymize_admin(
  p_user_id text, p_specialist_id text,
  p_xid bigint, p_nonce uuid, p_signature text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE
  payload text;
BEGIN
  IF p_user_id IS NULL OR length(p_user_id) NOT BETWEEN 1 AND 255
     OR (p_specialist_id IS NOT NULL AND length(p_specialist_id) NOT BETWEEN 1 AND 255)
     OR p_xid <> txid_current() OR p_nonce IS NULL THEN
    RAISE EXCEPTION 'invalid account deletion anonymize proof' USING ERRCODE='42501';
  END IF;
  payload := 'karixo.account.deletion.anonymize.admin.v1'
    || '|' || p_xid::text || '|' || p_nonce::text || '|' || p_user_id
    || '|' || coalesce(p_specialist_id, '');
  IF NOT public.karixo_rls_verify_signature(payload, p_signature) THEN
    RAISE EXCEPTION 'invalid account deletion anonymize signature' USING ERRCODE='42501';
  END IF;
  -- The RLS-bound caller must be an ACTIVE super-admin (not merely staff),
  -- and the account must already be marked deleted by the deletion flow.
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=public.karixo_rls_user_id() AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL AND u.role::text='super_admin') THEN
    RAISE EXCEPTION 'account deletion anonymize requires an active super-admin caller' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=p_user_id AND u.deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'account deletion anonymize requires a deleted-at account' USING ERRCODE='42501';
  END IF;
  IF p_specialist_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.specialist_profiles sp
       WHERE sp.id=p_specialist_id AND sp.user_id=p_user_id) THEN
    RAISE EXCEPTION 'account deletion anonymize specialist mismatch' USING ERRCODE='42501';
  END IF;

  PERFORM set_config('app.karixo_identity_write', 'on', true);
  UPDATE public.users
     SET first_name='کاربر حذف‌شده', last_name='', updated_at=now()
   WHERE id=p_user_id;
  IF p_specialist_id IS NOT NULL THEN
    UPDATE public.specialist_private_profiles
       SET national_code=NULL, birth_date=NULL, address=NULL, updated_at=now()
     WHERE specialist_id=p_specialist_id;
  END IF;
  RETURN true;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_account_deletion_anonymize_admin(text,text,bigint,uuid,text) FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_account_deletion_anonymize_admin(text,text,bigint,uuid,text) TO karixo_runtime;--> statement-breakpoint
DO $deletion_anonymize_admin_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_account_deletion_anonymize_admin(text,text,bigint,uuid,text) TO karixo_backend_api;
  END IF;
END
$deletion_anonymize_admin_backend$;--> statement-breakpoint

-- ─── Super-admin row access for the deletion pipeline ──────────────────────
-- The shared deletion pipeline runs under the ACTING super-admin's RLS
-- identity (the admin anonymize RPC requires it). Most account-owned tables
-- only carry owner-scoped policies, which would hide the target's rows from
-- the obligation checks and silently skip cleanup writes. These permissive
-- policies open exactly the pipeline's tables to an active super-admin —
-- no broader than the deletion endpoint's own authority.
CREATE OR REPLACE FUNCTION public.karixo_rls_is_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.users u WHERE u.id=public.karixo_rls_user_id()
    AND u.role::text='super_admin' AND u.is_active
    AND u.deleted_at IS NULL AND u.suspended_at IS NULL)
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_is_super_admin() FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_is_super_admin() TO karixo_runtime;--> statement-breakpoint
DO $super_admin_helper_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_is_super_admin() TO karixo_backend_api;
  END IF;
END
$super_admin_helper_backend$;--> statement-breakpoint

DO $super_admin_deletion_policies$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'notifications','sessions','favorites','client_profiles','specialist_profiles',
    'requests','offers','specialist_invitations','bookings','disputes',
    'contract_cancellations','commission_invoices','account_deletions'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS karixo_super_admin_deletion ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY karixo_super_admin_deletion ON public.%I FOR ALL TO karixo_runtime '
      || 'USING (public.karixo_rls_is_super_admin()) WITH CHECK (public.karixo_rls_is_super_admin())', t);
    IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
      EXECUTE format('DROP POLICY IF EXISTS karixo_super_admin_deletion_backend ON public.%I', t);
      EXECUTE format(
        'CREATE POLICY karixo_super_admin_deletion_backend ON public.%I FOR ALL TO karixo_backend_api '
        || 'USING (public.karixo_rls_is_super_admin()) WITH CHECK (public.karixo_rls_is_super_admin())', t);
    END IF;
  END LOOP;
END
$super_admin_deletion_policies$;--> statement-breakpoint
