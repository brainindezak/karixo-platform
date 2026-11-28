-- Apply explicitly as target owner after 0070. Create the NOLOGIN group and
-- enroll only the dedicated nonowner Worker login (never Web or browser roles).
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='karixo_worker' AND NOT (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN
    RAISE EXCEPTION 'safe worker group required';
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','karixo_backend_api') AND pg_has_role(oid,'karixo_worker','MEMBER')) THEN
    RAISE EXCEPTION 'interactive role may not inherit worker group';
  END IF;
END $$;
GRANT USAGE ON SCHEMA public, karixo_ops TO karixo_worker;
GRANT SELECT ON karixo_ops.managed_target TO karixo_worker;
GRANT SELECT,INSERT,UPDATE ON public.release_jobs, public.release_worker_heartbeat TO karixo_worker;
GRANT SELECT,INSERT ON public.release_job_receipts TO karixo_worker;
GRANT INSERT ON public.scheduled_runs, public.booking_events TO karixo_worker;
GRANT SELECT(key,value) ON public.system_settings TO karixo_worker;
GRANT SELECT(id,request_id,status) ON public.offers,public.disputes TO karixo_worker;
GRANT SELECT(id,request_id) ON public.payments TO karixo_worker;
-- Worker needs only the opaque payment/request relation for the request-expiry
-- predicate; no amount, owner, status or gateway reference is exposed.
DROP POLICY IF EXISTS karixo_worker_payments_minimal_select ON public.payments;
CREATE POLICY karixo_worker_payments_minimal_select ON public.payments FOR SELECT TO karixo_worker USING (true);
GRANT SELECT(id,status,auto_release_at) ON public.bookings TO karixo_worker;
GRANT SELECT(id,status,created_at,selected_offer_id,selected_specialist_id) ON public.requests TO karixo_worker;
GRANT UPDATE(status,customer_confirmed_at,auto_release_at,updated_at) ON public.bookings TO karixo_worker;
GRANT UPDATE(status,updated_at) ON public.requests TO karixo_worker;
GRANT DELETE ON public.otp_challenges, public.slot_reservations, public.sessions,
  public.user_activity_logs, public.admin_activity_logs, public.agent_audit_logs TO karixo_worker;
GRANT SELECT(id,created_at) ON public.otp_challenges,public.user_activity_logs,public.admin_activity_logs,public.agent_audit_logs TO karixo_worker;
GRANT SELECT(id,expires_at) ON public.sessions TO karixo_worker;
GRANT SELECT(id,status,created_at,expires_at) ON public.slot_reservations TO karixo_worker;
REVOKE ALL ON public.notifications FROM karixo_worker;
REVOKE SELECT(id,is_read,created_at) ON public.notifications FROM karixo_worker;
GRANT EXECUTE ON FUNCTION public.karixo_rls_prune_read_notifications(integer) TO karixo_worker;
-- The Worker may prune old read rows through the fixed bounded operation only.
COMMIT;
