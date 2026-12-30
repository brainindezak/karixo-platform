-- Specialist violation reports: allow entity_type='specialist' so customers
-- can report a specialist profile directly (entity_id = specialist profile
-- id, reported_user_id resolved by the API). Mirrors 0087 exactly, with the
-- entity list extended by 'specialist'. Review/select/update policies and
-- grants are unchanged.
--> statement-breakpoint
DROP POLICY IF EXISTS karixo_reports_runtime_insert ON public.reports;--> statement-breakpoint
CREATE POLICY karixo_reports_runtime_insert ON public.reports FOR INSERT TO karixo_runtime
  WITH CHECK (reporter_id=public.karixo_rls_user_id() AND reporter_id IS DISTINCT FROM reported_user_id
    AND entity_type IN ('user','message','review','offer','specialist')
    AND category IN ('fraud','inappropriate_content','impersonation','spam','violation','other')
    AND status::text='pending' AND reviewed_by IS NULL AND review_note IS NULL AND reviewed_at IS NULL);--> statement-breakpoint
DO $reports_specialist_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    EXECUTE 'DROP POLICY IF EXISTS karixo_reports_backend_insert ON public.reports';
    EXECUTE 'CREATE POLICY karixo_reports_backend_insert ON public.reports FOR INSERT TO karixo_backend_api WITH CHECK (reporter_id=public.karixo_rls_user_id() AND reporter_id IS DISTINCT FROM reported_user_id AND entity_type IN (''user'',''message'',''review'',''offer'',''specialist'') AND category IN (''fraud'',''inappropriate_content'',''impersonation'',''spam'',''violation'',''other'') AND status::text=''pending'' AND reviewed_by IS NULL AND review_note IS NULL AND reviewed_at IS NULL)';
  END IF;
END
$reports_specialist_backend$;
