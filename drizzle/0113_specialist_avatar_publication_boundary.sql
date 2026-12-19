-- Specialist photos have no reviewer-approved public-promotion workflow yet.
-- Fail closed at the stored-file/RLS boundary as well as in upload/profile APIs.
-- Historical rows are preserved; specialist-owned public avatar rows are simply
-- no longer readable through the application database role.
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_rls_is_specialist_account(p_user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
     WHERE u.id = p_user_id AND u.role::text = 'specialist'
  )
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_is_specialist_account(text) FROM PUBLIC, authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_is_specialist_account(text) TO karixo_runtime;--> statement-breakpoint
CREATE POLICY karixo_specialist_avatar_public_select_guard
  ON public.stored_files AS RESTRICTIVE FOR SELECT TO karixo_runtime
  USING (NOT (bucket = 'avatars' AND visibility = 'public'
    AND public.karixo_rls_is_specialist_account(owner_user_id)));--> statement-breakpoint
CREATE POLICY karixo_specialist_avatar_public_insert_guard
  ON public.stored_files AS RESTRICTIVE FOR INSERT TO karixo_runtime
  WITH CHECK (NOT (bucket = 'avatars' AND visibility = 'public'
    AND public.karixo_rls_is_specialist_account(owner_user_id)));--> statement-breakpoint
DO $specialist_avatar_backend_guard$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_is_specialist_account(text) TO karixo_backend_api;
    EXECUTE 'CREATE POLICY karixo_specialist_avatar_backend_public_select_guard ON public.stored_files AS RESTRICTIVE FOR SELECT TO karixo_backend_api USING (NOT (bucket = ''avatars'' AND visibility = ''public'' AND public.karixo_rls_is_specialist_account(owner_user_id)))';
    EXECUTE 'CREATE POLICY karixo_specialist_avatar_backend_public_insert_guard ON public.stored_files AS RESTRICTIVE FOR INSERT TO karixo_backend_api WITH CHECK (NOT (bucket = ''avatars'' AND visibility = ''public'' AND public.karixo_rls_is_specialist_account(owner_user_id)))';
  END IF;
END
$specialist_avatar_backend_guard$;
