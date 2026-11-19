-- Application-role only. Existing conversations and messages are not modified.
CREATE TABLE IF NOT EXISTS public.chat_participant_state (
  conversation_id text NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  archived boolean NOT NULL DEFAULT false,
  hidden_through timestamptz,
  share_presence boolean NOT NULL DEFAULT false,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_chat_state_user ON public.chat_participant_state(user_id);
CREATE TABLE IF NOT EXISTS public.chat_hidden_messages (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_chat_hidden_user ON public.chat_hidden_messages(user_id);
CREATE TABLE IF NOT EXISTS public.chat_presence_leases (
  conversation_id text NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  session_id text NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  seen_at timestamptz NOT NULL,
  typing_at timestamptz,
  PRIMARY KEY (conversation_id, session_id)
);
CREATE INDEX IF NOT EXISTS idx_chat_presence_session ON public.chat_presence_leases(session_id);
ALTER TABLE public.chat_participant_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_hidden_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_presence_leases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chat_participant_state, public.chat_hidden_messages, public.chat_presence_leases FROM PUBLIC, authenticated;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
-- Apply the same personal filter to authenticated realtime/PostgREST reads.
CREATE OR REPLACE FUNCTION public.chat_message_visible_to_claim(message_id uuid, thread_id text, sent_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM public.conversations c
    LEFT JOIN public.specialist_profiles p ON p.id = c.specialist_id
    LEFT JOIN public.users u ON u.id = p.user_id AND u.role = 'specialist'
    JOIN public.users actor ON actor.id = (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    WHERE c.id = $2 AND actor.id IN (c.customer_id, u.id)
      AND actor.is_active AND actor.suspended_at IS NULL AND actor.deleted_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM public.chat_hidden_messages h
    WHERE h.message_id = $1 AND h.user_id = (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))
  AND NOT EXISTS (SELECT 1 FROM public.chat_participant_state s
    WHERE s.conversation_id = $2 AND $3 <= s.hidden_through
      AND s.user_id = (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))
$$;
REVOKE ALL ON FUNCTION public.chat_message_visible_to_claim(uuid, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.chat_message_visible_to_claim(uuid, text, timestamptz) TO authenticated;
DROP POLICY IF EXISTS messages_respect_personal_visibility ON public.messages;
CREATE POLICY messages_respect_personal_visibility ON public.messages AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.chat_message_visible_to_claim(id, conversation_id, created_at));
