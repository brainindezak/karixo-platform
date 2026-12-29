-- Specialist profile-photo staging, approval promotion, and professional trust
-- column grants (Production 503 follow-up).
--
-- 1. 0126 introduced private avatars-bucket profile-photo staging and its
--    personnel-photo insert policy expects those stored_files rows, but no
--    stored_files INSERT policy ever allowed a private avatar row. Real
--    specialist profile-photo uploads therefore passed auth/validation/scan/
--    storage and then failed closed at DB registration (SQLSTATE 42501 -> 503).
-- 2. 0126 added professional_trust_score/breakdown/updated_at to
--    specialist_private_profiles without column grants, so runtime trust
--    recomputation failed with 42501.
-- 3. Admin approval promotes the exact reviewed private avatar to public via a
--    narrow permission-gated UPDATE. The 0113 publication guard admits only a
--    bound, approved profile photo; unapproved public specialist avatars stay
--    hidden from everyone and direct public inserts remain denied.
--> statement-breakpoint
-- A stored-file row is bound to a profile photo only when an approved
-- photo_kind='profile' row points at it for the same active specialist owner.
CREATE OR REPLACE FUNCTION public.karixo_rls_profile_photo_bound(
  p_file_id uuid, p_owner_user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.specialist_personnel_photos p
    JOIN public.specialist_profiles sp ON sp.id=p.specialist_id
    JOIN public.users u ON u.id=sp.user_id
    WHERE p.file_id=p_file_id AND p.photo_kind='profile' AND p.status='approved'
      AND sp.user_id=p_owner_user_id AND u.role::text='specialist'
      AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL
  )
$function$;--> statement-breakpoint
-- Public visibility for a specialist avatar is permitted only for a bounded
-- avatars-bucket image whose bound specialist profile photo was approved.
-- Row values are explicit parameters (not a stored_files self-query) so the
-- same predicate is valid for SELECT and for the UPDATE ... WITH CHECK of a
-- private->public promotion before the new row version is visible to SQL
-- function snapshots.
CREATE OR REPLACE FUNCTION public.karixo_rls_profile_photo_approved(
  p_file_id uuid, p_owner_user_id text, p_bucket text, p_folder text,
  p_content_type text, p_byte_size integer, p_visibility text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
  SELECT p_file_id IS NOT NULL AND p_owner_user_id IS NOT NULL
    AND p_bucket='avatars'
    AND lower(coalesce(p_folder,'')) IN ('avatar','avatars','profile')
    AND p_visibility='public'
    AND p_content_type IN ('image/jpeg','image/png','image/webp')
    AND p_byte_size BETWEEN 1 AND 5242880
    AND public.karixo_rls_profile_photo_bound(p_file_id,p_owner_user_id)
$function$;--> statement-breakpoint
-- The promotion policy must change only visibility even on databases where
-- adoption's 0062 baseline granted table-wide UPDATE on stored_files. Compare
-- the supplied new row metadata to the pre-update snapshot (the same snapshot
-- also used for the SELECT guard above).
CREATE OR REPLACE FUNCTION public.karixo_rls_profile_photo_metadata_intact(
  p_file_id uuid, p_owner_user_id text, p_bucket text, p_folder text,
  p_content_type text, p_byte_size integer, p_object_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.stored_files f
    WHERE f.id=p_file_id
      AND f.owner_user_id=p_owner_user_id
      AND f.bucket=p_bucket
      AND f.folder=p_folder
      AND f.content_type=p_content_type
      AND f.byte_size=p_byte_size
      AND f.object_key=p_object_key
  )
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_profile_photo_bound(uuid,text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_profile_photo_bound(uuid,text) TO karixo_runtime;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_profile_photo_approved(uuid,text,text,text,text,integer,text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_profile_photo_approved(uuid,text,text,text,text,integer,text) TO karixo_runtime;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_profile_photo_metadata_intact(uuid,text,text,text,text,integer,text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_profile_photo_metadata_intact(uuid,text,text,text,text,integer,text) TO karixo_runtime;--> statement-breakpoint
DO $profile_photo_helpers_backend$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_profile_photo_bound(uuid,text) TO karixo_backend_api;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_profile_photo_approved(uuid,text,text,text,text,integer,text) TO karixo_backend_api;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_profile_photo_metadata_intact(uuid,text,text,text,text,integer,text) TO karixo_backend_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_migrator') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_profile_photo_bound(uuid,text) TO karixo_migrator;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_profile_photo_approved(uuid,text,text,text,text,integer,text) TO karixo_migrator;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_profile_photo_metadata_intact(uuid,text,text,text,text,integer,text) TO karixo_migrator;
  END IF;
END
$profile_photo_helpers_backend$;--> statement-breakpoint
DROP FUNCTION IF EXISTS public.karixo_rls_profile_photo_approved(uuid);--> statement-breakpoint
-- Private profile-photo staging lane: an active specialist may register their
-- own private avatars-bucket review upload only within the reviewed bounds.
DROP POLICY IF EXISTS karixo_stored_files_private_avatar_insert ON public.stored_files;--> statement-breakpoint
CREATE POLICY karixo_stored_files_private_avatar_insert ON public.stored_files FOR INSERT TO karixo_runtime
  WITH CHECK (
    owner_user_id=public.karixo_rls_user_id()
    AND public.karixo_rls_is_specialist_account(owner_user_id)
    AND bucket='avatars'
    AND lower(folder) IN ('avatar','avatars','profile')
    AND visibility='private'
    AND content_type IN ('image/jpeg','image/png','image/webp')
    AND byte_size BETWEEN 1 AND 5242880
  );--> statement-breakpoint
DO $stored_files_private_avatar_backend$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    EXECUTE 'DROP POLICY IF EXISTS karixo_stored_files_private_avatar_insert_backend ON public.stored_files';
    EXECUTE 'CREATE POLICY karixo_stored_files_private_avatar_insert_backend ON public.stored_files FOR INSERT TO karixo_backend_api WITH CHECK (owner_user_id=public.karixo_rls_user_id() AND public.karixo_rls_is_specialist_account(owner_user_id) AND bucket=''avatars'' AND lower(folder) IN (''avatar'',''avatars'',''profile'') AND visibility=''private'' AND content_type IN (''image/jpeg'',''image/png'',''image/webp'') AND byte_size BETWEEN 1 AND 5242880)';
  END IF;
END
$stored_files_private_avatar_backend$;--> statement-breakpoint
-- Professional trust center columns (0126) were missing runtime/backend column
-- grants on the owner-only private profile table. These extend the 0080 grants.
GRANT SELECT(professional_trust_score,professional_trust_breakdown,professional_trust_updated_at)
  ON public.specialist_private_profiles TO karixo_runtime;--> statement-breakpoint
GRANT INSERT(professional_trust_score,professional_trust_breakdown,professional_trust_updated_at,updated_at)
  ON public.specialist_private_profiles TO karixo_runtime;--> statement-breakpoint
GRANT UPDATE(professional_trust_score,professional_trust_breakdown,professional_trust_updated_at)
  ON public.specialist_private_profiles TO karixo_runtime;--> statement-breakpoint
DO $trust_center_column_grants_backend$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT SELECT(professional_trust_score,professional_trust_breakdown,professional_trust_updated_at)
      ON public.specialist_private_profiles TO karixo_backend_api;
    GRANT INSERT(professional_trust_score,professional_trust_breakdown,professional_trust_updated_at,updated_at)
      ON public.specialist_private_profiles TO karixo_backend_api;
    GRANT UPDATE(professional_trust_score,professional_trust_breakdown,professional_trust_updated_at)
      ON public.specialist_private_profiles TO karixo_backend_api;
  END IF;
END
$trust_center_column_grants_backend$;--> statement-breakpoint
-- 0126 added photo_kind after 0121's column grants, so both runtime and
-- backend personnel-photo inserts were refused at the column-privilege layer
-- before RLS ran. Extend the INSERT column list and bring the backend insert
-- policy in line with 0126/0128 (kind-branched private file rules, service
-- ready, no optional identity prerequisite).
GRANT INSERT(photo_kind) ON public.specialist_personnel_photos TO karixo_runtime;--> statement-breakpoint
DO $personnel_photo_kind_grants_backend$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT INSERT(photo_kind) ON public.specialist_personnel_photos TO karixo_backend_api;
    EXECUTE 'DROP POLICY IF EXISTS karixo_specialist_personnel_photos_backend_insert ON public.specialist_personnel_photos';
    EXECUTE $policy$
      CREATE POLICY karixo_specialist_personnel_photos_backend_insert
        ON public.specialist_personnel_photos FOR INSERT TO karixo_backend_api
        WITH CHECK (
          status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL
          AND public.karixo_rls_specialist_onboarding_service_ready(public.specialist_personnel_photos.specialist_id)
          AND (
            (photo_kind='personal' AND EXISTS(
              SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=public.specialist_personnel_photos.file_id
              WHERE sp.id=public.specialist_personnel_photos.specialist_id AND sp.user_id=public.karixo_rls_user_id() AND f.owner_user_id=sp.user_id
                AND f.bucket='documents' AND lower(f.folder)='personnel-photo' AND f.visibility='private'
                AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
            ))
            OR
            (photo_kind='profile' AND EXISTS(
              SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=public.specialist_personnel_photos.file_id
              WHERE sp.id=public.specialist_personnel_photos.specialist_id AND sp.user_id=public.karixo_rls_user_id() AND f.owner_user_id=sp.user_id
                AND f.bucket='avatars' AND lower(f.folder) IN ('avatar','avatars','profile')
                AND f.visibility='private'
                AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
            ))
          )
        )
    $policy$;
  END IF;
END
$personnel_photo_kind_grants_backend$;--> statement-breakpoint
-- Promotion is the only stored_files update the specialist photo-review path
-- needs: column-scoped on fresh databases, policy-gated on every database.
GRANT UPDATE(visibility) ON public.stored_files TO karixo_runtime;--> statement-breakpoint
DROP POLICY IF EXISTS karixo_stored_files_profile_photo_approve ON public.stored_files;--> statement-breakpoint
CREATE POLICY karixo_stored_files_profile_photo_approve ON public.stored_files FOR UPDATE TO karixo_runtime
  USING (
    public.karixo_rls_has_permission('admin.specialists.verify')
    AND visibility='private' AND bucket='avatars'
    AND lower(folder) IN ('avatar','avatars','profile')
    AND content_type IN ('image/jpeg','image/png','image/webp')
    AND byte_size BETWEEN 1 AND 5242880
    AND public.karixo_rls_profile_photo_bound(id,owner_user_id)
  )
  WITH CHECK (
    public.karixo_rls_has_permission('admin.specialists.verify')
    AND visibility='public' AND bucket='avatars'
    AND lower(folder) IN ('avatar','avatars','profile')
    AND content_type IN ('image/jpeg','image/png','image/webp')
    AND byte_size BETWEEN 1 AND 5242880
    AND public.karixo_rls_profile_photo_bound(id,owner_user_id)
    AND public.karixo_rls_profile_photo_metadata_intact(id,owner_user_id,bucket,folder,content_type,byte_size,object_key)
  );--> statement-breakpoint
DO $stored_files_profile_photo_approve_backend$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT UPDATE(visibility) ON public.stored_files TO karixo_backend_api;
    EXECUTE 'DROP POLICY IF EXISTS karixo_stored_files_profile_photo_approve_backend ON public.stored_files';
    EXECUTE 'CREATE POLICY karixo_stored_files_profile_photo_approve_backend ON public.stored_files FOR UPDATE TO karixo_backend_api USING (public.karixo_rls_has_permission(''admin.specialists.verify'') AND visibility=''private'' AND bucket=''avatars'' AND lower(folder) IN (''avatar'',''avatars'',''profile'') AND content_type IN (''image/jpeg'',''image/png'',''image/webp'') AND byte_size BETWEEN 1 AND 5242880 AND public.karixo_rls_profile_photo_bound(id,owner_user_id)) WITH CHECK (public.karixo_rls_has_permission(''admin.specialists.verify'') AND visibility=''public'' AND bucket=''avatars'' AND lower(folder) IN (''avatar'',''avatars'',''profile'') AND content_type IN (''image/jpeg'',''image/png'',''image/webp'') AND byte_size BETWEEN 1 AND 5242880 AND public.karixo_rls_profile_photo_bound(id,owner_user_id) AND public.karixo_rls_profile_photo_metadata_intact(id,owner_user_id,bucket,folder,content_type,byte_size,object_key))';
  END IF;
END
$stored_files_profile_photo_approve_backend$;--> statement-breakpoint
-- Full replacement of the 0141 visibility helper: adds the staff review branch
-- for private profile-photo staging bound to a specialist profile photo. The
-- owner branch above already grants owners their own private rows.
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
    WHEN p_bucket='avatars' AND lower(p_folder) IN ('avatar','avatars','profile')
      AND p_content_type IN ('image/jpeg','image/png','image/webp')
      AND public.karixo_rls_has_permission('admin.specialists.verify')
      AND EXISTS(SELECT 1 FROM public.specialist_personnel_photos p
        JOIN public.specialist_profiles sp ON sp.id=p.specialist_id JOIN public.users u ON u.id=sp.user_id
        WHERE p.file_id=p_id AND p.photo_kind='profile' AND sp.user_id=p_owner_user_id AND u.role::text='specialist'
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
REVOKE ALL ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) TO karixo_runtime;--> statement-breakpoint
DO $stored_file_visibility_backend$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) TO karixo_backend_api;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_has_permission(text) TO karixo_backend_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_migrator') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) TO karixo_migrator;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_has_permission(text) TO karixo_migrator;
  END IF;
END
$stored_file_visibility_backend$;--> statement-breakpoint
-- Approved specialist profile avatars become public media; every unapproved
-- public specialist avatar (including historical rows) stays hidden.
ALTER POLICY karixo_specialist_avatar_public_select_guard ON public.stored_files
  USING (NOT (bucket = 'avatars' AND visibility = 'public'
    AND public.karixo_rls_is_specialist_account(owner_user_id)
    AND NOT public.karixo_rls_profile_photo_approved(id, owner_user_id, bucket, folder, content_type, byte_size, visibility)));--> statement-breakpoint
DO $specialist_avatar_backend_select_guard$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    -- 0113 only created the backend guard when the backend role already
    -- existed, so recreate instead of ALTER to heal older databases too.
    EXECUTE 'DROP POLICY IF EXISTS karixo_specialist_avatar_backend_public_select_guard ON public.stored_files';
    EXECUTE 'CREATE POLICY karixo_specialist_avatar_backend_public_select_guard ON public.stored_files AS RESTRICTIVE FOR SELECT TO karixo_backend_api USING (NOT (bucket = ''avatars'' AND visibility = ''public'' AND public.karixo_rls_is_specialist_account(owner_user_id) AND NOT public.karixo_rls_profile_photo_approved(id, owner_user_id, bucket, folder, content_type, byte_size, visibility)))';
  END IF;
END
$specialist_avatar_backend_select_guard$;
