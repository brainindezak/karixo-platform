-- The commission_invoices status CHECK predates the v2 admin-void path and
-- does not admit 'voided'. Extend it with the single new value (superset;
-- existing rows unaffected, historical statuses unchanged).
--> statement-breakpoint
ALTER TABLE public.commission_invoices
  DROP CONSTRAINT commission_invoices_status_check;--> statement-breakpoint
ALTER TABLE public.commission_invoices
  ADD CONSTRAINT commission_invoices_status_check
  CHECK (status::text = ANY (ARRAY['issued'::character varying, 'overdue'::character varying, 'disputed'::character varying, 'cancelled'::character varying, 'paid'::character varying, 'voided'::character varying]));
