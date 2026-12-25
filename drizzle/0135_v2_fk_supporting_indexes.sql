-- Supporting indexes for the v2 foreign keys (schema-health invariant:
-- every FK column carries an index). Additive only.
--> statement-breakpoint
CREATE INDEX idx_commission_invoices_voided_by ON public.commission_invoices(voided_by);--> statement-breakpoint
CREATE INDEX idx_specialist_invitations_customer ON public.specialist_invitations(customer_user_id, created_at);--> statement-breakpoint
CREATE INDEX idx_specialist_invitations_specialist_profile ON public.specialist_invitations(specialist_id, status);--> statement-breakpoint
CREATE INDEX idx_commission_payment_attempts_specialist_profile ON public.commission_payment_attempts(specialist_id, created_at);
