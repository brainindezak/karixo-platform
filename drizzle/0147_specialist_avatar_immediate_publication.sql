-- (Also replaces the 0128 personnel-photo write-guard trigger: it still
-- demanded status='pending' + reviewed_at NULL + service-ready + a PRIVATE
-- avatars file for every insert, which would reject the approved profile
-- rows the widened policy below now permits. 'personal' keeps the exact
-- 0128 insert rules; 'profile' mirrors client-avatar publication.)
-- Specialist profile photos publish immediately, exactly like client
-- avatars: drop the 0113/0145 restrictive publication guards that hid or
-- blocked specialist-owned public avatar files pending admin review, and
-- let the personnel-photo insert policy create APPROVED profile-kind rows
-- (the app promotes them to users.avatarUrl in the same transaction).
-- 'personal' identity portraits keep the pending-review + service-ready
-- rules unchanged. Historical rows are preserved.
--> statement-breakpoint
DROP POLICY IF EXISTS karixo_specialist_avatar_public_insert_guard ON public.stored_files;--> statement-breakpoint
DROP POLICY IF EXISTS karixo_specialist_avatar_public_select_guard ON public.stored_files;--> statement-breakpoint
DROP POLICY IF EXISTS karixo_specialist_avatar_backend_public_insert_guard ON public.stored_files;--> statement-breakpoint
DROP POLICY IF EXISTS karixo_specialist_avatar_backend_public_select_guard ON public.stored_files;--> statement-breakpoint
GRANT INSERT(status,reviewed_at) ON public.specialist_personnel_photos TO karixo_runtime;--> statement-breakpoint
DROP POLICY IF EXISTS karixo_specialist_personnel_photos_insert ON public.specialist_personnel_photos;--> statement-breakpoint
CREATE POLICY karixo_specialist_personnel_photos_insert ON public.specialist_personnel_photos FOR INSERT TO karixo_runtime
  WITH CHECK (reviewed_by IS NULL AND rejection_reason IS NULL
  AND (
    (photo_kind='personal' AND status='pending' AND reviewed_at IS NULL
     AND public.karixo_rls_specialist_onboarding_service_ready(specialist_id)
     AND EXISTS(
      SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=file_id
      WHERE sp.id=specialist_id AND sp.user_id=public.karixo_rls_user_id() AND f.owner_user_id=sp.user_id
        AND f.bucket='documents' AND lower(f.folder)='personnel-photo' AND f.visibility='private'
        AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
    ))
    OR
    (photo_kind='profile' AND status='approved' AND reviewed_at IS NOT NULL
     AND EXISTS(
      SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=file_id
      WHERE sp.id=specialist_id AND sp.user_id=public.karixo_rls_user_id() AND f.owner_user_id=sp.user_id
        AND f.bucket='avatars' AND lower(f.folder) IN ('avatar','avatars','profile')
        AND f.visibility IN ('private','public')
        AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
    ))
  ));--> statement-breakpoint
--> statement-breakpoint
-- The 0121 review-state CHECK demanded reviewed_by NOT NULL for every
-- approved row; a self-published profile photo has no reviewer, so allow
-- reviewed_by NULL exactly for photo_kind='profile' (personal approvals
-- still record the deciding admin).
ALTER TABLE public.specialist_personnel_photos DROP CONSTRAINT IF EXISTS specialist_personnel_photos_review_state_check;--> statement-breakpoint
ALTER TABLE public.specialist_personnel_photos ADD CONSTRAINT specialist_personnel_photos_review_state_check CHECK (
  (status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL)
  OR (status='approved' AND reviewed_at IS NOT NULL AND rejection_reason IS NULL AND (reviewed_by IS NOT NULL OR photo_kind='profile'))
  OR (status='rejected' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) BETWEEN 5 AND 500)
);--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_specialist_personnel_photo_write_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE actor text;
BEGIN
  actor:=public.karixo_rls_user_id();
  IF TG_OP='INSERT' THEN
    IF actor IS NULL OR NEW.reviewed_by IS NOT NULL OR NEW.rejection_reason IS NOT NULL
      OR (NEW.photo_kind='personal' AND (NEW.status<>'pending' OR NEW.reviewed_at IS NOT NULL
        OR NOT public.karixo_rls_specialist_onboarding_service_ready(NEW.specialist_id)))
      OR (NEW.photo_kind='profile' AND (NEW.status<>'approved' OR NEW.reviewed_at IS NULL))
      OR NEW.photo_kind NOT IN ('personal','profile')
      OR NOT EXISTS(SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=NEW.file_id
        WHERE sp.id=NEW.specialist_id AND sp.user_id=actor AND f.owner_user_id=sp.user_id
          AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
          AND ((NEW.photo_kind='personal' AND f.bucket='documents' AND lower(f.folder)='personnel-photo' AND f.visibility='private')
            OR (NEW.photo_kind='profile' AND f.bucket='avatars' AND lower(f.folder) IN ('avatar','avatars','profile') AND f.visibility IN ('private','public'))))
    THEN RAISE EXCEPTION 'invalid private personnel photo submission' USING ERRCODE='42501'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id,NEW.specialist_id,NEW.file_id,NEW.photo_kind,NEW.submitted_at,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.specialist_id,OLD.file_id,OLD.photo_kind,OLD.submitted_at,OLD.created_at)
  THEN RAISE EXCEPTION 'personnel photo evidence is immutable' USING ERRCODE='42501'; END IF;
  IF (NEW.status,NEW.reviewed_by,NEW.reviewed_at,NEW.rejection_reason) IS NOT DISTINCT FROM (OLD.status,OLD.reviewed_by,OLD.reviewed_at,OLD.rejection_reason) THEN RETURN NEW; END IF;
  IF OLD.status<>'pending' OR NEW.status NOT IN ('approved','rejected') OR actor IS NULL OR NOT public.karixo_rls_has_permission('admin.specialists.verify')
    OR NEW.reviewed_by IS DISTINCT FROM actor OR NEW.reviewed_at IS NULL OR NEW.reviewed_at>statement_timestamp()+interval '1 minute'
    OR (NEW.status='approved' AND NEW.rejection_reason IS NOT NULL)
    OR (NEW.status='rejected' AND (NEW.rejection_reason IS NULL OR length(btrim(NEW.rejection_reason)) NOT BETWEEN 5 AND 500))
  THEN RAISE EXCEPTION 'invalid personnel photo review' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_specialist_personnel_photo_write_guard() FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
DO $personnel_photo_immediate_backend$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT INSERT(status,reviewed_at) ON public.specialist_personnel_photos TO karixo_backend_api;
    EXECUTE 'DROP POLICY IF EXISTS karixo_specialist_personnel_photos_backend_insert ON public.specialist_personnel_photos';
    EXECUTE $policy$
      CREATE POLICY karixo_specialist_personnel_photos_backend_insert
        ON public.specialist_personnel_photos FOR INSERT TO karixo_backend_api
        WITH CHECK (
          reviewed_by IS NULL AND rejection_reason IS NULL
          AND (
            (photo_kind='personal' AND status='pending' AND reviewed_at IS NULL
             AND public.karixo_rls_specialist_onboarding_service_ready(public.specialist_personnel_photos.specialist_id)
             AND EXISTS(
              SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=public.specialist_personnel_photos.file_id
              WHERE sp.id=public.specialist_personnel_photos.specialist_id AND sp.user_id=public.karixo_rls_user_id() AND f.owner_user_id=sp.user_id
                AND f.bucket='documents' AND lower(f.folder)='personnel-photo' AND f.visibility='private'
                AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
            ))
            OR
            (photo_kind='profile' AND status='approved' AND reviewed_at IS NOT NULL
             AND EXISTS(
              SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=public.specialist_personnel_photos.file_id
              WHERE sp.id=public.specialist_personnel_photos.specialist_id AND sp.user_id=public.karixo_rls_user_id() AND f.owner_user_id=sp.user_id
                AND f.bucket='avatars' AND lower(f.folder) IN ('avatar','avatars','profile')
                AND f.visibility IN ('private','public')
                AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
            ))
          )
        )
    $policy$;
  END IF;
END
$personnel_photo_immediate_backend$;
