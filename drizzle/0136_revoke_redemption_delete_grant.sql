-- 0131 granted the runtime a DELETE privilege (plus finance-staff DELETE
-- policies) on specialist_first_commission_redemptions so an administrative
-- void could restore the first-contract quota. The 0117 immutability trigger
-- (karixo_first_commission_redemption_immutable) rejects every DELETE, so
-- the privilege is dead weight and fails the Runflare adoption ACL proof
-- (privilege sets must mirror exactly). Revoke the grant and drop the dead
-- policies; void never restores quota implicitly (audited instead).
--> statement-breakpoint
REVOKE DELETE ON public.specialist_first_commission_redemptions FROM karixo_runtime;--> statement-breakpoint
DROP POLICY IF EXISTS karixo_first_redemptions_finance_delete ON public.specialist_first_commission_redemptions;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'karixo_backend_api') THEN
    EXECUTE 'REVOKE DELETE ON public.specialist_first_commission_redemptions FROM karixo_backend_api';
    EXECUTE 'DROP POLICY IF EXISTS karixo_first_redemptions_backend_finance_delete ON public.specialist_first_commission_redemptions';
  END IF;
END $$;
