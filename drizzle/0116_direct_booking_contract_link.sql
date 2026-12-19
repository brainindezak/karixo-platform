-- Additive booking-to-contract link. Existing booking payment/escrow behavior is not rewritten.
--> statement-breakpoint
ALTER TABLE public.service_contracts ALTER COLUMN request_id DROP NOT NULL;--> statement-breakpoint
ALTER TABLE public.service_contracts ADD COLUMN booking_id text;--> statement-breakpoint
ALTER TABLE public.service_contracts ADD CONSTRAINT service_contracts_booking_id_bookings_id_fk
  FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE public.service_contracts ADD CONSTRAINT service_contracts_exactly_one_origin_check
  CHECK ((request_id IS NOT NULL) <> (booking_id IS NOT NULL));--> statement-breakpoint
CREATE UNIQUE INDEX service_contracts_booking_id_unique ON public.service_contracts(booking_id) WHERE booking_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX idx_service_contracts_booking_id ON public.service_contracts(booking_id);--> statement-breakpoint
GRANT INSERT (id,request_id,booking_id,offer_id,customer_user_id,specialist_id,total_amount,amount_minor,currency,
  customer_fee,specialist_fee,platform_fee,customer_payable,specialist_net,fee_policy_id,fee_policy_version,
  payment_mode,contact_unlock_rule,refund_policy_version,dispute_policy_version,payment_terms,status)
  ON public.service_contracts TO karixo_runtime;--> statement-breakpoint

-- A direct booking contract can only be created for the authenticated customer’s
-- own, server-created direct booking and its selected specialist.
DROP POLICY IF EXISTS karixo_service_contracts_runtime_insert ON public.service_contracts;--> statement-breakpoint
CREATE POLICY karixo_service_contracts_runtime_insert ON public.service_contracts
  FOR INSERT TO karixo_runtime WITH CHECK (
    customer_user_id = public.karixo_rls_user_id()
    AND (
      (request_id IS NOT NULL AND booking_id IS NULL AND EXISTS (
        SELECT 1 FROM public.requests r JOIN public.offers o ON o.id = r.selected_offer_id
        WHERE r.id = request_id AND r.user_id = customer_user_id
          AND r.selected_specialist_id = specialist_id AND o.id = offer_id
          AND o.request_id = r.id AND o.specialist_id = specialist_id AND o.status = 'accepted'
      ))
      OR
      (request_id IS NULL AND offer_id IS NULL AND booking_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.bookings b WHERE b.id = booking_id
          AND b.user_id = customer_user_id AND b.specialist_id = specialist_id
          AND b.booking_type = 'direct' AND b.status NOT IN ('cancelled','rejected','expired')
      ))
    )
  );--> statement-breakpoint

-- Preserve participant scoping for amount versions for both contract origins.
DROP POLICY IF EXISTS karixo_contract_amount_versions_select ON public.contract_amount_versions;--> statement-breakpoint
CREATE POLICY karixo_contract_amount_versions_select ON public.contract_amount_versions
  FOR SELECT TO karixo_runtime USING (
    public.karixo_rls_finance_staff()
    OR EXISTS (SELECT 1 FROM public.service_contracts c JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
      WHERE c.id=contract_id AND (c.customer_user_id=public.karixo_rls_user_id() OR sp.user_id=public.karixo_rls_user_id()))
  );--> statement-breakpoint
DROP POLICY IF EXISTS karixo_contract_amount_versions_insert ON public.contract_amount_versions;--> statement-breakpoint
CREATE POLICY karixo_contract_amount_versions_insert ON public.contract_amount_versions
  FOR INSERT TO karixo_runtime WITH CHECK (
    proposed_by_user_id=public.karixo_rls_user_id() AND status='pending'
    AND EXISTS (SELECT 1 FROM public.service_contracts c JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
      WHERE c.id=contract_id AND c.status='active'
        AND (c.customer_user_id=public.karixo_rls_user_id() OR sp.user_id=public.karixo_rls_user_id()))
  );--> statement-breakpoint
DROP POLICY IF EXISTS karixo_contract_amount_versions_update ON public.contract_amount_versions;--> statement-breakpoint
CREATE POLICY karixo_contract_amount_versions_update ON public.contract_amount_versions
  FOR UPDATE TO karixo_runtime USING (
    status='pending' AND EXISTS (SELECT 1 FROM public.service_contracts c JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
      WHERE c.id=contract_id AND (c.customer_user_id=public.karixo_rls_user_id() OR sp.user_id=public.karixo_rls_user_id()))
  ) WITH CHECK (status IN ('pending','approved','rejected','disputed','superseded'));--> statement-breakpoint

-- Trigger-side existence check must see an issued invoice despite invoice RLS;
-- limit the SECURITY DEFINER result to a contract participant or finance staff.
CREATE OR REPLACE FUNCTION public.karixo_contract_has_commission_invoice(p_contract_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.commission_invoices i
    JOIN public.service_contracts c ON c.id=i.contract_id
    JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
    WHERE i.contract_id=p_contract_id
      AND (c.customer_user_id=public.karixo_rls_user_id()
        OR sp.user_id=public.karixo_rls_user_id()
        OR public.karixo_rls_finance_staff())
  );
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_contract_has_commission_invoice(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_contract_has_commission_invoice(text) TO karixo_runtime;--> statement-breakpoint

-- One guard handles both request workflows and direct booking workflows.
CREATE OR REPLACE FUNCTION public.karixo_contract_amount_version_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog, public, pg_temp AS $function$
DECLARE
  v_contract record;
  v_actor text := public.karixo_rls_user_id();
  v_customer_changed boolean;
  v_specialist_changed boolean;
BEGIN
  SELECT c.customer_user_id, sp.user_id AS specialist_user_id, c.status, c.currency,
         COALESCE(r.status::text,b.status::text) AS workflow_status
    INTO v_contract FROM public.service_contracts c
    JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
    LEFT JOIN public.requests r ON r.id=c.request_id
    LEFT JOIN public.bookings b ON b.id=c.booking_id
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
    IF public.karixo_contract_has_commission_invoice(NEW.contract_id) THEN
      RAISE EXCEPTION 'contract amount is locked by an issued commission invoice' USING ERRCODE='23514';
    END IF;
    IF NEW.amount_kind='final' AND NEW.service_outcome IN ('completed','partial')
       AND v_contract.workflow_status NOT IN ('service_completed','customer_confirmed','waiting_settlement','settled','completed') THEN
      RAISE EXCEPTION 'service completion is required before final amount' USING ERRCODE='23514';
    END IF;
    IF NEW.amount_kind='final' AND NEW.service_outcome='cancelled' AND v_contract.workflow_status <> 'cancelled' THEN
      RAISE EXCEPTION 'cancelled workflow is required for cancellation amount' USING ERRCODE='23514';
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
  IF OLD.status <> 'pending' THEN RAISE EXCEPTION 'only a pending amount version can transition' USING ERRCODE='23514'; END IF;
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
      RAISE EXCEPTION 'both parties must approve the amount' USING ERRCODE='23514';
    END IF;
    IF NEW.status='pending' AND NEW.customer_approved_at IS NOT NULL AND NEW.specialist_approved_at IS NOT NULL THEN
      RAISE EXCEPTION 'fully approved amount version must be finalized' USING ERRCODE='23514';
    END IF;
    IF NEW.status='approved' AND NEW.amount_kind='final' AND NEW.service_outcome IN ('completed','partial')
       AND v_contract.workflow_status NOT IN ('service_completed','customer_confirmed','waiting_settlement','settled','completed') THEN
      RAISE EXCEPTION 'service completion is required before final amount approval' USING ERRCODE='23514';
    END IF;
    IF NEW.status='approved' AND NEW.amount_kind='final' AND NEW.service_outcome='cancelled'
       AND v_contract.workflow_status <> 'cancelled' THEN
      RAISE EXCEPTION 'cancelled workflow is required for cancellation amount approval' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF v_customer_changed OR v_specialist_changed THEN RAISE EXCEPTION 'decision cannot include an approval timestamp' USING ERRCODE='23514'; END IF;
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
         sp.user_id AS specialist_user_id,COALESCE(r.status::text,b.status::text) AS workflow_status
    INTO v_contract FROM public.service_contracts c
    JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
    LEFT JOIN public.requests r ON r.id=c.request_id
    LEFT JOIN public.bookings b ON b.id=c.booking_id WHERE c.id=NEW.contract_id;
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
     OR v_contract.workflow_status NOT IN ('service_completed','customer_confirmed','waiting_settlement','settled','completed')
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
     OR NEW.visit_fee_minor<>v_amount.visit_fee_minor
     OR NEW.commission_base_minor<>v_base
     OR NEW.issued_at IS NULL
     OR NEW.due_at<>NEW.issued_at+make_interval(hours=>v_policy.commission_invoice_due_hours)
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
