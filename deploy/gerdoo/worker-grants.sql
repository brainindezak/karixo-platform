-- Apply explicitly as target owner after 0055. Create the NOLOGIN group and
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
GRANT SELECT ON public.system_settings, public.offers, public.disputes TO karixo_worker;
GRANT SELECT(id,request_id) ON public.payments TO karixo_worker;
GRANT SELECT ON public.bookings, public.requests TO karixo_worker;
GRANT UPDATE(status,customer_confirmed_at,auto_release_at,updated_at) ON public.bookings TO karixo_worker;
GRANT UPDATE(status,updated_at) ON public.requests TO karixo_worker;
GRANT SELECT,DELETE ON public.otp_challenges, public.slot_reservations, public.sessions,
  public.notifications, public.user_activity_logs, public.admin_activity_logs, public.agent_audit_logs TO karixo_worker;
-- Existing Web/Realtime policies are untouched. Worker only scans/deletes old rows.
CREATE POLICY karixo_worker_notifications_read ON public.notifications FOR SELECT TO karixo_worker USING (true);
CREATE POLICY karixo_worker_notifications_delete ON public.notifications FOR DELETE TO karixo_worker USING (true);
COMMIT;
