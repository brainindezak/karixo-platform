-- Versioned commercial commission policy scopes. Preserve all existing rows;
-- the 5% global policy is a new version and is only used for new contracts.
--> statement-breakpoint
ALTER TABLE public.fee_policies ADD COLUMN IF NOT EXISTS specialist_id text;--> statement-breakpoint
ALTER TABLE public.fee_policies ADD COLUMN IF NOT EXISTS priority integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE public.fee_policies ADD COLUMN IF NOT EXISTS change_reason text;--> statement-breakpoint
ALTER TABLE public.fee_policies ADD COLUMN IF NOT EXISTS commission_invoice_due_hours integer NOT NULL DEFAULT 48;--> statement-breakpoint
ALTER TABLE public.fee_policies ADD COLUMN IF NOT EXISTS commission_grace_hours integer;--> statement-breakpoint
ALTER TABLE public.fee_policies ADD COLUMN IF NOT EXISTS visit_fee_commissionable boolean NOT NULL DEFAULT false;--> statement-breakpoint
-- Scoped policies must never silently become broader when their target is
-- deleted. Historical rows stay intact and block catalog/profile deletion.
ALTER TABLE public.fee_policies DROP CONSTRAINT IF EXISTS fee_policies_specialist_id_fk;--> statement-breakpoint
ALTER TABLE public.fee_policies ADD CONSTRAINT fee_policies_specialist_id_fk
  FOREIGN KEY (specialist_id) REFERENCES public.specialist_profiles(id) ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE public.fee_policies DROP CONSTRAINT IF EXISTS fee_policies_category_id_categories_id_fk;--> statement-breakpoint
ALTER TABLE public.fee_policies ADD CONSTRAINT fee_policies_category_id_categories_id_fk
  FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE public.fee_policies DROP CONSTRAINT IF EXISTS fee_policies_service_id_services_id_fk;--> statement-breakpoint
ALTER TABLE public.fee_policies ADD CONSTRAINT fee_policies_service_id_services_id_fk
  FOREIGN KEY (service_id) REFERENCES public.services(id) ON DELETE RESTRICT;--> statement-breakpoint

-- Contract evidence and its selected offer are never removed by catalog/request
-- cleanup; deletion must be an explicit, separately governed retention action.
ALTER TABLE public.service_contracts DROP CONSTRAINT IF EXISTS service_contracts_request_id_requests_id_fk;--> statement-breakpoint
ALTER TABLE public.service_contracts ADD CONSTRAINT service_contracts_request_id_requests_id_fk
  FOREIGN KEY (request_id) REFERENCES public.requests(id) ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE public.service_contracts DROP CONSTRAINT IF EXISTS service_contracts_offer_id_offers_id_fk;--> statement-breakpoint
ALTER TABLE public.service_contracts ADD CONSTRAINT service_contracts_offer_id_offers_id_fk
  FOREIGN KEY (offer_id) REFERENCES public.offers(id) ON DELETE RESTRICT;--> statement-breakpoint
DO $fee_scope_check$
BEGIN
  ALTER TABLE public.fee_policies ADD CONSTRAINT fee_policies_specialist_scope_check
    CHECK (specialist_id IS NULL OR (category_id IS NULL AND service_id IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END
$fee_scope_check$;--> statement-breakpoint
DO $fee_policy_bounds$
BEGIN
  ALTER TABLE public.fee_policies ADD CONSTRAINT fee_policies_commission_due_bounds
    CHECK (commission_invoice_due_hours BETWEEN 1 AND 720
      AND (commission_grace_hours IS NULL OR commission_grace_hours BETWEEN 0 AND 720)
      AND priority BETWEEN -1000 AND 1000);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$fee_policy_bounds$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_fee_policies_specialist_id ON public.fee_policies(specialist_id);--> statement-breakpoint

-- New global baseline. Do not update fee_policy_default_v1 or any contract
-- snapshot. Version is allocated from existing history during migration.
WITH next_version AS (
  SELECT coalesce(max(version), 0) + 1 AS version FROM public.fee_policies
)
INSERT INTO public.fee_policies (
  id, version, name, customer_fee_type, customer_fee_value,
  specialist_fee_type, specialist_fee_value, min_fee, max_fee,
  currency, effective_from, effective_until, is_active,
  priority, change_reason, commission_invoice_due_hours,
  commission_grace_hours, visit_fee_commissionable
)
SELECT 'fee_policy_v' || version, version,
  'سیاست پایه کمیسیون متخصص ۵٪', 'percentage', 0,
  'percentage', 5, 0, NULL, 'TOMAN', statement_timestamp(), NULL, true,
  0, 'New non-retroactive commercial baseline; existing policies and contract snapshots retained',
  48, NULL, false
FROM next_version
WHERE NOT EXISTS (
  SELECT 1 FROM public.fee_policies
  WHERE category_id IS NULL AND service_id IS NULL AND specialist_id IS NULL
    AND specialist_fee_type = 'percentage' AND specialist_fee_value = 5
    AND is_active AND effective_from <= statement_timestamp()
    AND (effective_until IS NULL OR effective_until > statement_timestamp())
);--> statement-breakpoint

-- Readable policy catalog; mutations require the authenticated finance role.
-- No UPDATE/DELETE policy is created: changes are append-only new versions.
ALTER TABLE public.fee_policies ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS karixo_fee_policies_runtime_read ON public.fee_policies;--> statement-breakpoint
CREATE POLICY karixo_fee_policies_runtime_read ON public.fee_policies
  FOR SELECT TO karixo_runtime USING (true);--> statement-breakpoint
DROP POLICY IF EXISTS karixo_fee_policies_runtime_insert ON public.fee_policies;--> statement-breakpoint
CREATE POLICY karixo_fee_policies_runtime_insert ON public.fee_policies
  FOR INSERT TO karixo_runtime WITH CHECK (public.karixo_rls_finance_staff());--> statement-breakpoint

-- Contract snapshots are immutable to application roles. Participants and
-- finance staff may read; a contract can be inserted only from its accepted
-- offer and selected request, under the customer identity.
ALTER TABLE public.service_contracts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS karixo_service_contracts_runtime_read ON public.service_contracts;--> statement-breakpoint
CREATE POLICY karixo_service_contracts_runtime_read ON public.service_contracts
  FOR SELECT TO karixo_runtime USING (
    customer_user_id = public.karixo_rls_user_id()
    OR public.karixo_rls_finance_staff()
    OR EXISTS (SELECT 1 FROM public.specialist_profiles sp
      WHERE sp.id = specialist_id AND sp.user_id = public.karixo_rls_user_id())
  );--> statement-breakpoint
DROP POLICY IF EXISTS karixo_service_contracts_runtime_insert ON public.service_contracts;--> statement-breakpoint
CREATE POLICY karixo_service_contracts_runtime_insert ON public.service_contracts
  FOR INSERT TO karixo_runtime WITH CHECK (
    (customer_user_id = public.karixo_rls_user_id() OR public.karixo_rls_finance_staff())
    AND EXISTS (SELECT 1 FROM public.requests r JOIN public.offers o ON o.id = r.selected_offer_id
      WHERE r.id = request_id AND r.user_id = customer_user_id
        AND r.selected_specialist_id = specialist_id AND o.id = offer_id
        AND o.request_id = r.id AND o.specialist_id = specialist_id AND o.status = 'accepted')
  );
