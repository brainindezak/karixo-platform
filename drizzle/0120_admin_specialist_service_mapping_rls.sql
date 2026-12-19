-- Admin legacy-skill mapping is a privileged, audited path that may adjust
-- another specialist's service claims and retire their delivery configuration.
-- Keep owner writes unchanged; add only the same narrow permission enforced by
-- the HTTP route, rather than granting general staff access to these rows.
--> statement-breakpoint
CREATE POLICY karixo_specialist_services_admin_select
  ON public.specialist_services FOR SELECT TO karixo_runtime
  USING (public.karixo_rls_has_permission('admin.services.manage'));--> statement-breakpoint
CREATE POLICY karixo_specialist_services_admin_insert
  ON public.specialist_services FOR INSERT TO karixo_runtime
  WITH CHECK (public.karixo_rls_has_permission('admin.services.manage'));--> statement-breakpoint
CREATE POLICY karixo_specialist_services_admin_update
  ON public.specialist_services FOR UPDATE TO karixo_runtime
  USING (public.karixo_rls_has_permission('admin.services.manage'))
  WITH CHECK (public.karixo_rls_has_permission('admin.services.manage'));--> statement-breakpoint
CREATE POLICY karixo_service_booking_configs_admin_select
  ON public.service_booking_configs FOR SELECT TO karixo_runtime
  USING (public.karixo_rls_has_permission('admin.services.manage'));--> statement-breakpoint
CREATE POLICY karixo_service_booking_configs_admin_update
  ON public.service_booking_configs FOR UPDATE TO karixo_runtime
  USING (public.karixo_rls_has_permission('admin.services.manage'))
  WITH CHECK (public.karixo_rls_has_permission('admin.services.manage'));--> statement-breakpoint
DO $admin_mapping_backend_rls$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_has_permission(text) TO karixo_backend_api;
    EXECUTE 'CREATE POLICY karixo_specialist_services_admin_select_backend
      ON public.specialist_services FOR SELECT TO karixo_backend_api
      USING (public.karixo_rls_has_permission(''admin.services.manage''))';
    EXECUTE 'CREATE POLICY karixo_specialist_services_admin_insert_backend
      ON public.specialist_services FOR INSERT TO karixo_backend_api
      WITH CHECK (public.karixo_rls_has_permission(''admin.services.manage''))';
    EXECUTE 'CREATE POLICY karixo_specialist_services_admin_update_backend
      ON public.specialist_services FOR UPDATE TO karixo_backend_api
      USING (public.karixo_rls_has_permission(''admin.services.manage''))
      WITH CHECK (public.karixo_rls_has_permission(''admin.services.manage''))';
    EXECUTE 'CREATE POLICY karixo_service_booking_configs_admin_select_backend
      ON public.service_booking_configs FOR SELECT TO karixo_backend_api
      USING (public.karixo_rls_has_permission(''admin.services.manage''))';
    EXECUTE 'CREATE POLICY karixo_service_booking_configs_admin_update_backend
      ON public.service_booking_configs FOR UPDATE TO karixo_backend_api
      USING (public.karixo_rls_has_permission(''admin.services.manage''))
      WITH CHECK (public.karixo_rls_has_permission(''admin.services.manage''))';
  END IF;
END
$admin_mapping_backend_rls$;