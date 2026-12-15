-- A support identity-review grant is not a specialist-verification grant.
-- Permit it to read only the private evidence attached to a live pilot
-- PROFESSIONAL/MANUAL_REVIEW case; missing/uninstalled pilot tables fail closed.
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_rls_identity_review_document_visible(
  p_document_id uuid,
  p_specialist_id text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  actor_id text;
  allowed boolean := false;
BEGIN
  actor_id := public.karixo_rls_user_id();
  IF p_document_id IS NULL OR p_specialist_id IS NULL OR actor_id IS NULL
     OR NOT public.karixo_rls_has_permission('support.identity.review')
     OR to_regclass('public.professional_credentials') IS NULL
     OR to_regclass('public.identity_verification_cases') IS NULL THEN
    RETURN false;
  END IF;

  EXECUTE $query$
    SELECT EXISTS (
      SELECT 1
        FROM public.professional_credentials pc
        JOIN public.identity_verification_cases v ON v.id=pc.case_id
        JOIN public.specialist_profiles sp ON sp.id=$2 AND sp.user_id=v.user_id
        JOIN public.users u ON u.id=v.user_id
       WHERE pc.document_id=$1
         AND pc.credential_type='DOCUMENT'
         AND v.kind='PROFESSIONAL'
         AND v.status='MANUAL_REVIEW'
         AND v.user_id<>$3
         AND u.role::text='specialist'
         AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL
    )
  $query$ INTO allowed USING p_document_id, p_specialist_id, actor_id;
  RETURN COALESCE(allowed, false);
EXCEPTION WHEN undefined_table OR undefined_column THEN
  RETURN false;
END
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_rls_identity_review_file_visible(
  p_file_id uuid,
  p_owner_user_id text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  actor_id text;
  allowed boolean := false;
BEGIN
  actor_id := public.karixo_rls_user_id();
  IF p_file_id IS NULL OR p_owner_user_id IS NULL OR actor_id IS NULL
     OR NOT public.karixo_rls_has_permission('support.identity.review')
     OR to_regclass('public.professional_credentials') IS NULL
     OR to_regclass('public.identity_verification_cases') IS NULL THEN
    RETURN false;
  END IF;

  EXECUTE $query$
    SELECT EXISTS (
      SELECT 1
        FROM public.professional_credentials pc
        JOIN public.identity_verification_cases v ON v.id=pc.case_id
        JOIN public.verification_documents d ON d.id=pc.document_id
        JOIN public.specialist_profiles sp ON sp.id=d.specialist_id AND sp.user_id=v.user_id
        JOIN public.users u ON u.id=v.user_id
       WHERE d.file_url='/api/files/' || $1::text
         AND v.user_id=$2
         AND v.user_id<>$3
         AND pc.credential_type='DOCUMENT'
         AND v.kind='PROFESSIONAL'
         AND v.status='MANUAL_REVIEW'
         AND u.role::text='specialist'
         AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL
    )
  $query$ INTO allowed USING p_file_id, p_owner_user_id, actor_id;
  RETURN COALESCE(allowed, false);
EXCEPTION WHEN undefined_table OR undefined_column THEN
  RETURN false;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_identity_review_document_visible(uuid,text) FROM PUBLIC,authenticated;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_identity_review_file_visible(uuid,text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_identity_review_document_visible(uuid,text) TO karixo_runtime;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_identity_review_file_visible(uuid,text) TO karixo_runtime;--> statement-breakpoint
DROP POLICY IF EXISTS karixo_verification_documents_support_identity_select ON public.verification_documents;--> statement-breakpoint
CREATE POLICY karixo_verification_documents_support_identity_select ON public.verification_documents FOR SELECT TO karixo_runtime
  USING (public.karixo_rls_identity_review_document_visible(id,specialist_id));--> statement-breakpoint
-- Extend the existing object-catalog predicate: ordinary support tickets never
-- satisfy this branch, and support.identity.review cannot open classic KYC rows
-- unless one is explicitly linked to the pilot review case above.
CREATE OR REPLACE FUNCTION public.karixo_rls_stored_file_visible(
  p_id uuid,p_owner_user_id text,p_bucket text,p_folder text,p_content_type text,p_visibility text
)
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
      SELECT 1 FROM public.ticket_messages tm
      JOIN public.tickets t ON t.id=tm.ticket_id
      WHERE tm.attachments @> jsonb_build_array('/api/files/'||p_id::text)
        AND ((t.user_id=public.karixo_rls_user_id() AND NOT tm.is_internal)
          OR public.karixo_rls_has_permission('support.tickets.manage'))
    ) THEN true
    WHEN lower(p_folder)='chat' THEN false
    WHEN p_bucket='attachments' AND EXISTS (
      SELECT 1 FROM public.specialist_profiles sp
      JOIN public.requests r ON r.user_id=p_owner_user_id
      LEFT JOIN public.offers o ON o.request_id=r.id AND o.specialist_id=sp.id
      WHERE sp.user_id=public.karixo_rls_user_id()
        AND r.attachments @> jsonb_build_array('/api/files/'||p_id::text)
        AND (r.status::text IN ('waiting_for_offers','offers_received')
          OR r.selected_specialist_id=sp.id OR o.id IS NOT NULL)
    ) THEN true
    WHEN p_bucket='documents' AND lower(p_folder) IN ('verification','documents','document','files')
      AND public.karixo_rls_has_permission('admin.specialists.verify')
      AND EXISTS (
        SELECT 1 FROM public.verification_documents d
        JOIN public.specialist_profiles sp ON sp.id=d.specialist_id
        WHERE d.file_url='/api/files/'||p_id::text AND sp.user_id=p_owner_user_id
      ) THEN true
    WHEN p_bucket='documents' AND lower(p_folder) IN ('verification','documents','document','files')
      AND p_content_type IN ('image/jpeg','image/png','image/webp','image/gif','application/pdf')
      AND public.karixo_rls_identity_review_file_visible(p_id,p_owner_user_id) THEN true
    ELSE false
  END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) TO karixo_runtime;--> statement-breakpoint
DO $identity_review_evidence_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_identity_review_document_visible(uuid,text) TO karixo_backend_api;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_identity_review_file_visible(uuid,text) TO karixo_backend_api;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) TO karixo_backend_api;
    EXECUTE 'DROP POLICY IF EXISTS karixo_verification_documents_backend_identity_select ON public.verification_documents';
    EXECUTE 'CREATE POLICY karixo_verification_documents_backend_identity_select ON public.verification_documents FOR SELECT TO karixo_backend_api USING (public.karixo_rls_identity_review_document_visible(id,specialist_id))';
  END IF;
END
$identity_review_evidence_backend$;
