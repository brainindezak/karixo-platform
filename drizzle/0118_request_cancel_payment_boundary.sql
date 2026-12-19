-- A generic request-status transition must not cancel a request while a
-- gateway attempt is pending or any captured/refund/escrow evidence exists.
-- The request row lock is taken by the route before this decision, matching the
-- payment reservation lock order (request → payment) and serializing the
-- cancel-vs-payment-create race. This SECURITY DEFINER helper returns a bounded
-- decision only; the participant cannot read payment or escrow internals.
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_rls_request_payment_boundary(p_request_id text,p_action text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE actor text; r public.requests%ROWTYPE;
BEGIN
  actor:=public.karixo_rls_user_id();
  IF actor IS NULL OR p_request_id IS NULL OR p_action IS NULL THEN
    RAISE EXCEPTION 'verified request identity and action required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO r FROM public.requests x
    WHERE x.id=p_request_id
      AND public.karixo_rls_request_visible(x.id,x.user_id,x.selected_specialist_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'request is not visible to caller' USING ERRCODE='42501'; END IF;
  IF p_action<>'cancel' THEN RETURN NULL; END IF;

  IF EXISTS (SELECT 1 FROM public.payments p
      WHERE p.request_id=r.id AND p.status::text NOT IN ('failed','cancelled'))
     OR EXISTS (SELECT 1 FROM public.transactions t
      WHERE t.request_id=r.id AND t.type='payment')
     OR EXISTS (SELECT 1 FROM public.escrows e WHERE e.request_id=r.id) THEN
    RETURN 'REQUEST_PAYMENT_REVIEW_REQUIRED';
  END IF;
  RETURN NULL;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_request_payment_boundary(text,text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_request_payment_boundary(text,text) TO karixo_runtime;--> statement-breakpoint
DO $request_payment_boundary_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_request_payment_boundary(text,text) TO karixo_backend_api;
  END IF;
END
$request_payment_boundary_backend$;
