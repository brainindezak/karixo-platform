-- Offer-submission request context (production NOT_FOUND root-cause fix).
--
-- Marketplace discovery reads the safe projection view
-- (karixo_marketplace_requests), but POST /api/offers must re-read the
-- request row (status, service, owner for the notification) under the
-- caller's signed RLS identity. The base-table SELECT policy
-- (karixo_rls_request_visible) intentionally does not expose private
-- columns (street address, account ids) of open marketplace requests to
-- bidding specialists, so that read returned zero rows for a specialist
-- who had not offered yet and the route reported NOT_FOUND — even though
-- the offers INSERT policy already admitted the bid via
-- karixo_rls_request_accepting_offers.
--
-- This narrow SECURITY DEFINER accessor returns only the columns the
-- server needs, and only when the caller may act on the request:
--   * rows already visible through karixo_rls_request_visible (owner,
--     requests.view permission, selected specialist, own offer), or
--   * an open marketplace request (waiting_for_offers / offers_received)
--     when the bound caller is an active specialist account.
-- No policy is widened and base-table privacy is unchanged; per-service
-- qualification remains the separate central gate in the write path.
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_rls_request_offer_context(p_request_id text)
RETURNS TABLE(id text, user_id text, title text, service_id text, status text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
  SELECT r.id, r.user_id, r.title, r.service_id, r.status::text
  FROM public.requests r
  WHERE r.id=p_request_id
    AND (public.karixo_rls_request_visible(r.id,r.user_id,r.selected_specialist_id)
      OR (r.status::text IN ('waiting_for_offers','offers_received')
        AND EXISTS(SELECT 1 FROM public.specialist_profiles sp
          JOIN public.users u ON u.id=sp.user_id
          WHERE u.id=public.karixo_rls_user_id() AND u.role::text='specialist'
            AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL)));
$function$;--> statement-breakpoint
DO $offer_context_grants$
BEGIN
  REVOKE ALL ON FUNCTION public.karixo_rls_request_offer_context(text) FROM PUBLIC,authenticated;
  GRANT EXECUTE ON FUNCTION public.karixo_rls_request_offer_context(text) TO karixo_runtime;
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_request_offer_context(text) TO karixo_backend_api;
  END IF;
END
$offer_context_grants$;
