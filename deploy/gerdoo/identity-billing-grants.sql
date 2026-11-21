-- Approved, enrolled staging only. Apply manually after 0060 and pending 0053/0054.
-- Separate NOLOGIN group; grant only to the private identity job login. The job
-- never gets the Zibal merchant key, tariff writes, or generic Worker rights.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='karixo_identity_job' AND NOT (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN
    RAISE EXCEPTION 'safe private identity group required';
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','karixo_backend_api','karixo_worker') AND
    (pg_has_role(oid,'karixo_identity_job','MEMBER') OR pg_has_role('karixo_identity_job',oid,'MEMBER'))) THEN
    RAISE EXCEPTION 'identity job group must be isolated';
  END IF;
END $$;
GRANT USAGE ON SCHEMA public,karixo_ops TO karixo_identity_job;
GRANT SELECT ON karixo_ops.managed_target TO karixo_identity_job;
GRANT SELECT(id,phone,role,identity_role_epoch,is_active,is_verified,deleted_at,suspended_at) ON users TO karixo_identity_job;
-- PostgreSQL requires UPDATE permission on at least one column for FOR UPDATE.
GRANT UPDATE(id) ON users TO karixo_identity_job;
GRANT SELECT(id,user_id,token_hash,revoked_at,expires_at) ON sessions TO karixo_identity_job;
GRANT SELECT ON identity_otp_session_proofs TO karixo_identity_job;
GRANT SELECT,INSERT,UPDATE ON identity_profiles,identity_verification_cases,identity_verification_steps TO karixo_identity_job;
GRANT SELECT,INSERT,DELETE ON identity_attempt_budget TO karixo_identity_job;
GRANT INSERT ON identity_provider_requests,identity_provider_results,identity_audit_logs TO karixo_identity_job;
GRANT USAGE ON SEQUENCE identity_audit_logs_id_seq TO karixo_identity_job;
GRANT SELECT(singleton,execution_enabled),UPDATE(worker_seen_at) ON identity_billing_control TO karixo_identity_job;
GRANT SELECT ON identity_invoices,identity_invoice_items TO karixo_identity_job;
GRANT UPDATE(status,payload,case_id,changed_at,finished_at) ON identity_invoices TO karixo_identity_job;
GRANT UPDATE(status,dispatched_at,completed_at,actual_cost,refund_status) ON identity_invoice_items TO karixo_identity_job;
GRANT INSERT(actor_id,action,entity_type,entity_id,currency,amount_minor,metadata) ON financial_audit_logs TO karixo_identity_job;
COMMIT;
