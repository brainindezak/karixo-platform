-- Commission lifecycle transitions (pay / void) run under the runtime role
-- with row locks: PostgreSQL applies UPDATE policies to SELECT ... FOR
-- UPDATE, and the redemption-quota restore needs a finance-staff DELETE.
-- 0130 already granted the invoice UPDATE columns; this migration adds the
-- missing policies/privileges only. No existing policy is altered.
--> statement-breakpoint
CREATE POLICY karixo_commission_invoices_update ON public.commission_invoices FOR UPDATE TO karixo_runtime
  USING (specialist_user_id=public.karixo_rls_user_id() OR public.karixo_rls_finance_staff())
  WITH CHECK (specialist_user_id=public.karixo_rls_user_id() OR public.karixo_rls_finance_staff());--> statement-breakpoint
CREATE POLICY karixo_first_redemptions_finance_delete ON public.specialist_first_commission_redemptions FOR DELETE TO karixo_runtime
  USING (public.karixo_rls_finance_staff());--> statement-breakpoint
GRANT DELETE ON public.specialist_first_commission_redemptions TO karixo_runtime;--> statement-breakpoint
DO $v2_invoice_update_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    CREATE POLICY karixo_commission_invoices_backend_update ON public.commission_invoices FOR UPDATE TO karixo_backend_api
      USING (specialist_user_id=public.karixo_rls_user_id() OR public.karixo_rls_finance_staff())
      WITH CHECK (specialist_user_id=public.karixo_rls_user_id() OR public.karixo_rls_finance_staff());
    CREATE POLICY karixo_first_redemptions_backend_finance_delete ON public.specialist_first_commission_redemptions FOR DELETE TO karixo_backend_api
      USING (public.karixo_rls_finance_staff());
    GRANT DELETE ON public.specialist_first_commission_redemptions TO karixo_backend_api;
  END IF;
END
$v2_invoice_update_backend$;
