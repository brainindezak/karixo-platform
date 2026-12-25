-- Marketplace-v2 money timing correction: the commission obligation is
-- settled at the specialist's «تأیید پایان خدمت» declaration, NOT at the
-- customer's confirmation. Customer confirmation afterwards only records
-- satisfaction / final closure (and enables review).
--
-- For v2_direct contracts whose latest final amount version is
-- specialist-approved and still pending the customer's confirmation, both
-- the first-project exemption claim and the commission invoice INSERT guard
-- now accept that state as issuable. Bilaterally-approved versions remain
-- issuable exactly as before (legacy v1 flow untouched).
--
-- Amounts can still be corrected after a declaration (customer rejects the
-- declared amount, specialist re-declares): the one-invoice-per-contract
-- UNIQUE is dropped so a superseded unpaid invoice can be voided and a new
-- per-version invoice issued, while historical rows are always preserved.
-- The idempotency key becomes per-revision for replacement invoices (the
-- legacy per-contract key remains accepted for first issuance).
--
-- The first-free amount lock is narrowed accordingly: after a redemption,
-- amount/pricing fields stay frozen, but approval stamps, decisions and a
-- fresh revision following a rejected/disputed amount remain possible.
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_commission_invoice_insert_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_contract record;
  v_amount record;
  v_policy record;
  v_actor text := public.karixo_rls_user_id();
  v_base numeric;
  v_fee numeric;
  v_expected bigint;
BEGIN
  SELECT c.id,c.specialist_id,c.customer_user_id,c.fee_policy_id,c.fee_policy_version,c.currency,c.payment_terms,c.workflow_version,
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
  -- Bilaterally approved (legacy) OR v2_direct specialist declaration awaiting
  -- customer confirmation: in both cases the final amount is specialist-
  -- approved, the workflow is in the completed family, and the amount is
  -- frozen by the amount-version guard.
  IF v_amount.contract_id<>v_contract.id OR v_amount.amount_kind<>'final'
     OR v_contract.workflow_status NOT IN ('service_completed','customer_confirmed','waiting_settlement','settled','completed')
     OR v_amount.service_outcome NOT IN ('completed','partial')
     OR v_amount.specialist_approved_at IS NULL
     OR NOT (
       (v_amount.status='approved' AND v_amount.customer_approved_at IS NOT NULL)
       OR (v_contract.workflow_version='v2_direct' AND v_amount.status='pending' AND v_amount.customer_approved_at IS NULL)
     ) THEN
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
     OR NEW.idempotency_key NOT IN ('commission-invoice:'||NEW.contract_id, 'commission-invoice:'||NEW.contract_id||':'||v_amount.revision::text) THEN
    RAISE EXCEPTION 'invoice identity/idempotency invariant failed' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_try_claim_first_contract_commission(p_contract_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE c record; s public.contract_first_commission_snapshots%ROWTYPE; a record;
  workflow_status text; completion_at timestamptz; has_open_dispute boolean := false;
BEGIN
  SELECT sc.id,sc.specialist_id,sc.customer_user_id,sc.request_id,sc.booking_id,sc.workflow_version,sp.user_id AS specialist_user_id
    INTO c FROM public.service_contracts sc JOIN public.specialist_profiles sp ON sp.id=sc.specialist_id
   WHERE sc.id=p_contract_id;
  IF NOT FOUND OR public.karixo_rls_user_id() IS NULL
     OR public.karixo_rls_user_id() NOT IN (c.customer_user_id,c.specialist_user_id) THEN RETURN false; END IF;
  SELECT v.id,v.status,v.amount_kind,v.service_outcome,v.amount_minor,v.currency,
         v.customer_approved_at,v.specialist_approved_at
    INTO a FROM public.contract_amount_versions v
   WHERE v.contract_id=p_contract_id ORDER BY v.revision DESC LIMIT 1;
  -- Legacy: bilaterally approved final. v2_direct: specialist declaration
  -- (pending, specialist-approved) whose customer confirmation is still
  -- outstanding — the exemption is claimed at declaration together with
  -- the commission obligation it replaces.
  IF NOT FOUND OR a.amount_kind<>'final' OR a.service_outcome NOT IN ('completed','partial')
     OR a.specialist_approved_at IS NULL OR a.amount_minor<=0
     OR NOT (
       (a.status='approved' AND a.customer_approved_at IS NOT NULL)
       OR (c.workflow_version='v2_direct' AND a.status='pending' AND a.customer_approved_at IS NULL)
     ) THEN
    RETURN false;
  END IF;
  SELECT * INTO s FROM public.contract_first_commission_snapshots WHERE contract_id=c.id;
  IF NOT FOUND OR NOT s.eligible OR s.specialist_id<>c.specialist_id OR s.policy_version IS NULL THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('karixo_first_free_specialist:'||c.specialist_id,0));
  IF c.request_id IS NOT NULL THEN
    SELECT r.status::text,r.completed_at INTO workflow_status,completion_at
      FROM public.requests r WHERE r.id=c.request_id FOR UPDATE;
    SELECT EXISTS (SELECT 1 FROM public.disputes d WHERE d.request_id=c.request_id AND d.status<>'closed')
      INTO has_open_dispute;
    IF workflow_status NOT IN ('service_completed','customer_confirmed','waiting_settlement','settled')
       OR completion_at IS NULL OR has_open_dispute THEN RETURN false; END IF;
  ELSIF c.booking_id IS NOT NULL THEN
    SELECT b.status::text,b.completed_at INTO workflow_status,completion_at
      FROM public.bookings b WHERE b.id=c.booking_id FOR UPDATE;
    IF workflow_status NOT IN ('customer_confirmed','waiting_settlement','settled','completed')
       OR completion_at IS NULL THEN RETURN false; END IF;
  ELSE
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM public.commission_invoices i WHERE i.contract_id=c.id) THEN RETURN false; END IF;
  INSERT INTO public.specialist_first_commission_redemptions
    (specialist_id,contract_id,amount_version_id,policy_version,final_amount_minor,currency)
    VALUES(c.specialist_id,c.id,a.id,s.policy_version,a.amount_minor,a.currency)
    ON CONFLICT (specialist_id) DO NOTHING;
  RETURN FOUND;
END
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_first_free_commission_amount_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_latest_status text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.specialist_first_commission_redemptions r
      WHERE r.contract_id=CASE WHEN TG_OP='DELETE' THEN OLD.contract_id ELSE NEW.contract_id END) THEN
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'first-free commission redemption locks contract amounts' USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' THEN
    -- Amounts stay frozen after the free claim, but approval stamps,
    -- decisions and supersede bookkeeping on the claimed version remain
    -- possible (customer confirmation happens after the claim in v2).
    IF NEW.contract_id IS DISTINCT FROM OLD.contract_id
       OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor
       OR NEW.pricing_model IS DISTINCT FROM OLD.pricing_model
       OR NEW.amount_kind IS DISTINCT FROM OLD.amount_kind
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.budget_cap_minor IS DISTINCT FROM OLD.budget_cap_minor
       OR NEW.visit_fee_minor IS DISTINCT FROM OLD.visit_fee_minor
       OR NEW.visit_fee_treatment IS DISTINCT FROM OLD.visit_fee_treatment
       OR NEW.service_outcome IS DISTINCT FROM OLD.service_outcome
       OR NEW.pricing_details IS DISTINCT FROM OLD.pricing_details THEN
      RAISE EXCEPTION 'first-free commission redemption locks contract amounts' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  -- INSERT: a fresh revision is only possible to resolve an amount that the
  -- customer rejected or disputed after the free claim.
  SELECT status::text INTO v_latest_status
    FROM public.contract_amount_versions
   WHERE contract_id=NEW.contract_id ORDER BY revision DESC LIMIT 1;
  IF v_latest_status IN ('rejected','disputed') THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'first-free commission redemption locks contract amounts' USING ERRCODE='23514';
END
$function$;--> statement-breakpoint
ALTER TABLE public.commission_invoices
  DROP CONSTRAINT commission_invoices_contract_id_key;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_contract_amount_version_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
      -- 0137 correction path: a revised final amount may follow a
      -- customer-rejected/disputed declaration while the stale invoice is
      -- still unpaid; bilateral approval then voids+replaces it. A PAID
      -- invoice always locks, and so does any invoice while the latest
      -- version has not been rejected/disputed.
      IF EXISTS (SELECT 1 FROM public.commission_invoices
                  WHERE contract_id=NEW.contract_id AND status='paid')
         OR NOT EXISTS (SELECT 1 FROM public.contract_amount_versions v
                         WHERE v.contract_id=NEW.contract_id
                           AND v.status IN ('rejected','disputed')
                           AND NOT EXISTS (SELECT 1 FROM public.contract_amount_versions newer
                                            WHERE newer.contract_id=v.contract_id AND newer.revision>v.revision))
      THEN
        RAISE EXCEPTION 'contract amount is locked by an issued commission invoice' USING ERRCODE='23514';
      END IF;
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
$function$
;
