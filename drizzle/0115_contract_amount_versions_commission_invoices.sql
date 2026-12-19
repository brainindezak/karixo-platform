-- Bilateral contract amount versions and specialist commission invoices.
-- Historical contract/payment rows are not backfilled or recalculated.
--> statement-breakpoint
CREATE TABLE public.contract_amount_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id text NOT NULL REFERENCES public.service_contracts(id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision > 0),
  pricing_model text NOT NULL CHECK (pricing_model IN ('fixed','estimate','variable','hourly','milestone','inspection')),
  amount_kind text NOT NULL CHECK (amount_kind IN ('estimate','final')),
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency varchar(16) NOT NULL DEFAULT 'TOMAN' CHECK (currency IN ('TOMAN','IRR')),
  budget_cap_minor bigint CHECK (budget_cap_minor IS NULL OR budget_cap_minor >= 0),
  visit_fee_minor bigint NOT NULL DEFAULT 0 CHECK (visit_fee_minor >= 0),
  visit_fee_treatment text NOT NULL DEFAULT 'included' CHECK (visit_fee_treatment IN ('included','additional','waived')),
  service_outcome text NOT NULL DEFAULT 'planned' CHECK (service_outcome IN ('planned','completed','partial','cancelled')),
  pricing_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  proposed_by_user_id text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','disputed','superseded')),
  customer_approved_at timestamptz,
  specialist_approved_at timestamptz,
  decision_by text REFERENCES public.users(id) ON DELETE RESTRICT,
  decision_reason text,
  superseded_by_revision integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contract_amount_versions_revision_unique UNIQUE (contract_id, revision),
  CONSTRAINT contract_amount_versions_final_bounds CHECK (
    (amount_kind <> 'final' OR (pricing_model <> 'estimate' AND service_outcome IN ('completed','partial','cancelled')))
    AND (service_outcome = 'cancelled' OR amount_minor > 0)
    AND (budget_cap_minor IS NULL OR amount_minor <= budget_cap_minor)
    AND (visit_fee_treatment <> 'waived' OR visit_fee_minor = 0)
  ),
  CONSTRAINT contract_amount_versions_decision_fields CHECK (
    (status IN ('rejected','disputed') AND decision_by IS NOT NULL AND length(btrim(coalesce(decision_reason,''))) >= 5)
    OR (status NOT IN ('rejected','disputed') AND decision_by IS NULL AND decision_reason IS NULL)
  ),
  CONSTRAINT contract_amount_versions_approved_requires_two CHECK (
    status <> 'approved' OR (customer_approved_at IS NOT NULL AND specialist_approved_at IS NOT NULL)
  ),
  CONSTRAINT contract_amount_versions_superseded_fields CHECK (
    (status = 'superseded' AND superseded_by_revision IS NOT NULL AND superseded_by_revision > revision)
    OR (status <> 'superseded' AND superseded_by_revision IS NULL)
  )
);--> statement-breakpoint
CREATE UNIQUE INDEX contract_amount_versions_one_pending_per_contract
  ON public.contract_amount_versions(contract_id) WHERE status='pending';--> statement-breakpoint
CREATE INDEX idx_contract_amount_versions_contract_revision
  ON public.contract_amount_versions(contract_id, revision DESC);--> statement-breakpoint
CREATE INDEX idx_contract_amount_versions_proposed_by ON public.contract_amount_versions(proposed_by_user_id);--> statement-breakpoint
CREATE INDEX idx_contract_amount_versions_decision_by ON public.contract_amount_versions(decision_by);--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.karixo_contract_amount_version_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog, public, pg_temp AS $function$
DECLARE
  v_contract record;
  v_actor text := public.karixo_rls_user_id();
  v_customer_changed boolean;
  v_specialist_changed boolean;
BEGIN
  SELECT c.customer_user_id, sp.user_id AS specialist_user_id, c.status, c.currency, r.status AS request_status
    INTO v_contract
    FROM public.service_contracts c
    JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
    JOIN public.requests r ON r.id=c.request_id
   WHERE c.id=NEW.contract_id;
  IF NOT FOUND OR v_contract.status <> 'active' THEN
    RAISE EXCEPTION 'active contract required' USING ERRCODE='23514';
  END IF;
  IF v_actor IS NULL OR v_actor NOT IN (v_contract.customer_user_id,v_contract.specialist_user_id) THEN
    RAISE EXCEPTION 'contract participant required' USING ERRCODE='42501';
  END IF;

  IF NEW.currency IS DISTINCT FROM v_contract.currency THEN
    RAISE EXCEPTION 'amount currency must match frozen contract currency' USING ERRCODE='23514';
  END IF;

  IF TG_OP='INSERT' THEN
    IF NEW.amount_kind='final' AND NEW.service_outcome IN ('completed','partial')
       AND v_contract.request_status NOT IN ('service_completed','customer_confirmed','waiting_settlement','settled') THEN
      RAISE EXCEPTION 'service completion is required before final amount' USING ERRCODE='23514';
    END IF;
    IF NEW.amount_kind='final' AND NEW.service_outcome='cancelled' AND v_contract.request_status <> 'cancelled' THEN
      RAISE EXCEPTION 'cancelled request is required for cancellation amount' USING ERRCODE='23514';
    END IF;
    IF NEW.proposed_by_user_id <> v_actor OR NEW.status <> 'pending'
       OR NEW.customer_approved_at IS NOT NULL OR NEW.specialist_approved_at IS NOT NULL
       OR NEW.decision_by IS NOT NULL OR NEW.decision_reason IS NOT NULL
       OR NEW.superseded_by_revision IS NOT NULL THEN
      RAISE EXCEPTION 'invalid initial amount version' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(NEW.id,NEW.contract_id,NEW.revision,NEW.pricing_model,NEW.amount_kind,NEW.amount_minor,
         NEW.currency,NEW.budget_cap_minor,NEW.visit_fee_minor,NEW.visit_fee_treatment,
         NEW.service_outcome,NEW.pricing_details,NEW.proposed_by_user_id,NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id,OLD.contract_id,OLD.revision,OLD.pricing_model,OLD.amount_kind,OLD.amount_minor,
         OLD.currency,OLD.budget_cap_minor,OLD.visit_fee_minor,OLD.visit_fee_treatment,
         OLD.service_outcome,OLD.pricing_details,OLD.proposed_by_user_id,OLD.created_at) THEN
    RAISE EXCEPTION 'amount version terms are immutable' USING ERRCODE='23514';
  END IF;
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'only a pending amount version can transition' USING ERRCODE='23514';
  END IF;

  v_customer_changed := NEW.customer_approved_at IS DISTINCT FROM OLD.customer_approved_at;
  v_specialist_changed := NEW.specialist_approved_at IS DISTINCT FROM OLD.specialist_approved_at;
  IF NEW.status IN ('pending','approved') THEN
    IF NEW.decision_by IS NOT NULL OR NEW.decision_reason IS NOT NULL OR NEW.superseded_by_revision IS NOT NULL
       OR ((CASE WHEN v_customer_changed THEN 1 ELSE 0 END) + (CASE WHEN v_specialist_changed THEN 1 ELSE 0 END)) <> 1 THEN
      RAISE EXCEPTION 'one explicit participant approval is required per transition' USING ERRCODE='23514';
    END IF;
    IF v_customer_changed AND (v_actor <> v_contract.customer_user_id OR OLD.customer_approved_at IS NOT NULL OR NEW.customer_approved_at IS NULL) THEN
      RAISE EXCEPTION 'customer approval must be explicit and single-use' USING ERRCODE='42501';
    END IF;
    IF v_specialist_changed AND (v_actor <> v_contract.specialist_user_id OR OLD.specialist_approved_at IS NOT NULL OR NEW.specialist_approved_at IS NULL) THEN
      RAISE EXCEPTION 'specialist approval must be explicit and single-use' USING ERRCODE='42501';
    END IF;
    IF NEW.status='approved' AND (NEW.customer_approved_at IS NULL OR NEW.specialist_approved_at IS NULL) THEN
      RAISE EXCEPTION 'both parties must approve the final version' USING ERRCODE='23514';
    END IF;
    IF NEW.status='pending' AND NEW.customer_approved_at IS NOT NULL AND NEW.specialist_approved_at IS NOT NULL THEN
      RAISE EXCEPTION 'fully approved amount version must be finalized' USING ERRCODE='23514';
    END IF;
    IF NEW.status='approved' AND NEW.amount_kind='final' AND NEW.service_outcome IN ('completed','partial')
       AND v_contract.request_status NOT IN ('service_completed','customer_confirmed','waiting_settlement','settled') THEN
      RAISE EXCEPTION 'service completion is required before final amount approval' USING ERRCODE='23514';
    END IF;
    IF NEW.status='approved' AND NEW.amount_kind='final' AND NEW.service_outcome='cancelled'
       AND v_contract.request_status <> 'cancelled' THEN
      RAISE EXCEPTION 'cancelled request is required for cancellation amount approval' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF v_customer_changed OR v_specialist_changed THEN
    RAISE EXCEPTION 'decision cannot include an approval timestamp' USING ERRCODE='23514';
  END IF;
  IF NEW.status IN ('rejected','disputed') THEN
    IF NEW.decision_by IS DISTINCT FROM v_actor OR v_actor NOT IN (v_contract.customer_user_id,v_contract.specialist_user_id)
       OR length(btrim(coalesce(NEW.decision_reason,''))) < 5 OR NEW.superseded_by_revision IS NOT NULL THEN
      RAISE EXCEPTION 'a participant and reason are required for rejection/dispute' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status='superseded' THEN
    IF NEW.decision_by IS NOT NULL OR NEW.decision_reason IS NOT NULL
       OR NEW.superseded_by_revision IS NULL OR NEW.superseded_by_revision <= OLD.revision THEN
      RAISE EXCEPTION 'invalid supersession' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'unsupported amount version transition' USING ERRCODE='23514';
END;
$function$;--> statement-breakpoint
CREATE TRIGGER contract_amount_versions_guard
  BEFORE INSERT OR UPDATE ON public.contract_amount_versions
  FOR EACH ROW EXECUTE FUNCTION public.karixo_contract_amount_version_guard();--> statement-breakpoint

ALTER TABLE public.contract_amount_versions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY karixo_contract_amount_versions_select ON public.contract_amount_versions
  FOR SELECT TO karixo_runtime USING (
    EXISTS (SELECT 1 FROM public.service_contracts c JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
      WHERE c.id=contract_id AND (c.customer_user_id=public.karixo_rls_user_id()
        OR sp.user_id=public.karixo_rls_user_id() OR public.karixo_rls_finance_staff()))
  );--> statement-breakpoint
CREATE POLICY karixo_contract_amount_versions_insert ON public.contract_amount_versions
  FOR INSERT TO karixo_runtime WITH CHECK (
    proposed_by_user_id=public.karixo_rls_user_id() AND status='pending'
    AND EXISTS (SELECT 1 FROM public.service_contracts c JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
      WHERE c.id=contract_id AND c.status='active'
        AND (c.customer_user_id=public.karixo_rls_user_id() OR sp.user_id=public.karixo_rls_user_id()))
  );--> statement-breakpoint
CREATE POLICY karixo_contract_amount_versions_update ON public.contract_amount_versions
  FOR UPDATE TO karixo_runtime USING (
    status='pending' AND EXISTS (SELECT 1 FROM public.service_contracts c JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
      WHERE c.id=contract_id AND (c.customer_user_id=public.karixo_rls_user_id() OR sp.user_id=public.karixo_rls_user_id()))
  ) WITH CHECK (status IN ('pending','approved','rejected','disputed','superseded'));--> statement-breakpoint
GRANT SELECT,INSERT ON public.contract_amount_versions TO karixo_runtime;--> statement-breakpoint
GRANT UPDATE(status,customer_approved_at,specialist_approved_at,decision_by,decision_reason,superseded_by_revision)
  ON public.contract_amount_versions TO karixo_runtime;--> statement-breakpoint

CREATE TABLE public.commission_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number varchar(180) NOT NULL UNIQUE,
  contract_id text NOT NULL UNIQUE REFERENCES public.service_contracts(id) ON DELETE RESTRICT,
  amount_version_id uuid NOT NULL UNIQUE REFERENCES public.contract_amount_versions(id) ON DELETE RESTRICT,
  specialist_id text NOT NULL REFERENCES public.specialist_profiles(id) ON DELETE RESTRICT,
  specialist_user_id text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  fee_policy_id text NOT NULL REFERENCES public.fee_policies(id) ON DELETE RESTRICT,
  fee_policy_version integer NOT NULL,
  fee_type varchar(20) NOT NULL CHECK (fee_type IN ('percentage','fixed')),
  fee_value numeric(15,2) NOT NULL CHECK (fee_value >= 0),
  service_amount_minor bigint NOT NULL CHECK (service_amount_minor >= 0),
  visit_fee_minor bigint NOT NULL CHECK (visit_fee_minor >= 0),
  commission_base_minor bigint NOT NULL CHECK (commission_base_minor > 0),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency varchar(16) NOT NULL CHECK (currency IN ('TOMAN','IRR')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL,
  grace_until timestamptz,
  status varchar(24) NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','overdue','disputed','cancelled','paid')),
  created_by text NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  idempotency_key varchar(220) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commission_invoice_due_after_issue CHECK (due_at >= issued_at),
  CONSTRAINT commission_invoice_grace_after_due CHECK (grace_until IS NULL OR grace_until >= due_at)
);--> statement-breakpoint
CREATE INDEX idx_commission_invoices_specialist_due ON public.commission_invoices(specialist_id,status,due_at);--> statement-breakpoint
CREATE INDEX idx_commission_invoices_contract ON public.commission_invoices(contract_id);--> statement-breakpoint
CREATE INDEX idx_commission_invoices_specialist_user ON public.commission_invoices(specialist_user_id);--> statement-breakpoint
CREATE INDEX idx_commission_invoices_fee_policy ON public.commission_invoices(fee_policy_id);--> statement-breakpoint
CREATE INDEX idx_commission_invoices_created_by ON public.commission_invoices(created_by);--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.karixo_commission_invoice_insert_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog, public, pg_temp AS $function$
DECLARE
  v_contract record;
  v_amount record;
  v_policy record;
  v_actor text := public.karixo_rls_user_id();
  v_base numeric;
  v_fee numeric;
  v_expected bigint;
BEGIN
  SELECT c.id,c.specialist_id,c.customer_user_id,c.fee_policy_id,c.fee_policy_version,c.currency,c.payment_terms,
         sp.user_id AS specialist_user_id,r.status AS request_status
    INTO v_contract FROM public.service_contracts c
    JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
    JOIN public.requests r ON r.id=c.request_id WHERE c.id=NEW.contract_id;
  SELECT * INTO v_amount FROM public.contract_amount_versions WHERE id=NEW.amount_version_id;
  SELECT * INTO v_policy FROM public.fee_policies WHERE id=NEW.fee_policy_id;
  IF NOT FOUND OR v_contract.id IS NULL OR v_amount.id IS NULL OR v_policy.id IS NULL THEN
    RAISE EXCEPTION 'invoice evidence missing' USING ERRCODE='23514';
  END IF;
  IF v_actor IS NULL OR v_actor<>v_contract.specialist_user_id OR NEW.created_by<>v_actor
     OR NEW.specialist_user_id<>v_contract.specialist_user_id OR NEW.specialist_id<>v_contract.specialist_id THEN
    RAISE EXCEPTION 'specialist identity mismatch' USING ERRCODE='42501';
  END IF;
  IF v_amount.contract_id<>v_contract.id OR v_amount.status<>'approved' OR v_amount.amount_kind<>'final'
     OR v_contract.request_status NOT IN ('service_completed','customer_confirmed','waiting_settlement','settled')
     OR v_amount.service_outcome NOT IN ('completed','partial')
     OR v_amount.customer_approved_at IS NULL OR v_amount.specialist_approved_at IS NULL THEN
    RAISE EXCEPTION 'bilaterally approved final service amount required' USING ERRCODE='23514';
  END IF;
  IF NEW.fee_policy_id IS DISTINCT FROM v_contract.fee_policy_id
     OR NEW.fee_policy_version IS DISTINCT FROM v_contract.fee_policy_version
     OR NEW.fee_policy_version IS DISTINCT FROM v_policy.version
     OR v_policy.specialist_fee_type IS DISTINCT FROM NEW.fee_type
     OR v_policy.specialist_fee_value IS DISTINCT FROM NEW.fee_value
     OR NEW.currency IS DISTINCT FROM v_contract.currency
     OR v_policy.currency IS DISTINCT FROM v_contract.currency THEN
    RAISE EXCEPTION 'contract fee snapshot mismatch' USING ERRCODE='23514';
  END IF;
  IF v_amount.visit_fee_treatment='waived' AND v_amount.visit_fee_minor<>0 THEN
    RAISE EXCEPTION 'waived visit fee must be zero' USING ERRCODE='23514';
  END IF;
  v_base := v_amount.amount_minor;
  IF v_amount.visit_fee_treatment='additional' AND v_policy.visit_fee_commissionable THEN
    v_base := v_base + v_amount.visit_fee_minor;
  END IF;
  IF v_base<=0 OR NEW.service_amount_minor<>v_amount.amount_minor
     OR NEW.visit_fee_minor<>v_amount.visit_fee_minor OR NEW.commission_base_minor<>v_base
     OR NEW.issued_at IS NULL OR NEW.due_at<>NEW.issued_at+make_interval(hours=>v_policy.commission_invoice_due_hours)
     OR NEW.grace_until IS DISTINCT FROM (CASE WHEN v_policy.commission_grace_hours IS NULL THEN NULL
          ELSE NEW.due_at+make_interval(hours=>v_policy.commission_grace_hours) END) THEN
    RAISE EXCEPTION 'invoice base or due snapshot mismatch' USING ERRCODE='23514';
  END IF;
  IF NEW.fee_type='percentage' THEN
    v_fee := floor(v_base * round(NEW.fee_value*100) / 10000);
  ELSE
    v_fee := round(NEW.fee_value);
  END IF;
  v_fee := greatest(v_fee,round(v_policy.min_fee));
  IF v_policy.max_fee IS NOT NULL THEN v_fee := least(v_fee,round(v_policy.max_fee)); END IF;
  v_fee := least(v_fee,v_base);
  v_expected := v_fee::bigint;
  IF NEW.amount_minor<>v_expected THEN
    RAISE EXCEPTION 'commission amount does not match immutable policy and final amount' USING ERRCODE='23514';
  END IF;
  IF NEW.status<>'issued' OR NEW.invoice_number<>('karixo-commission-'||NEW.contract_id||'-'||v_amount.revision::text)
     OR NEW.idempotency_key<>('commission-invoice:'||NEW.contract_id) THEN
    RAISE EXCEPTION 'invoice identity/idempotency invariant failed' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;--> statement-breakpoint
CREATE TRIGGER commission_invoice_insert_guard
  BEFORE INSERT ON public.commission_invoices
  FOR EACH ROW EXECUTE FUNCTION public.karixo_commission_invoice_insert_guard();--> statement-breakpoint
ALTER TABLE public.commission_invoices ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY karixo_commission_invoices_select ON public.commission_invoices
  FOR SELECT TO karixo_runtime USING (
    specialist_user_id=public.karixo_rls_user_id() OR public.karixo_rls_finance_staff()
  );--> statement-breakpoint
CREATE POLICY karixo_commission_invoices_insert ON public.commission_invoices
  FOR INSERT TO karixo_runtime WITH CHECK (
    specialist_user_id=public.karixo_rls_user_id() AND status='issued'
    AND EXISTS (SELECT 1 FROM public.specialist_profiles sp WHERE sp.id=specialist_id AND sp.user_id=public.karixo_rls_user_id())
  );--> statement-breakpoint
GRANT SELECT,INSERT ON public.commission_invoices TO karixo_runtime;--> statement-breakpoint
