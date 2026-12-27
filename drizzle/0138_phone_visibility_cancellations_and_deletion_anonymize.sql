-- Supplementary mission (post PR #79):
--  1) Per-user + per-conversation phone visibility in chat. Default OFF:
--     a raw phone number is only ever serialized to the counterpart when the
--     OWNER enabled it (globally, or for that conversation) AND the contract
--     contact-unlock rule passes — see the conversations serializer.
--  2) contract_cancellations: the staged, evidence-preserving cancellation
--     process for ACCEPTED offers/contracts. Pre-start cancellation is a
--     mutual request (reason required, counterpart agrees/rejects/withdraw);
--     post-start it escalates to a dispute; post-declaration it can never be
--     used to evade an issued commission (the API refuses while any
--     non-voided commission invoice exists).
--  3) karixo_account_deletion_anonymize: signed SECURITY DEFINER RPC that is
--     the ONLY runtime path allowed to null the lifetime-locked specialist
--     identity fields (specialist_private_profiles.national_code/birth_date)
--     and the apiir-locked legal names on users, and only for an account the
--     deletion flow has already marked deleted_at. This fixes specialist
--     account deletion, which previously failed closed with 42501 from the
--     0122 immutability guards ("specialist identity fields are immutable
--     through runtime SQL").

-- ─── 1) Phone visibility preferences ────────────────────────────────────────
ALTER TABLE public.users
  ADD COLUMN show_phone_in_chat boolean NOT NULL DEFAULT false;--> statement-breakpoint
-- NULL = inherit the user's global default (show_phone_in_chat).
ALTER TABLE public.conversations
  ADD COLUMN customer_show_phone boolean,
  ADD COLUMN specialist_show_phone boolean;--> statement-breakpoint
-- conversations runtime UPDATE is column-scoped (last_message_at/preview/
-- updated_at): the two new participant-owned override columns need their
-- own column-scoped UPDATE grant for the phone-visibility PATCH.
GRANT UPDATE(customer_show_phone, specialist_show_phone) ON public.conversations TO karixo_runtime;--> statement-breakpoint
DO $conv_phone_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT UPDATE(customer_show_phone, specialist_show_phone) ON public.conversations TO karixo_backend_api;
  END IF;
END
$conv_phone_backend$;--> statement-breakpoint

-- ─── 2) Contract cancellations ──────────────────────────────────────────────
CREATE TABLE public.contract_cancellations (
  id text PRIMARY KEY,
  contract_id text NOT NULL REFERENCES public.service_contracts(id) ON DELETE RESTRICT,
  request_id text REFERENCES public.requests(id) ON DELETE SET NULL,
  booking_id text REFERENCES public.bookings(id) ON DELETE SET NULL,
  customer_user_id text NOT NULL REFERENCES public.users(id),
  specialist_user_id text NOT NULL REFERENCES public.users(id),
  requested_by_user_id text NOT NULL REFERENCES public.users(id),
  requested_by_role varchar(16) NOT NULL,
  reason text NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'pending',
  decided_by_user_id text REFERENCES public.users(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contract_cancellations_status_check
    CHECK (status IN ('pending','withdrawn','rejected','cancelled','dispute_escalated')),
  CONSTRAINT contract_cancellations_role_check
    CHECK (requested_by_role IN ('client','specialist')),
  CONSTRAINT contract_cancellations_reason_check
    CHECK (length(btrim(reason)) >= 5)
);--> statement-breakpoint
CREATE UNIQUE INDEX contract_cancellations_one_pending
  ON public.contract_cancellations(contract_id)
  WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX idx_contract_cancellations_contract
  ON public.contract_cancellations(contract_id, created_at DESC);--> statement-breakpoint
CREATE INDEX idx_contract_cancellations_request
  ON public.contract_cancellations(request_id, created_at DESC);--> statement-breakpoint
CREATE INDEX idx_contract_cancellations_booking
  ON public.contract_cancellations(booking_id);--> statement-breakpoint
CREATE INDEX idx_contract_cancellations_customer
  ON public.contract_cancellations(customer_user_id);--> statement-breakpoint
CREATE INDEX idx_contract_cancellations_specialist
  ON public.contract_cancellations(specialist_user_id);--> statement-breakpoint
CREATE INDEX idx_contract_cancellations_requested_by
  ON public.contract_cancellations(requested_by_user_id);--> statement-breakpoint
CREATE INDEX idx_contract_cancellations_decided_by
  ON public.contract_cancellations(decided_by_user_id);--> statement-breakpoint
ALTER TABLE public.contract_cancellations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY karixo_cancellations_runtime_select ON public.contract_cancellations FOR SELECT TO karixo_runtime
  USING (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id()
    OR public.karixo_rls_has_permission('requests.view'));--> statement-breakpoint
CREATE POLICY karixo_cancellations_runtime_insert ON public.contract_cancellations FOR INSERT TO karixo_runtime
  WITH CHECK (requested_by_user_id=public.karixo_rls_user_id()
    AND (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id()));--> statement-breakpoint
CREATE POLICY karixo_cancellations_runtime_update ON public.contract_cancellations FOR UPDATE TO karixo_runtime
  USING (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id())
  WITH CHECK (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.contract_cancellations TO karixo_runtime;--> statement-breakpoint
DO $cancellations_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    CREATE POLICY karixo_cancellations_backend_select ON public.contract_cancellations FOR SELECT TO karixo_backend_api
      USING (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id()
        OR public.karixo_rls_has_permission('requests.view'));
    CREATE POLICY karixo_cancellations_backend_insert ON public.contract_cancellations FOR INSERT TO karixo_backend_api
      WITH CHECK (requested_by_user_id=public.karixo_rls_user_id()
        AND (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id()));
    CREATE POLICY karixo_cancellations_backend_update ON public.contract_cancellations FOR UPDATE TO karixo_backend_api
      USING (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id())
      WITH CHECK (customer_user_id=public.karixo_rls_user_id() OR specialist_user_id=public.karixo_rls_user_id());
    GRANT SELECT, INSERT, UPDATE ON public.contract_cancellations TO karixo_backend_api;
  END IF;
END
$cancellations_backend$;--> statement-breakpoint

-- ─── 2b) Commission-obligation probe for cancellation guards ───────────────
-- commission_invoices RLS lets only the specialist (or finance staff) read
-- the rows, so a customer-side cancellation guard cannot SELECT them. This
-- narrow SECURITY DEFINER accessor answers only the boolean question, and
-- only to a verified participant of the contract (or finance staff): no
-- amounts or invoice rows are exposed.
CREATE OR REPLACE FUNCTION public.karixo_contract_has_commission_obligation(p_contract_id text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE
  v_customer text;
  v_specialist_user text;
BEGIN
  IF p_contract_id IS NULL OR length(p_contract_id) NOT BETWEEN 1 AND 255 THEN
    RETURN false;
  END IF;
  SELECT c.customer_user_id, sp.user_id INTO v_customer, v_specialist_user
    FROM public.service_contracts c
    JOIN public.specialist_profiles sp ON sp.id = c.specialist_id
    WHERE c.id = p_contract_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF public.karixo_rls_user_id() IS DISTINCT FROM v_customer
     AND public.karixo_rls_user_id() IS DISTINCT FROM v_specialist_user
     AND NOT public.karixo_rls_finance_staff() THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.commission_invoices i
    WHERE i.contract_id = p_contract_id AND i.status::text <> 'voided'
  );
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_contract_has_commission_obligation(text) FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_contract_has_commission_obligation(text) TO karixo_runtime;--> statement-breakpoint
DO $commission_probe_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_contract_has_commission_obligation(text) TO karixo_backend_api;
  END IF;
END
$commission_probe_backend$;--> statement-breakpoint

-- ─── 2c) Owner-scoped notification deletion (account deletion) ─────────────
-- Runtime could only SELECT/UPDATE(is_read) notifications (0066 dropped its
-- owner-delete policy), so the account-deletion cleanup DELETE always failed
-- under the real runtime role. Restore a narrow owner-only DELETE.
DROP POLICY IF EXISTS karixo_notifications_owner_delete ON public.notifications;--> statement-breakpoint
CREATE POLICY karixo_notifications_owner_delete ON public.notifications
  FOR DELETE TO karixo_runtime USING (user_id = public.karixo_rls_user_id());--> statement-breakpoint
GRANT DELETE ON public.notifications TO karixo_runtime;--> statement-breakpoint
DO $notifications_delete_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    DROP POLICY IF EXISTS karixo_notifications_owner_delete_backend ON public.notifications;
    CREATE POLICY karixo_notifications_owner_delete_backend ON public.notifications
      FOR DELETE TO karixo_backend_api USING (user_id = public.karixo_rls_user_id());
    GRANT DELETE ON public.notifications TO karixo_backend_api;
  END IF;
END
$notifications_delete_backend$;--> statement-breakpoint

-- ─── 3) Signed deletion-anonymization RPC ───────────────────────────────────
-- The immutability guards (0122) honor the transaction-local GUC
-- app.karixo_identity_write='on'. This RPC is the only runtime-callable path
-- that sets it, after HMAC proof verification, and only to ANONYMIZE an
-- already-deleted account: it can never write a new identity value.
CREATE OR REPLACE FUNCTION public.karixo_account_deletion_anonymize(
  p_user_id text, p_specialist_id text,
  p_xid bigint, p_nonce uuid, p_signature text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE
  payload text;
BEGIN
  IF p_user_id IS NULL OR length(p_user_id) NOT BETWEEN 1 AND 255
     OR (p_specialist_id IS NOT NULL AND length(p_specialist_id) NOT BETWEEN 1 AND 255)
     OR p_xid <> txid_current() OR p_nonce IS NULL THEN
    RAISE EXCEPTION 'invalid account deletion anonymize proof' USING ERRCODE='42501';
  END IF;
  payload := 'karixo.account.deletion.anonymize.v1'
    || '|' || p_xid::text || '|' || p_nonce::text || '|' || p_user_id
    || '|' || coalesce(p_specialist_id, '');
  IF NOT public.karixo_rls_verify_signature(payload, p_signature) THEN
    RAISE EXCEPTION 'invalid account deletion anonymize signature' USING ERRCODE='42501';
  END IF;
  -- Only an account the deletion flow has already marked deleted may be
  -- anonymized, and the RLS-bound caller must be that account itself.
  IF public.karixo_rls_user_id() IS DISTINCT FROM p_user_id
     OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=p_user_id AND u.deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'account deletion anonymize requires a deleted-at self account' USING ERRCODE='42501';
  END IF;
  IF p_specialist_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.specialist_profiles sp
       WHERE sp.id=p_specialist_id AND sp.user_id=p_user_id) THEN
    RAISE EXCEPTION 'account deletion anonymize specialist mismatch' USING ERRCODE='42501';
  END IF;

  PERFORM set_config('app.karixo_identity_write', 'on', true);
  UPDATE public.users
     SET first_name='کاربر حذف‌شده', last_name='', updated_at=now()
   WHERE id=p_user_id;
  IF p_specialist_id IS NOT NULL THEN
    UPDATE public.specialist_private_profiles
       SET national_code=NULL, birth_date=NULL, address=NULL, updated_at=now()
     WHERE specialist_id=p_specialist_id;
  END IF;
  RETURN true;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_account_deletion_anonymize(text,text,bigint,uuid,text) FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_account_deletion_anonymize(text,text,bigint,uuid,text) TO karixo_runtime;--> statement-breakpoint
DO $deletion_anonymize_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_account_deletion_anonymize(text,text,bigint,uuid,text) TO karixo_backend_api;
  END IF;
END
$deletion_anonymize_backend$;--> statement-breakpoint
