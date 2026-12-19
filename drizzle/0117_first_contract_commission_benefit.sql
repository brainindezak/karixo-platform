-- First qualifying completed contract is exempt from specialist commission.
-- The contract-time eligibility decision and the eventual redemption are
-- immutable, DB-authored records. This feature creates no invoice or payment.
--> statement-breakpoint
CREATE TABLE public.first_contract_commission_policies (
  version integer PRIMARY KEY CHECK (version > 0),
  name varchar(200) NOT NULL,
  enabled boolean NOT NULL,
  effective_from timestamptz NOT NULL,
  effective_until timestamptz,
  change_reason text NOT NULL CHECK (length(btrim(change_reason)) >= 10),
  created_by text REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT first_contract_commission_policy_window CHECK (effective_until IS NULL OR effective_until > effective_from)
);--> statement-breakpoint
CREATE INDEX first_contract_commission_policy_effective_idx
  ON public.first_contract_commission_policies(effective_from, version);--> statement-breakpoint
CREATE INDEX first_contract_commission_policies_created_by_idx
  ON public.first_contract_commission_policies(created_by);--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.karixo_rls_super_admin()
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
  SELECT EXISTS (SELECT 1 FROM public.users u WHERE u.id=public.karixo_rls_user_id()
    AND u.role::text='super_admin' AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL)
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_super_admin() FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_super_admin() TO karixo_runtime;--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.karixo_first_contract_policy_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE v_expected integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'first-contract incentive policies are append-only' USING ERRCODE='23514';
  END IF;
  IF NOT public.karixo_rls_super_admin() OR NEW.created_by IS DISTINCT FROM public.karixo_rls_user_id() THEN
    RAISE EXCEPTION 'super administrator identity required' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('karixo_first_contract_policy_version',0));
  SELECT coalesce(max(version),0)+1 INTO v_expected FROM public.first_contract_commission_policies;
  IF NEW.version <> v_expected OR NEW.effective_from < clock_timestamp() THEN
    RAISE EXCEPTION 'policy version must append and cannot be backdated' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$function$;--> statement-breakpoint
ALTER TABLE public.first_contract_commission_policies ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY first_contract_commission_policy_select ON public.first_contract_commission_policies
  FOR SELECT TO karixo_runtime USING (public.karixo_rls_finance_staff());--> statement-breakpoint
CREATE POLICY first_contract_commission_policy_insert ON public.first_contract_commission_policies
  FOR INSERT TO karixo_runtime WITH CHECK (public.karixo_rls_super_admin() AND created_by=public.karixo_rls_user_id());--> statement-breakpoint
GRANT SELECT,INSERT ON public.first_contract_commission_policies TO karixo_runtime;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_first_contract_campaign_status()
RETURNS TABLE(policy_version integer,enabled boolean,effective_from timestamptz,effective_until timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
  SELECT p.version,(p.enabled AND p.effective_from<=statement_timestamp()
      AND (p.effective_until IS NULL OR statement_timestamp()<p.effective_until)),p.effective_from,p.effective_until
  FROM public.first_contract_commission_policies p
  WHERE p.effective_from<=statement_timestamp()
  ORDER BY p.effective_from DESC,p.version DESC LIMIT 1
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_first_contract_campaign_status() FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_first_contract_campaign_status() TO karixo_runtime;--> statement-breakpoint

-- Version 1 starts with this migration. Later changes are new dated rows only.
INSERT INTO public.first_contract_commission_policies
  (version,name,enabled,effective_from,effective_until,change_reason,created_by)
VALUES (1,'معافیت کمیسیون اولین قرارداد تکمیل‌شده',true,statement_timestamp(),NULL,
  'Initial versioned first qualifying completed contract benefit',NULL);--> statement-breakpoint
CREATE TRIGGER first_contract_commission_policy_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.first_contract_commission_policies
  FOR EACH ROW EXECUTE FUNCTION public.karixo_first_contract_policy_guard();--> statement-breakpoint

CREATE TABLE public.contract_first_commission_snapshots (
  contract_id text PRIMARY KEY REFERENCES public.service_contracts(id) ON DELETE RESTRICT,
  specialist_id text NOT NULL REFERENCES public.specialist_profiles(id) ON DELETE RESTRICT,
  policy_version integer REFERENCES public.first_contract_commission_policies(version) ON DELETE RESTRICT,
  eligible boolean NOT NULL,
  snapshot_reason varchar(32) NOT NULL CHECK (snapshot_reason IN ('eligible_at_creation','campaign_disabled','campaign_not_started','campaign_expired','already_redeemed')),
  snapshotted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((eligible AND policy_version IS NOT NULL AND snapshot_reason='eligible_at_creation')
      OR (NOT eligible AND snapshot_reason<>'eligible_at_creation'))
);--> statement-breakpoint
CREATE INDEX contract_first_commission_snapshots_specialist_idx
  ON public.contract_first_commission_snapshots(specialist_id,eligible,snapshotted_at);--> statement-breakpoint
CREATE INDEX contract_first_commission_snapshots_policy_version_idx
  ON public.contract_first_commission_snapshots(policy_version);--> statement-breakpoint
ALTER TABLE public.contract_first_commission_snapshots ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY contract_first_commission_snapshots_select ON public.contract_first_commission_snapshots
  FOR SELECT TO karixo_runtime USING (
    public.karixo_rls_finance_staff()
    OR EXISTS (SELECT 1 FROM public.service_contracts c JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
      WHERE c.id=contract_id AND (c.customer_user_id=public.karixo_rls_user_id() OR sp.user_id=public.karixo_rls_user_id()))
  );--> statement-breakpoint
GRANT SELECT ON public.contract_first_commission_snapshots TO karixo_runtime;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_first_commission_snapshot_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $function$
BEGIN RAISE EXCEPTION 'contract eligibility snapshots are immutable' USING ERRCODE='23514'; END
$function$;--> statement-breakpoint
CREATE TRIGGER contract_first_commission_snapshot_immutable
  BEFORE UPDATE OR DELETE ON public.contract_first_commission_snapshots FOR EACH ROW
  EXECUTE FUNCTION public.karixo_first_commission_snapshot_immutable();--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.karixo_snapshot_first_contract_commission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE p public.first_contract_commission_policies%ROWTYPE; v_reason text; v_eligible boolean := false;
BEGIN
  SELECT * INTO p FROM public.first_contract_commission_policies
   WHERE effective_from <= NEW.created_at
   ORDER BY effective_from DESC,version DESC LIMIT 1;
  IF NOT FOUND THEN
    v_reason := 'campaign_not_started';
    INSERT INTO public.contract_first_commission_snapshots(contract_id,specialist_id,policy_version,eligible,snapshot_reason)
      VALUES(NEW.id,NEW.specialist_id,NULL,false,v_reason);
    RETURN NEW;
  END IF;
  IF p.effective_until IS NOT NULL AND p.effective_until <= NEW.created_at THEN
    v_reason := 'campaign_expired';
  ELSIF NOT p.enabled THEN
    v_reason := 'campaign_disabled';
  ELSIF EXISTS (SELECT 1 FROM public.specialist_first_commission_redemptions r WHERE r.specialist_id=NEW.specialist_id) THEN
    v_reason := 'already_redeemed';
  ELSE
    v_reason := 'eligible_at_creation';
    v_eligible := true;
  END IF;
  INSERT INTO public.contract_first_commission_snapshots(contract_id,specialist_id,policy_version,eligible,snapshot_reason)
    VALUES(NEW.id,NEW.specialist_id,p.version,v_eligible,v_reason);
  RETURN NEW;
END
$function$;--> statement-breakpoint

CREATE TABLE public.specialist_first_commission_redemptions (
  specialist_id text PRIMARY KEY REFERENCES public.specialist_profiles(id) ON DELETE RESTRICT,
  contract_id text NOT NULL UNIQUE REFERENCES public.service_contracts(id) ON DELETE RESTRICT,
  amount_version_id uuid NOT NULL UNIQUE REFERENCES public.contract_amount_versions(id) ON DELETE RESTRICT,
  policy_version integer NOT NULL REFERENCES public.first_contract_commission_policies(version) ON DELETE RESTRICT,
  final_amount_minor bigint NOT NULL CHECK (final_amount_minor > 0),
  currency varchar(16) NOT NULL CHECK (currency IN ('TOMAN','IRR')),
  redeemed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);--> statement-breakpoint
CREATE INDEX specialist_first_commission_redemptions_policy_version_idx
  ON public.specialist_first_commission_redemptions(policy_version);--> statement-breakpoint
ALTER TABLE public.specialist_first_commission_redemptions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY specialist_first_commission_redemptions_select ON public.specialist_first_commission_redemptions
  FOR SELECT TO karixo_runtime USING (
    public.karixo_rls_finance_staff()
    OR EXISTS (SELECT 1 FROM public.specialist_profiles sp WHERE sp.id=specialist_id AND sp.user_id=public.karixo_rls_user_id())
    OR EXISTS (SELECT 1 FROM public.service_contracts c WHERE c.id=contract_id AND c.customer_user_id=public.karixo_rls_user_id())
  );--> statement-breakpoint
GRANT SELECT ON public.specialist_first_commission_redemptions TO karixo_runtime;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_first_commission_redemption_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $function$
BEGIN RAISE EXCEPTION 'first-contract commission redemptions are immutable' USING ERRCODE='23514'; END
$function$;--> statement-breakpoint
CREATE TRIGGER specialist_first_commission_redemption_immutable
  BEFORE UPDATE OR DELETE ON public.specialist_first_commission_redemptions FOR EACH ROW
  EXECUTE FUNCTION public.karixo_first_commission_redemption_immutable();--> statement-breakpoint

-- The guarded helper may also be called by the specialist's invoice-retry
-- endpoint. That lets a previously open dispute resolve before the first valid
-- claim without ever accepting client-supplied status or amount data.
CREATE OR REPLACE FUNCTION public.karixo_try_claim_first_contract_commission(p_contract_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE c record; s public.contract_first_commission_snapshots%ROWTYPE; a record;
  workflow_status text; completion_at timestamptz; has_open_dispute boolean := false;
BEGIN
  SELECT v.id,v.status,v.amount_kind,v.service_outcome,v.amount_minor,v.currency,
         v.customer_approved_at,v.specialist_approved_at
    INTO a FROM public.contract_amount_versions v
   WHERE v.contract_id=p_contract_id ORDER BY v.revision DESC LIMIT 1;
  IF NOT FOUND OR a.status<>'approved' OR a.amount_kind<>'final' OR a.service_outcome NOT IN ('completed','partial')
     OR a.customer_approved_at IS NULL OR a.specialist_approved_at IS NULL OR a.amount_minor<=0 THEN
    RETURN false;
  END IF;
  SELECT sc.id,sc.specialist_id,sc.customer_user_id,sc.request_id,sc.booking_id,sp.user_id AS specialist_user_id
    INTO c FROM public.service_contracts sc JOIN public.specialist_profiles sp ON sp.id=sc.specialist_id
   WHERE sc.id=p_contract_id;
  IF NOT FOUND OR public.karixo_rls_user_id() IS NULL
     OR public.karixo_rls_user_id() NOT IN (c.customer_user_id,c.specialist_user_id) THEN RETURN false; END IF;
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
GRANT EXECUTE ON FUNCTION public.karixo_try_claim_first_contract_commission(text) TO karixo_runtime;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_claim_first_contract_commission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status='approved' AND NEW.amount_kind='final' THEN
    PERFORM public.karixo_try_claim_first_contract_commission(NEW.contract_id);
  END IF;
  RETURN NEW;
END
$function$;--> statement-breakpoint
CREATE TRIGGER service_contracts_first_commission_snapshot
  AFTER INSERT ON public.service_contracts FOR EACH ROW
  EXECUTE FUNCTION public.karixo_snapshot_first_contract_commission();--> statement-breakpoint
CREATE TRIGGER contract_amount_versions_first_commission_claim
  AFTER UPDATE OF status ON public.contract_amount_versions FOR EACH ROW
  EXECUTE FUNCTION public.karixo_claim_first_contract_commission();--> statement-breakpoint

-- After an exemption is consumed, lock the agreed amount history from further
-- proposals. A later adjustment must be a separately governed financial case.
CREATE OR REPLACE FUNCTION public.karixo_first_free_commission_amount_lock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.specialist_first_commission_redemptions r
      WHERE r.contract_id=CASE WHEN TG_OP='DELETE' THEN OLD.contract_id ELSE NEW.contract_id END) THEN
    RAISE EXCEPTION 'first-free commission redemption locks contract amounts' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;--> statement-breakpoint
CREATE TRIGGER contract_amount_versions_first_free_amount_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.contract_amount_versions FOR EACH ROW
  EXECUTE FUNCTION public.karixo_first_free_commission_amount_lock();--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.karixo_first_free_commission_invoice_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE c record; workflow_status text; completion_at timestamptz; has_open_dispute boolean := false;
BEGIN
  IF EXISTS (SELECT 1 FROM public.specialist_first_commission_redemptions r WHERE r.contract_id=NEW.contract_id) THEN
    RAISE EXCEPTION 'commission invoice forbidden for first-contract exemption' USING ERRCODE='23514';
  END IF;
  SELECT request_id,booking_id INTO c FROM public.service_contracts WHERE id=NEW.contract_id;
  IF c.request_id IS NOT NULL THEN
    SELECT r.status::text,r.completed_at INTO workflow_status,completion_at
      FROM public.requests r WHERE r.id=c.request_id FOR UPDATE;
    SELECT EXISTS (SELECT 1 FROM public.disputes d WHERE d.request_id=c.request_id AND d.status<>'closed') INTO has_open_dispute;
    IF workflow_status NOT IN ('service_completed','customer_confirmed','waiting_settlement','settled')
       OR completion_at IS NULL OR has_open_dispute THEN
      RAISE EXCEPTION 'completed undisputed marketplace contract required for commission invoice' USING ERRCODE='23514';
    END IF;
  ELSIF c.booking_id IS NOT NULL THEN
    SELECT b.status::text,b.completed_at INTO workflow_status,completion_at
      FROM public.bookings b WHERE b.id=c.booking_id FOR UPDATE;
    IF workflow_status NOT IN ('customer_confirmed','waiting_settlement','settled','completed') OR completion_at IS NULL THEN
      RAISE EXCEPTION 'completed undisputed direct booking required for commission invoice' USING ERRCODE='23514';
    END IF;
  ELSE
    RAISE EXCEPTION 'contract origin required for commission invoice' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$function$;--> statement-breakpoint
CREATE TRIGGER commission_invoice_first_free_guard
  BEFORE INSERT ON public.commission_invoices FOR EACH ROW
  EXECUTE FUNCTION public.karixo_first_free_commission_invoice_guard();--> statement-breakpoint

-- The campaign is seeded once by migration ownership. Runtime can only read;
-- app writes are super-admin-only, append-only, dated and reasoned.
REVOKE ALL ON FUNCTION public.karixo_first_contract_policy_guard() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_snapshot_first_contract_commission() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_first_commission_snapshot_immutable() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_first_commission_redemption_immutable() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_claim_first_contract_commission() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_try_claim_first_contract_commission(text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_try_claim_first_contract_commission(text) TO karixo_runtime;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_first_free_commission_amount_lock() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_first_free_commission_invoice_guard() FROM PUBLIC;--> statement-breakpoint
