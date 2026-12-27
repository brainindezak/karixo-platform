-- Chat attachment participant visibility (end-to-end chat file fix):
-- karixo_rls_stored_file_visible (0082) hard-denied every non-owner read of
-- chat-folder files (`WHEN lower(p_folder)='chat' THEN false`). The upload
-- and send paths run under the SENDER's identity, so sending worked — but
-- /api/chat/attachments/<messageId> resolves the file under the RECIPIENT's
-- RLS identity after the app-level participant check, and the row was
-- invisible, so the counterpart always got 404 on images/files.
--
-- The chat branch now mirrors the existing attachments/tickets branches:
-- a private documents/chat file (chat media types only) is visible when a
-- live (non-archived) conversation the caller participates in carries a
-- message, sent by the file owner, whose attachment_url references this
-- file. App-level resolveChatFile still re-validates owner, folder, object
-- key shape, mime type and bucket — RLS visibility is necessary, never
-- sufficient. Archived threads stay cut off at both layers.
--
-- Body is byte-identical to the live definition except the chat branch.
CREATE OR REPLACE FUNCTION public.karixo_rls_stored_file_visible(
  p_id uuid, p_owner_user_id text, p_bucket text, p_folder text, p_content_type text, p_visibility text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
  SELECT CASE
    WHEN p_id IS NULL OR p_owner_user_id IS NULL THEN false
    WHEN p_visibility='public' THEN (
      (p_bucket='avatars' AND lower(p_folder) IN ('avatar','avatars','profile') AND p_content_type LIKE 'image/%')
      OR (p_bucket='portfolios' AND lower(p_folder) IN ('portfolio','portfolios') AND p_content_type LIKE 'image/%')
      OR (p_bucket='attachments' AND lower(p_folder) IN ('general','attachments','attachment','request','requests')
        AND p_content_type IN ('image/jpeg','image/png','image/webp','image/gif','application/pdf'))
    )
    WHEN p_visibility<>'private' THEN false
    WHEN p_owner_user_id=public.karixo_rls_user_id() THEN true
    WHEN p_bucket='attachments' AND EXISTS (
      SELECT 1 FROM public.ticket_messages tm JOIN public.tickets t ON t.id=tm.ticket_id
      WHERE tm.attachments @> jsonb_build_array('/api/files/'||p_id::text)
        AND ((t.user_id=public.karixo_rls_user_id() AND NOT tm.is_internal)
          OR public.karixo_rls_has_permission('support.tickets.manage'))
    ) THEN true
    WHEN lower(p_folder)='chat' AND p_bucket='documents'
      AND p_content_type IN ('image/jpeg','image/png','image/webp','image/gif','application/pdf')
      AND EXISTS (
        SELECT 1 FROM public.messages m
        JOIN public.conversations c ON c.id=m.conversation_id
        LEFT JOIN public.specialist_profiles sp ON sp.id=c.specialist_id
        WHERE m.attachment_url='/api/files/'||p_id::text
          AND m.sender_id=p_owner_user_id
          AND c.archived_at IS NULL
          AND (c.customer_id=public.karixo_rls_user_id() OR sp.user_id=public.karixo_rls_user_id())
      ) THEN true
    WHEN p_bucket='attachments' AND EXISTS (
      SELECT 1 FROM public.specialist_profiles sp JOIN public.requests r ON r.user_id=p_owner_user_id
      LEFT JOIN public.offers o ON o.request_id=r.id AND o.specialist_id=sp.id
      WHERE sp.user_id=public.karixo_rls_user_id() AND r.attachments @> jsonb_build_array('/api/files/'||p_id::text)
        AND (r.status::text IN ('waiting_for_offers','offers_received') OR r.selected_specialist_id=sp.id OR o.id IS NOT NULL)
    ) THEN true
    WHEN p_bucket='documents' AND lower(p_folder)='personnel-photo'
      AND public.karixo_rls_has_permission('admin.specialists.verify')
      AND EXISTS(SELECT 1 FROM public.specialist_personnel_photos p
        JOIN public.specialist_profiles sp ON sp.id=p.specialist_id JOIN public.users u ON u.id=sp.user_id
        WHERE p.file_id=p_id AND sp.user_id=p_owner_user_id AND u.role::text='specialist'
          AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL) THEN true
    WHEN p_bucket='documents' AND lower(p_folder) IN ('verification','documents','document','files')
      AND public.karixo_rls_has_permission('admin.specialists.verify')
      AND EXISTS(SELECT 1 FROM public.verification_documents d JOIN public.specialist_profiles sp ON sp.id=d.specialist_id
        WHERE d.file_url='/api/files/'||p_id::text AND sp.user_id=p_owner_user_id) THEN true
    WHEN p_bucket='documents' AND lower(p_folder) IN ('verification','documents','document','files')
      AND p_content_type IN ('image/jpeg','image/png','image/webp','image/gif','application/pdf')
      AND public.karixo_rls_identity_review_file_visible(p_id,p_owner_user_id) THEN true
    ELSE false
  END
$function$;--> statement-breakpoint
