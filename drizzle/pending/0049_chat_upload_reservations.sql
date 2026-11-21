-- Candidate: only pending/uncertain upload attempts, never a download catalog.
-- Keep evidence even if an account is removed; IDs and keys are never recycled.
CREATE TABLE IF NOT EXISTS public.chat_upload_reservations (
  object_key text PRIMARY KEY CHECK (object_key ~ '^chat/(minio/v1/)?[a-f0-9]{32}\.(jpg|png|webp|gif|pdf)$'),
  owner_user_id text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
ALTER TABLE public.chat_upload_reservations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.chat_upload_reservations FROM PUBLIC, authenticated;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_chat_upload_reservations_owner ON public.chat_upload_reservations(owner_user_id);
