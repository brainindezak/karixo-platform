-- The 0130 invitation INSERT policies validated the target specialist with
-- EXISTS subqueries over specialist_profiles/users. Under the customer's
-- RLS identity those rows are not visible, so the check spuriously failed.
-- Route the eligibility half through the 0132 definer accessor instead.
-- (Policy replacement only; no table, data or other policy changes.)
--> statement-breakpoint
DROP POLICY IF EXISTS karixo_invitations_runtime_insert ON public.specialist_invitations;--> statement-breakpoint
CREATE POLICY karixo_invitations_runtime_insert ON public.specialist_invitations FOR INSERT TO karixo_runtime
  WITH CHECK (customer_user_id=public.karixo_rls_user_id()
    AND EXISTS(SELECT 1 FROM public.requests r WHERE r.id=request_id AND r.user_id=public.karixo_rls_user_id())
    AND EXISTS(SELECT 1 FROM public.karixo_rls_invitable_specialists(ARRAY[specialist_id]) i
      WHERE i.specialist_id=specialist_id AND i.specialist_user_id=specialist_user_id));--> statement-breakpoint
DO $v2_invitation_insert_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    DROP POLICY IF EXISTS karixo_invitations_backend_insert ON public.specialist_invitations;
    CREATE POLICY karixo_invitations_backend_insert ON public.specialist_invitations FOR INSERT TO karixo_backend_api
      WITH CHECK (customer_user_id=public.karixo_rls_user_id()
        AND EXISTS(SELECT 1 FROM public.requests r WHERE r.id=request_id AND r.user_id=public.karixo_rls_user_id())
        AND EXISTS(SELECT 1 FROM public.karixo_rls_invitable_specialists(ARRAY[specialist_id]) i
          WHERE i.specialist_id=specialist_id AND i.specialist_user_id=specialist_user_id));
    GRANT EXECUTE ON FUNCTION public.karixo_rls_invitable_specialists(text[]) TO karixo_backend_api;
  END IF;
END
$v2_invitation_insert_backend$;
