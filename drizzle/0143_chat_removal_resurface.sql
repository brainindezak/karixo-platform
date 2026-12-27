-- Per-user conversation removal (mission 3, follow-up to 0142): the send
-- path must clear the RECIPIENT's removed_at when a new message arrives, so
-- the thread resurfaces for them. Under the installed chat_participant_state
-- RLS (pending 0048) a user-keyed UPDATE can only touch rows owned by the
-- signed identity (the sender), so the recipient's row was unreachable from
-- ordinary runtime SQL. karixo_clear_chat_removal_for_recipient() is the
-- single, narrow exception:
--   SECURITY DEFINER, owned by the migration owner, search_path pinned,
--   REVOKE ALL FROM PUBLIC, EXECUTE only for karixo_runtime (+ the backend
--   pool role when present — the same posture as the presence helpers).
-- It touches ONLY the removed_at flag of rows where the signed identity
-- (karixo_rls_user_id()) is a participant of the conversation and the
-- target is the OTHER participant (customer vs specialist). It cannot
-- delete rows, cannot modify messages/conversations, and silently no-ops
-- when the personal-state table is absent (fresh installs before the
-- candidate-gated 0048 lands) or the caller is not a participant.
-- The platform archive (conversations.archived_at) is never read or
-- written here: archived threads keep refusing sends at the route layer,
-- so this function can never resurrect them.

CREATE OR REPLACE FUNCTION public.karixo_clear_chat_removal_for_recipient(p_conversation_id text, p_recipient_user_id text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
BEGIN
  IF to_regclass('public.chat_participant_state') IS NULL THEN
    RETURN;
  END IF;
  UPDATE public.chat_participant_state AS state
     SET removed_at = NULL
   WHERE state.conversation_id = p_conversation_id
     AND state.user_id = p_recipient_user_id
     AND state.removed_at IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM public.conversations AS c
         LEFT JOIN public.specialist_profiles AS specialist
           ON specialist.id = c.specialist_id
        WHERE c.id = p_conversation_id
          AND c.archived_at IS NULL
          AND (public.karixo_rls_user_id() = c.customer_id
               OR public.karixo_rls_user_id() = specialist.user_id)
          AND (p_recipient_user_id = c.customer_id
               OR p_recipient_user_id = specialist.user_id)
          AND p_recipient_user_id <> public.karixo_rls_user_id()
     );
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_clear_chat_removal_for_recipient(text,text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_clear_chat_removal_for_recipient(text,text) TO karixo_runtime;--> statement-breakpoint
DO $clear_removal_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_clear_chat_removal_for_recipient(text,text) TO karixo_backend_api;
  END IF;
END
$clear_removal_backend$;--> statement-breakpoint
