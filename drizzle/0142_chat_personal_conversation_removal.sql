-- Per-user conversation removal (mission 3, item 3): «حذف این گفتگو» hides a
-- thread from ONE participant's lists only. It is deliberately separate from
-- both the personal archive flag (restorable, shown in the personal-archive
-- tab) and the platform archive (conversations.archived_at, terminal):
--  - the other participant's lists, messages, files and contract records are
--    untouched (nothing is deleted from messages/conversations);
--  - authorized support/admin readers never see this column filter;
--  - a personal removal NEVER clears or resurrects a platform-archived
--    thread (the personal route already 404s on archived_at, and sends into
--    archived threads stay blocked at the conversation status check);
--  - when the OTHER participant sends a new message, the send path clears
--    the recipient's removed_at so the thread resurfaces with the new
--    message (standard messenger behavior) — platform archive is unaffected.
--
-- chat_participant_state is created by the candidate-gated pending migration
-- 0048 (applied after the journaled chain), so this ALTER is conditional:
-- existing deployments that already applied 0048 gain the column here;
-- fresh installs get it from 0048 itself (which now declares removed_at).
DO $$
BEGIN
  IF to_regclass('public.chat_participant_state') IS NOT NULL THEN
    ALTER TABLE public.chat_participant_state
      ADD COLUMN IF NOT EXISTS removed_at timestamptz;
  END IF;
END $$;
