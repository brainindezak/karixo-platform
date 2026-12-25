-- Narrow definer accessor for invitation target eligibility (v2 channel B).
-- The customer-facing eligibility read cannot use base-table joins under the
-- customer's RLS identity (other users' account rows are not readable), so
-- this accessor returns only (specialist_id, specialist_user_id) for ids
-- whose specialist account is active, not suspended and not deleted.
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_rls_invitable_specialists(p_specialist_ids text[])
RETURNS TABLE(specialist_id text, specialist_user_id text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
  SELECT sp.id, sp.user_id
  FROM public.specialist_profiles sp
  JOIN public.users u ON u.id=sp.user_id
  WHERE sp.id = ANY(p_specialist_ids)
    AND u.role::text='specialist'
    AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL
$function$;--> statement-breakpoint
DO $v2_invitable_grants$
BEGIN
  REVOKE ALL ON FUNCTION public.karixo_rls_invitable_specialists(text[]) FROM PUBLIC,authenticated;
  GRANT EXECUTE ON FUNCTION public.karixo_rls_invitable_specialists(text[]) TO karixo_runtime;
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_invitable_specialists(text[]) TO karixo_backend_api;
  END IF;
END
$v2_invitable_grants$;
