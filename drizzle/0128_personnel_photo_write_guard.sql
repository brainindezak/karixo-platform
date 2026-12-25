-- Mission 9 refinement: align the personnel-photo write guard with the
-- per-kind trust-evidence model. Migration 0126 updated the RLS insert
-- policy (service-ready required, NO identity requirement) but left this
-- trigger requiring a verified api.ir identity on both INSERT and admin
-- approval — which silently broke photo submission and review for exactly
-- the specialists Mission 9 targets (active without the optional identity
-- inquiries).
--
-- New semantics:
--   INSERT: owner-scoped, service-ready required, NO identity requirement;
--           per-kind private-file rules mirror the 0126 insert policy
--           (personal: documents/personnel-photo private image <= 5MB;
--           profile: avatars bucket, avatar folders, private image <= 5MB).
--   UPDATE (admin review): pending -> approved/rejected only; actor holds
--           admin.specialists.verify; reviewed_by = actor; rejected requires
--           a 5..500 char reason; approved carries no reason. No identity or
--           service-ready prerequisite — review only records evidence.
--   The old blanket "no insert once any photo is approved" clause is dropped:
--   the per-kind partial unique pending index is the duplicate guard, and a
--   profile photo must remain replaceable after approval.
CREATE OR REPLACE FUNCTION public.karixo_specialist_personnel_photo_write_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE actor text;
BEGIN
  actor:=public.karixo_rls_user_id();
  IF TG_OP='INSERT' THEN
    IF actor IS NULL OR NEW.status<>'pending' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.rejection_reason IS NOT NULL
      OR NOT public.karixo_rls_specialist_onboarding_service_ready(NEW.specialist_id)
      OR NOT EXISTS(SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=NEW.file_id
        WHERE sp.id=NEW.specialist_id AND sp.user_id=actor AND f.owner_user_id=sp.user_id
          AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
          AND ((NEW.photo_kind='personal' AND f.bucket='documents' AND lower(f.folder)='personnel-photo' AND f.visibility='private')
            OR (NEW.photo_kind='profile' AND f.bucket='avatars' AND lower(f.folder) IN ('avatar','avatars','profile') AND f.visibility='private')))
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
