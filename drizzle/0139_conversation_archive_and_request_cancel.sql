-- Supplementary mission (post PR #81):
--  1) Conversation archive: when a project reaches finalization, its
--     conversation leaves BOTH participants' active lists automatically.
--     Messages, attachments and history are NEVER deleted or moved — the
--     conversation row simply gains archived_at/archive_meta, participants
--     lose read access at the RLS + API layers, and permission-scoped staff
--     retrieval (admin/support, audit-logged) stays available for disputes,
--     support and audit. Archive != deletion.
--  2) Customer request cancellation BEFORE any offer acceptance
--     (cancelled_at/cancel_reason on requests). The staged contract
--     cancellation flow (0138) remains the only path once an offer has been
--     accepted or a contract exists.

-- ─── 1) Conversation archive columns ────────────────────────────────────────
ALTER TABLE public.conversations
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN archive_meta jsonb;--> statement-breakpoint
CREATE INDEX idx_conversations_archived_at ON public.conversations (archived_at)
  WHERE archived_at IS NOT NULL;--> statement-breakpoint
-- Archive transitions are written only by completion/dispute code paths;
-- participants never set these columns (column-scoped grants below).
GRANT UPDATE(status, archived_at, archive_meta) ON public.conversations TO karixo_runtime;--> statement-breakpoint
DO $conv_archive_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT UPDATE(status, archived_at, archive_meta) ON public.conversations TO karixo_backend_api;
  END IF;
END
$conv_archive_backend$;--> statement-breakpoint

-- ─── 2) Participant read access ends at archive; staff retrieval remains ────
-- karixo_rls_chat_can_read is the single gate behind the conversations and
-- messages SELECT policies (0065) for both runtime roles. Redefining the
-- function body changes the policy behavior without touching policies:
-- participants may read only NON-archived conversations; staff readers
-- (support_agent/admin/super_admin) keep access for dispute/support audit.
-- Messages of an archived conversation therefore never mix into participant
-- reads, and no participant can reach the archive by guessing an id.
CREATE OR REPLACE FUNCTION public.karixo_rls_chat_can_read(p_conversation_id text)
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
  SELECT public.karixo_rls_chat_is_staff_reader()
      OR (public.karixo_rls_chat_is_participant(p_conversation_id)
          AND NOT EXISTS (
            SELECT 1 FROM public.conversations c
             WHERE c.id = p_conversation_id AND c.archived_at IS NOT NULL))
$function$;--> statement-breakpoint
-- The messages INSERT policy already required status='active' AND is_active;
-- archiving also flips status to 'archived' (app-side), closing sends even
-- for legacy callers that only check the conversation row state.

-- ─── 3) Customer request cancellation (pre-acceptance only) ─────────────────
ALTER TABLE public.requests
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN cancel_reason text;--> statement-breakpoint
GRANT UPDATE(cancelled_at, cancel_reason) ON public.requests TO karixo_runtime;--> statement-breakpoint
-- Drizzle inserts name every schema column; the column-scoped INSERT grant
-- (0088) must therefore cover the new columns or request creation fails
-- closed with "permission denied for table requests".
GRANT INSERT(cancelled_at, cancel_reason) ON public.requests TO karixo_runtime;--> statement-breakpoint
DO $request_cancel_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT UPDATE(cancelled_at, cancel_reason) ON public.requests TO karixo_backend_api;
    GRANT INSERT(cancelled_at, cancel_reason) ON public.requests TO karixo_backend_api;
  END IF;
END
$request_cancel_backend$;--> statement-breakpoint
