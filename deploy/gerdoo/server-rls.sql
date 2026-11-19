-- Apply explicitly to the approved target as table owner, NOT from build/start.
-- Operator first creates NOLOGIN NOBYPASSRLS karixo_backend_api and grants it
-- only to the enrolled Web role (never authenticated/anon). No ownership change.
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='karixo_backend_api' AND NOT (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN
    RAISE EXCEPTION 'safe backend group is required';
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated') AND pg_has_role(oid,'karixo_backend_api','MEMBER')) THEN
    RAISE EXCEPTION 'browser role may not inherit backend group';
  END IF;
END $$;
-- Row authorization for this role is performed by the Web server. Keep the
-- existing restrictive browser policies, role grants and claimant checks.
CREATE POLICY karixo_backend_messages ON public.messages TO karixo_backend_api USING (true) WITH CHECK (true);
CREATE POLICY karixo_backend_notifications ON public.notifications TO karixo_backend_api USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON public.messages TO karixo_backend_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO karixo_backend_api;
COMMIT;
