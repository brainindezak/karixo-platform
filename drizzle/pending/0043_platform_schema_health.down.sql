-- Data-preserving rollback for 0043_platform_schema_health.sql.
-- Remove only the supporting indexes. The table is retained when it contains
-- audit evidence; a later ensure-auth-schema call may recreate indexes.
BEGIN;

DO $$
DECLARE has_rows boolean;
BEGIN
  IF to_regclass('public.agent_audit_logs') IS NOT NULL THEN
    LOCK TABLE public.agent_audit_logs IN ACCESS EXCLUSIVE MODE;
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.agent_audit_logs)' INTO has_rows;
    IF has_rows THEN
      RAISE EXCEPTION 'rollback refused: agent_audit_logs contains audit evidence';
    END IF;
  END IF;
END $$;

DROP INDEX IF EXISTS "idx_agent_audit_action_type";
DROP INDEX IF EXISTS "idx_agent_audit_status";
DROP INDEX IF EXISTS "idx_agent_audit_created_at";
DROP INDEX IF EXISTS "idx_settlements_approved_by";
DROP TABLE IF EXISTS "agent_audit_logs";

COMMIT;
