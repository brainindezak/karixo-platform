-- Marketplace v2 (direct-payment model): two acquisition channels, one
-- post-acceptance workflow. New contracts snapshot workflow_version='v2_direct':
-- the customer pays the specialist directly (no Karixo payment intent, no
-- escrow), the specialist declares completion + direct receipt, and Karixo
-- charges only its commission (invoiced, paid via Zibal, enforced by lock).
-- Legacy contracts keep workflow_version='v1_escrow' (default for every
-- pre-existing row) and their historical behaviour is untouched.
--
-- Additive only: new columns with safe defaults, two new tables, invitation
-- awareness inside the existing SECURITY DEFINER helpers, and the marketplace
-- view gains the invite_only exclusion. No base RLS policy is widened.
--> statement-breakpoint
ALTER TABLE public.requests
  ADD COLUMN visibility varchar(20) NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public','invite_only')),
  ADD COLUMN source_channel varchar(40) NOT NULL DEFAULT 'public_marketplace'
    CHECK (source_channel IN ('public_marketplace','specialist_search_invitation','mixed_marketplace'));--> statement-breakpoint
ALTER TABLE public.service_contracts
  ADD COLUMN workflow_version varchar(20) NOT NULL DEFAULT 'v1_escrow'
    CHECK (workflow_version IN ('v1_escrow','v2_direct'));--> statement-breakpoint
ALTER TABLE public.commission_invoices
  ADD COLUMN paid_at timestamptz,
  ADD COLUMN paid_via_attempt_id text,
  ADD COLUMN voided_at timestamptz,
  ADD COLUMN void_reason text,
  ADD COLUMN voided_by text REFERENCES public.users(id) ON DELETE RESTRICT;--> statement-breakpoint
GRANT INSERT (visibility, source_channel) ON public.requests TO karixo_runtime;--> statement-breakpoint
GRANT UPDATE (visibility, source_channel) ON public.requests TO karixo_runtime;--> statement-breakpoint
GRANT UPDATE (status, paid_at, paid_via_attempt_id, voided_at, void_reason, voided_by)
  ON public.commission_invoices TO karixo_runtime;--> statement-breakpoint
DO $v2_backend_column_grants$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT INSERT (visibility, source_channel) ON public.requests TO karixo_backend_api;
    GRANT UPDATE (visibility, source_channel) ON public.requests TO karixo_backend_api;
    GRANT UPDATE (status, paid_at, paid_via_attempt_id, voided_at, void_reason, voided_by)
      ON public.commission_invoices TO karixo_backend_api;
  END IF;
END
$v2_backend_column_grants$;--> statement-breakpoint
-- ── Specialist invitations (Path B: specialist-search channel) ─────────────
CREATE TABLE public.specialist_invitations (
  id text PRIMARY KEY,
  request_id text NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
  customer_user_id text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  specialist_id text NOT NULL REFERENCES public.specialist_profiles(id) ON DELETE CASCADE,
  specialist_user_id text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  status varchar(32) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','viewed','declined','expired','withdrawn','closed_after_acceptance')),
  note text,
  expires_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE UNIQUE INDEX specialist_invitations_one_active
  ON public.specialist_invitations(request_id, specialist_id)
  WHERE status IN ('pending','viewed');--> statement-breakpoint
CREATE INDEX idx_specialist_invitations_specialist_status
  ON public.specialist_invitations(specialist_user_id, status, created_at DESC);--> statement-breakpoint
CREATE INDEX idx_specialist_invitations_request
  ON public.specialist_invitations(request_id, created_at DESC);--> statement-breakpoint
ALTER TABLE public.specialist_invitations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY karixo_invitations_runtime_select ON public.specialist_invitations FOR SELECT TO karixo_runtime
  USING (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id()
    OR public.karixo_rls_has_permission('requests.view'));--> statement-breakpoint
CREATE POLICY karixo_invitations_runtime_insert ON public.specialist_invitations FOR INSERT TO karixo_runtime
  WITH CHECK (customer_user_id=public.karixo_rls_user_id()
    AND EXISTS(SELECT 1 FROM public.requests r WHERE r.id=request_id AND r.user_id=public.karixo_rls_user_id())
    AND EXISTS(SELECT 1 FROM public.specialist_profiles sp JOIN public.users u ON u.id=sp.user_id
      WHERE sp.id=specialist_id AND u.id=specialist_user_id AND u.role::text='specialist'
        AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL));--> statement-breakpoint
CREATE POLICY karixo_invitations_runtime_update ON public.specialist_invitations FOR UPDATE TO karixo_runtime
  USING (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id())
  WITH CHECK (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.specialist_invitations TO karixo_runtime;--> statement-breakpoint
DO $v2_invitations_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    CREATE POLICY karixo_invitations_backend_select ON public.specialist_invitations FOR SELECT TO karixo_backend_api
      USING (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id()
        OR public.karixo_rls_has_permission('requests.view'));
    CREATE POLICY karixo_invitations_backend_insert ON public.specialist_invitations FOR INSERT TO karixo_backend_api
      WITH CHECK (customer_user_id=public.karixo_rls_user_id()
        AND EXISTS(SELECT 1 FROM public.requests r WHERE r.id=request_id AND r.user_id=public.karixo_rls_user_id())
        AND EXISTS(SELECT 1 FROM public.specialist_profiles sp JOIN public.users u ON u.id=sp.user_id
          WHERE sp.id=specialist_id AND u.id=specialist_user_id AND u.role::text='specialist'
            AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL));
    CREATE POLICY karixo_invitations_backend_update ON public.specialist_invitations FOR UPDATE TO karixo_backend_api
      USING (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id())
      WITH CHECK (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id());
    GRANT SELECT, INSERT, UPDATE ON public.specialist_invitations TO karixo_backend_api;
  END IF;
END
$v2_invitations_backend$;--> statement-breakpoint
-- ── Commission payment attempts (Zibal, specialist-paid) ───────────────────
CREATE TABLE public.commission_payment_attempts (
  id text PRIMARY KEY,
  invoice_id uuid NOT NULL REFERENCES public.commission_invoices(id) ON DELETE RESTRICT,
  specialist_id text NOT NULL REFERENCES public.specialist_profiles(id) ON DELETE RESTRICT,
  specialist_user_id text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  provider varchar(24) NOT NULL DEFAULT 'zibal',
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency varchar(16) NOT NULL,
  status varchar(32) NOT NULL DEFAULT 'created'
    CHECK (status IN ('created','redirected','callback_received','verifying','succeeded','failed','unknown','reconciliation_required')),
  gateway_ref varchar(255),
  order_id text NOT NULL,
  idempotency_key varchar(220) NOT NULL UNIQUE,
  provider_ref_number varchar(64),
  failure_reason text,
  succeeded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE UNIQUE INDEX commission_payment_attempts_gateway_ref_unique
  ON public.commission_payment_attempts(gateway_ref) WHERE gateway_ref IS NOT NULL;--> statement-breakpoint
CREATE INDEX idx_commission_payment_attempts_invoice
  ON public.commission_payment_attempts(invoice_id, created_at DESC);--> statement-breakpoint
CREATE INDEX idx_commission_payment_attempts_specialist
  ON public.commission_payment_attempts(specialist_user_id, status, created_at DESC);--> statement-breakpoint
ALTER TABLE public.commission_payment_attempts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY karixo_commission_attempts_runtime_select ON public.commission_payment_attempts FOR SELECT TO karixo_runtime
  USING (specialist_user_id=public.karixo_rls_user_id() OR public.karixo_rls_has_permission('finance.transactions.view'));--> statement-breakpoint
CREATE POLICY karixo_commission_attempts_runtime_insert ON public.commission_payment_attempts FOR INSERT TO karixo_runtime
  WITH CHECK (specialist_user_id=public.karixo_rls_user_id());--> statement-breakpoint
CREATE POLICY karixo_commission_attempts_runtime_update ON public.commission_payment_attempts FOR UPDATE TO karixo_runtime
  USING (specialist_user_id=public.karixo_rls_user_id())
  WITH CHECK (specialist_user_id=public.karixo_rls_user_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.commission_payment_attempts TO karixo_runtime;--> statement-breakpoint
DO $v2_attempts_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    CREATE POLICY karixo_commission_attempts_backend_select ON public.commission_payment_attempts FOR SELECT TO karixo_backend_api
      USING (specialist_user_id=public.karixo_rls_user_id() OR public.karixo_rls_has_permission('finance.transactions.view'));
    CREATE POLICY karixo_commission_attempts_backend_insert ON public.commission_payment_attempts FOR INSERT TO karixo_backend_api
      WITH CHECK (specialist_user_id=public.karixo_rls_user_id());
    CREATE POLICY karixo_commission_attempts_backend_update ON public.commission_payment_attempts FOR UPDATE TO karixo_backend_api
      USING (specialist_user_id=public.karixo_rls_user_id())
      WITH CHECK (specialist_user_id=public.karixo_rls_user_id());
    GRANT SELECT, INSERT, UPDATE ON public.commission_payment_attempts TO karixo_backend_api;
  END IF;
END
$v2_attempts_backend$;--> statement-breakpoint
-- ── Invitation-aware definer helpers (no policy widening) ──────────────────
CREATE OR REPLACE FUNCTION public.karixo_rls_request_accepting_offers(p_request_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
  SELECT EXISTS(SELECT 1 FROM public.requests r WHERE r.id=p_request_id
    AND r.status::text IN ('waiting_for_offers','offers_received')
    AND (COALESCE(r.visibility,'public') <> 'invite_only'
      OR public.karixo_rls_has_permission('requests.view')
      OR EXISTS(SELECT 1 FROM public.specialist_invitations i
          JOIN public.specialist_profiles sp ON sp.id=i.specialist_id
          WHERE i.request_id=r.id AND sp.user_id=public.karixo_rls_user_id()
            AND i.status IN ('pending','viewed'))))
$function$;--> statement-breakpoint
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
            AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL)
        AND (COALESCE(r.visibility,'public') <> 'invite_only'
          OR EXISTS(SELECT 1 FROM public.specialist_invitations i
            WHERE i.request_id=r.id AND i.specialist_user_id=public.karixo_rls_user_id()
              AND i.status IN ('pending','viewed')))))
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_rls_commission_attempt_by_track(p_track_id text)
RETURNS TABLE(id text, invoice_id uuid, specialist_id text, specialist_user_id text, provider text,
  amount_minor bigint, currency text, status text, order_id text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
  SELECT a.id, a.invoice_id, a.specialist_id, a.specialist_user_id, a.provider,
    a.amount_minor, a.currency, a.status, a.order_id
  FROM public.commission_payment_attempts a
  WHERE a.gateway_ref=p_track_id
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_rls_my_invitations()
RETURNS TABLE(invitation_id text, note text, invitation_status text, expires_at timestamptz,
  responded_at timestamptz, invitation_created_at timestamptz,
  request_id text, title text, description text, category_id text, service_id text,
  province_id text, city_id text, budget_min numeric, budget_max numeric, is_urgent boolean,
  request_status text, visibility text, source_channel text, preferred_date timestamptz,
  request_created_at timestamptz, customer_first_name varchar, customer_last_name varchar,
  offer_id text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
  SELECT i.id, i.note, i.status, i.expires_at, i.responded_at, i.created_at,
    r.id, r.title, r.description, r.category_id, r.service_id, r.province_id, r.city_id,
    r.budget_min, r.budget_max, r.is_urgent, r.status::text, r.visibility, r.source_channel,
    r.preferred_date, r.created_at, u.first_name, u.last_name,
    (SELECT o.id FROM public.offers o WHERE o.request_id=r.id AND o.specialist_id=i.specialist_id
      AND o.status::text IN ('pending','accepted') ORDER BY o.created_at DESC LIMIT 1)
  FROM public.specialist_invitations i
  JOIN public.requests r ON r.id=i.request_id
  JOIN public.users u ON u.id=i.customer_user_id
  WHERE i.specialist_user_id=public.karixo_rls_user_id()
  ORDER BY i.created_at DESC
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_rls_invited_request_detail(p_request_id text)
RETURNS TABLE(id text, title varchar, description text, category_id text, service_id text,
  province_id text, city_id text, budget_min numeric, budget_max numeric, is_urgent boolean,
  offer_count int, live_offer_count int, status text, created_at timestamptz, preferred_date timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
  SELECT r.id, r.title, r.description, r.category_id, r.service_id, r.province_id, r.city_id,
    r.budget_min, r.budget_max, r.is_urgent, r.offer_count,
    (SELECT COUNT(*)::int FROM public.offers o WHERE o.request_id=r.id AND o.status::text IN ('pending','accepted')),
    r.status::text, r.created_at, r.preferred_date
  FROM public.requests r
  WHERE r.id=p_request_id
    AND r.status::text IN ('waiting_for_offers','offers_received')
    AND EXISTS(SELECT 1 FROM public.specialist_invitations i
      WHERE i.request_id=r.id AND i.specialist_user_id=public.karixo_rls_user_id()
        AND i.status IN ('pending','viewed'))
$function$;--> statement-breakpoint
DO $v2_helper_grants$
BEGIN
  REVOKE ALL ON FUNCTION public.karixo_rls_commission_attempt_by_track(text) FROM PUBLIC,authenticated;
  REVOKE ALL ON FUNCTION public.karixo_rls_my_invitations() FROM PUBLIC,authenticated;
  REVOKE ALL ON FUNCTION public.karixo_rls_invited_request_detail(text) FROM PUBLIC,authenticated;
  GRANT EXECUTE ON FUNCTION public.karixo_rls_commission_attempt_by_track(text) TO karixo_runtime;
  GRANT EXECUTE ON FUNCTION public.karixo_rls_my_invitations() TO karixo_runtime;
  GRANT EXECUTE ON FUNCTION public.karixo_rls_invited_request_detail(text) TO karixo_runtime;
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_commission_attempt_by_track(text) TO karixo_backend_api;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_my_invitations() TO karixo_backend_api;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_invited_request_detail(text) TO karixo_backend_api;
  END IF;
END
$v2_helper_grants$;--> statement-breakpoint
-- ── Marketplace view: invite-only requests never appear publicly ───────────
CREATE OR REPLACE VIEW public.karixo_marketplace_requests WITH (security_barrier=true) AS
  SELECT r.id,r.title,r.description,r.category_id,r.service_id,r.province_id,r.city_id,
    r.budget_min,r.budget_max,r.is_urgent,r.offer_count,
    (SELECT COUNT(*)::int FROM public.offers o WHERE o.request_id=r.id AND o.status::text IN ('pending','accepted')) AS live_offer_count,
    r.status,r.created_at,r.preferred_date
  FROM public.requests r
  WHERE r.status::text IN ('waiting_for_offers','offers_received')
    AND COALESCE(r.visibility,'public') <> 'invite_only'
    AND r.id <> 'req_001'
    AND r.user_id <> ALL(ARRAY['usr_superadmin_dev','usr_verified_specialist_dev','usr_unverified_specialist_dev',
      'usr_customer_dev','usr_support_dev','usr_spc_001','usr_spc_002','usr_spc_003','usr_spc_004',
      'usr_spc_005','usr_spc_006','usr_spc_007','usr_spc_008','usr_spc_009','usr_spc_010',
      'usr_spc_011','usr_spc_012','usr_spc_013','usr_spc_014','usr_spc_015','usr_spc_016']::text[]);--> statement-breakpoint
REVOKE ALL ON public.karixo_marketplace_requests FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT SELECT ON public.karixo_marketplace_requests TO karixo_runtime;--> statement-breakpoint
DO $v2_marketplace_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT SELECT ON public.karixo_marketplace_requests TO karixo_backend_api;
  END IF;
END
$v2_marketplace_backend$;
