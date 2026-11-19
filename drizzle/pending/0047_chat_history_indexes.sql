-- Optional performance candidate. No data, constraints, or RLS changes.
-- For a populated target, build CONCURRENTLY outside a transaction instead
-- (see docs/chat-audit-fa.md) and verify the exact definitions and validity.
CREATE INDEX IF NOT EXISTS idx_messages_thread_history ON public.messages (conversation_id, created_at DESC, id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_messages_thread_unread ON public.messages (conversation_id, sender_id) WHERE is_read = false;
