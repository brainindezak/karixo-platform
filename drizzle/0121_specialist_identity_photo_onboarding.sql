-- Specialist activation requires a configured active service, live API.ir Basic
-- identity evidence, and an administrator-approved private personnel photo.
-- No raw national code, birth date, legal name, provider payload, or photo bytes
-- are stored in these new workflow tables.
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.specialist_onboarding_identity (
  specialist_id text PRIMARY KEY REFERENCES public.specialist_profiles(id) ON DELETE CASCADE,
  status varchar(24) NOT NULL DEFAULT 'not_started',
  shahkar_status varchar(24) NOT NULL DEFAULT 'not_started',
  person_info_status varchar(24) NOT NULL DEFAULT 'not_started',
  provider_source varchar(24) NOT NULL DEFAULT 'unavailable',
  provider_case_id uuid,
  reason_code varchar(80),
  last_attempt_at timestamptz,
  verified_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT specialist_onboarding_identity_status_check CHECK(status IN ('not_started','pending','verified','rejected','provider_unavailable')),
  CONSTRAINT specialist_onboarding_identity_shahkar_status_check CHECK(shahkar_status IN ('not_started','pending','verified','mismatch','provider_unavailable')),
  CONSTRAINT specialist_onboarding_identity_person_info_status_check CHECK(person_info_status IN ('not_started','pending','verified','mismatch','provider_unavailable')),
  CONSTRAINT specialist_onboarding_identity_provider_source_check CHECK(provider_source IN ('apiir-live','unavailable','synthetic')),
  CONSTRAINT specialist_onboarding_identity_verified_requires_live_evidence CHECK(status <> 'verified' OR
    (provider_source='apiir-live' AND shahkar_status='verified' AND person_info_status='verified'
      AND provider_case_id IS NOT NULL AND verified_at IS NOT NULL AND expires_at>verified_at))
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_specialist_onboarding_identity_status ON public.specialist_onboarding_identity(status,updated_at);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.specialist_personnel_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  specialist_id text NOT NULL REFERENCES public.specialist_profiles(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES public.stored_files(id) ON DELETE RESTRICT,
  status varchar(16) NOT NULL DEFAULT 'pending',
  reviewed_by text REFERENCES public.users(id) ON DELETE SET NULL,
  rejection_reason text,
  reviewed_at timestamptz,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT specialist_personnel_photos_status_check CHECK(status IN ('pending','approved','rejected')),
  CONSTRAINT specialist_personnel_photos_review_state_check CHECK(
    (status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL)
    OR (status='approved' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NULL)
    OR (status='rejected' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
      AND rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) BETWEEN 5 AND 500)
  )
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS idx_specialist_personnel_photos_file_id_unique ON public.specialist_personnel_photos(file_id);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS idx_specialist_personnel_photos_one_pending ON public.specialist_personnel_photos(specialist_id) WHERE status='pending';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_specialist_personnel_photos_latest ON public.specialist_personnel_photos(specialist_id,submitted_at DESC,created_at DESC,id DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_specialist_personnel_photos_reviewed_by ON public.specialist_personnel_photos(reviewed_by);--> statement-breakpoint
-- Definer-only service readiness returns a boolean for final photo review. It
-- follows the same active category ancestry rule as the public service catalog.
CREATE OR REPLACE FUNCTION public.karixo_rls_specialist_onboarding_service_ready(p_specialist_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
  WITH RECURSIVE paths(service_id,parent_id,all_active,depth) AS (
    SELECT s.id,c.parent_id,(s.is_active AND c.is_active),0
      FROM public.specialist_services ss
      JOIN public.services s ON s.id=ss.service_id AND s.is_active
      JOIN public.service_booking_configs cfg ON cfg.specialist_id=ss.specialist_id AND cfg.service_id=ss.service_id
        AND cfg.is_active AND jsonb_typeof(cfg.delivery_modes)='array' AND jsonb_array_length(cfg.delivery_modes)>0
      JOIN public.categories c ON c.id=s.category_id
     WHERE ss.specialist_id=p_specialist_id AND ss.is_active
       AND EXISTS(SELECT 1 FROM public.specialist_profiles own
         WHERE own.id=ss.specialist_id AND (own.user_id=public.karixo_rls_user_id()
           OR public.karixo_rls_has_permission('admin.specialists.verify')))
    UNION ALL
    SELECT path.service_id,c.parent_id,(path.all_active AND c.is_active),path.depth+1
      FROM public.categories c JOIN paths path ON c.id=path.parent_id WHERE path.depth<2
  )
  SELECT p_specialist_id IS NOT NULL AND EXISTS(
    SELECT 1 FROM paths GROUP BY service_id
    HAVING count(*) BETWEEN 2 AND 3 AND bool_and(all_active) AND bool_or(parent_id IS NULL)
  )
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_rls_specialist_onboarding_service_ready(text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_specialist_onboarding_service_ready(text) TO karixo_runtime;--> statement-breakpoint
DO $onboarding_service_ready_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_specialist_onboarding_service_ready(text) TO karixo_backend_api;
  END IF;
END
$onboarding_service_ready_backend$;--> statement-breakpoint
ALTER TABLE public.specialist_onboarding_identity ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.specialist_personnel_photos ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.specialist_onboarding_identity,public.specialist_personnel_photos FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
GRANT SELECT ON public.specialist_onboarding_identity,public.specialist_personnel_photos TO karixo_runtime;--> statement-breakpoint
CREATE POLICY karixo_specialist_onboarding_identity_select ON public.specialist_onboarding_identity FOR SELECT TO karixo_runtime
  USING (EXISTS(SELECT 1 FROM public.specialist_profiles sp WHERE sp.id=specialist_id AND
    (sp.user_id=public.karixo_rls_user_id() OR public.karixo_rls_has_permission('admin.specialists.verify'))));--> statement-breakpoint
CREATE POLICY karixo_specialist_personnel_photos_select ON public.specialist_personnel_photos FOR SELECT TO karixo_runtime
  USING (EXISTS(SELECT 1 FROM public.specialist_profiles sp WHERE sp.id=specialist_id AND
    (sp.user_id=public.karixo_rls_user_id() OR public.karixo_rls_has_permission('admin.specialists.verify'))));--> statement-breakpoint
GRANT INSERT(id,specialist_id,file_id,status,reviewed_by,rejection_reason,reviewed_at,submitted_at,created_at)
  ON public.specialist_personnel_photos TO karixo_runtime;--> statement-breakpoint
GRANT UPDATE(status,reviewed_by,rejection_reason,reviewed_at)
  ON public.specialist_personnel_photos TO karixo_runtime;--> statement-breakpoint
CREATE POLICY karixo_specialist_personnel_photos_insert ON public.specialist_personnel_photos FOR INSERT TO karixo_runtime
  WITH CHECK (status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL AND EXISTS(
    SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=file_id
    WHERE sp.id=specialist_id AND sp.user_id=public.karixo_rls_user_id() AND f.owner_user_id=sp.user_id
      AND f.bucket='documents' AND lower(f.folder)='personnel-photo' AND f.visibility='private'
      AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880
  ) AND public.karixo_rls_specialist_onboarding_service_ready(specialist_id) AND EXISTS(
    SELECT 1 FROM public.specialist_onboarding_identity i WHERE i.specialist_id=public.specialist_personnel_photos.specialist_id
      AND i.status='verified' AND i.provider_source='apiir-live' AND i.shahkar_status='verified'
      AND i.person_info_status='verified' AND i.provider_case_id IS NOT NULL
      AND i.verified_at IS NOT NULL AND i.expires_at>statement_timestamp()
  ));--> statement-breakpoint
CREATE POLICY karixo_specialist_personnel_photos_update ON public.specialist_personnel_photos FOR UPDATE TO karixo_runtime
  USING (public.karixo_rls_has_permission('admin.specialists.verify') AND status='pending')
  WITH CHECK (public.karixo_rls_has_permission('admin.specialists.verify') AND status IN ('approved','rejected')
    AND reviewed_by=public.karixo_rls_user_id() AND reviewed_at IS NOT NULL
    AND ((status='approved' AND rejection_reason IS NULL) OR
      (status='rejected' AND rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) BETWEEN 5 AND 500)));--> statement-breakpoint
-- Applicant DML cannot create provider evidence. The worker bridge below is
-- executable only by the isolated paid identity job role; it also requires the
-- invoice to be paid, both booked API.ir lines to have succeeded, a persisted
-- verified Shahkar + PersonInfo case, and an unexpired KIV profile.
CREATE OR REPLACE FUNCTION public.karixo_specialist_onboarding_identity_evidence_valid(
  p_specialist_id text,p_case_id uuid,p_expires_at timestamptz
)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE valid boolean:=false;
BEGIN
  IF p_specialist_id IS NULL OR p_case_id IS NULL OR p_expires_at IS NULL OR
     to_regclass('public.identity_profiles') IS NULL OR to_regclass('public.identity_verification_cases') IS NULL OR
     to_regclass('public.identity_verification_steps') IS NULL THEN RETURN false; END IF;
  EXECUTE $query$
    SELECT EXISTS(
      SELECT 1 FROM public.specialist_profiles sp
      JOIN public.identity_profiles ip ON ip.user_id=sp.user_id
      JOIN public.identity_verification_cases c ON c.id=$2 AND c.user_id=sp.user_id
      JOIN public.identity_verification_steps shahkar ON shahkar.case_id=c.id AND shahkar.step='shahkar'
      JOIN public.identity_verification_steps person ON person.case_id=c.id AND person.step='person'
      WHERE sp.id=$1 AND c.kind='BASIC' AND c.scope='' AND c.status='VERIFIED'
        AND c.finished_at IS NOT NULL AND c.profile_version=ip.version AND c.claim_fingerprint=ip.claim_fingerprint
        AND c.policy_version=ip.policy_version AND ip.state='VERIFIED' AND ip.policy_version='identity-pilot-v1'
        AND ip.verified_at IS NOT NULL AND ip.expires_at=$3 AND ip.expires_at>clock_timestamp()
        AND shahkar.source='apiir-live' AND shahkar.status='VERIFIED'
        AND person.source='apiir-live' AND person.status='VERIFIED'
    )
  $query$ INTO valid USING p_specialist_id,p_case_id,p_expires_at;
  RETURN coalesce(valid,false);
EXCEPTION WHEN undefined_table OR undefined_column THEN
  RETURN false;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_specialist_onboarding_identity_evidence_valid(text,uuid,timestamptz) FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_specialist_onboarding_record_identity(p_user_id text,p_idempotency_key uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE match record;
BEGIN
  IF p_user_id IS NULL OR p_idempotency_key IS NULL THEN RETURN false; END IF;
  IF to_regclass('public.identity_profiles') IS NULL OR to_regclass('public.identity_verification_cases') IS NULL OR
     to_regclass('public.identity_verification_steps') IS NULL OR to_regclass('public.identity_invoices') IS NULL OR
     to_regclass('public.identity_invoice_items') IS NULL THEN RETURN false; END IF;
  EXECUTE $query$
    SELECT sp.id AS specialist_id,c.id AS case_id,ip.verified_at,ip.expires_at
      FROM public.users u JOIN public.specialist_profiles sp ON sp.user_id=u.id
      JOIN public.identity_profiles ip ON ip.user_id=u.id
      JOIN public.identity_verification_cases c ON c.user_id=u.id AND c.idempotency_key=$2
      JOIN public.identity_invoices i ON i.id=$2 AND i.user_id=u.id AND i.case_id=c.id
        AND i.status IN ('PROCESSING','FINISHED') AND i.paid_at IS NOT NULL
        AND i.paid_amount=i.total AND i.track_id IS NOT NULL AND i.bank_reference IS NOT NULL
      JOIN public.identity_invoice_items shahkar_line ON shahkar_line.invoice_id=i.id
        AND shahkar_line.operation='Shahkar' AND shahkar_line.status='SUCCEEDED'
      JOIN public.identity_invoice_items person_line ON person_line.invoice_id=i.id
        AND person_line.operation='PersonInfo' AND person_line.status='SUCCEEDED'
      WHERE u.id=$1 AND u.role='specialist' AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL
        AND ip.state='VERIFIED' AND ip.policy_version='identity-pilot-v1' AND ip.expires_at>clock_timestamp()
      LIMIT 1
  $query$ INTO match USING p_user_id,p_idempotency_key;
  IF match.specialist_id IS NULL OR NOT public.karixo_specialist_onboarding_identity_evidence_valid(match.specialist_id,match.case_id,match.expires_at) THEN RETURN false; END IF;
  INSERT INTO public.specialist_onboarding_identity(specialist_id,status,shahkar_status,person_info_status,provider_source,
    provider_case_id,last_attempt_at,verified_at,expires_at,updated_at)
  VALUES(match.specialist_id,'verified','verified','verified','apiir-live',match.case_id,statement_timestamp(),match.verified_at,match.expires_at,statement_timestamp())
  ON CONFLICT(specialist_id) DO UPDATE SET status='verified',shahkar_status='verified',person_info_status='verified',
    provider_source='apiir-live',provider_case_id=EXCLUDED.provider_case_id,reason_code=NULL,last_attempt_at=EXCLUDED.last_attempt_at,
    verified_at=EXCLUDED.verified_at,expires_at=EXCLUDED.expires_at,updated_at=statement_timestamp();
  RETURN true;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_specialist_onboarding_record_identity(text,uuid) FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
DO $onboarding_identity_worker$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_identity_job') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.karixo_specialist_onboarding_record_identity(text,uuid) TO karixo_identity_job';
  END IF;
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    EXECUTE 'REVOKE ALL ON public.specialist_onboarding_identity,public.specialist_personnel_photos FROM karixo_backend_api';
    EXECUTE 'GRANT SELECT ON public.specialist_onboarding_identity,public.specialist_personnel_photos TO karixo_backend_api';
    EXECUTE 'GRANT INSERT(id,specialist_id,file_id,status,reviewed_by,rejection_reason,reviewed_at,submitted_at,created_at) ON public.specialist_personnel_photos TO karixo_backend_api';
    EXECUTE 'GRANT UPDATE(status,reviewed_by,rejection_reason,reviewed_at) ON public.specialist_personnel_photos TO karixo_backend_api';
    EXECUTE 'CREATE POLICY karixo_specialist_onboarding_identity_backend_select ON public.specialist_onboarding_identity FOR SELECT TO karixo_backend_api USING (EXISTS(SELECT 1 FROM public.specialist_profiles sp WHERE sp.id=specialist_id AND (sp.user_id=public.karixo_rls_user_id() OR public.karixo_rls_has_permission(''admin.specialists.verify''))))';
    EXECUTE 'CREATE POLICY karixo_specialist_personnel_photos_backend_select ON public.specialist_personnel_photos FOR SELECT TO karixo_backend_api USING (EXISTS(SELECT 1 FROM public.specialist_profiles sp WHERE sp.id=specialist_id AND (sp.user_id=public.karixo_rls_user_id() OR public.karixo_rls_has_permission(''admin.specialists.verify''))))';
    EXECUTE 'CREATE POLICY karixo_specialist_personnel_photos_backend_insert ON public.specialist_personnel_photos FOR INSERT TO karixo_backend_api WITH CHECK (status=''pending'' AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL AND public.karixo_rls_specialist_onboarding_service_ready(public.specialist_personnel_photos.specialist_id) AND EXISTS(SELECT 1 FROM public.specialist_onboarding_identity i WHERE i.specialist_id=public.specialist_personnel_photos.specialist_id AND i.status=''verified'' AND i.provider_source=''apiir-live'' AND i.shahkar_status=''verified'' AND i.person_info_status=''verified'' AND i.provider_case_id IS NOT NULL AND i.verified_at IS NOT NULL AND i.expires_at>statement_timestamp()) AND EXISTS(SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=public.specialist_personnel_photos.file_id WHERE sp.id=public.specialist_personnel_photos.specialist_id AND sp.user_id=public.karixo_rls_user_id() AND f.owner_user_id=sp.user_id AND f.bucket=''documents'' AND lower(f.folder)=''personnel-photo'' AND f.visibility=''private'' AND f.content_type IN (''image/jpeg'',''image/png'',''image/webp'') AND f.byte_size BETWEEN 1 AND 5242880))';
    EXECUTE 'CREATE POLICY karixo_specialist_personnel_photos_backend_update ON public.specialist_personnel_photos FOR UPDATE TO karixo_backend_api USING (public.karixo_rls_has_permission(''admin.specialists.verify'') AND status=''pending'') WITH CHECK (public.karixo_rls_has_permission(''admin.specialists.verify'') AND status IN (''approved'',''rejected'') AND reviewed_by=public.karixo_rls_user_id() AND reviewed_at IS NOT NULL AND ((status=''approved'' AND rejection_reason IS NULL) OR (status=''rejected'' AND rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) BETWEEN 5 AND 500)))';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.karixo_rls_has_permission(text) TO karixo_backend_api';
  END IF;
END
$onboarding_identity_worker$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_specialist_personnel_photo_write_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $function$
DECLARE actor text;
BEGIN
  actor:=public.karixo_rls_user_id();
  IF TG_OP='INSERT' THEN
    IF actor IS NULL OR NEW.status<>'pending' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.rejection_reason IS NOT NULL
      OR EXISTS(SELECT 1 FROM public.specialist_personnel_photos p WHERE p.specialist_id=NEW.specialist_id AND p.status='approved')
      OR NOT public.karixo_rls_specialist_onboarding_service_ready(NEW.specialist_id)
      OR NOT EXISTS(SELECT 1 FROM public.specialist_onboarding_identity i WHERE i.specialist_id=NEW.specialist_id
        AND i.status='verified' AND i.provider_source='apiir-live' AND i.shahkar_status='verified'
        AND i.person_info_status='verified' AND i.provider_case_id IS NOT NULL
        AND i.verified_at IS NOT NULL AND i.expires_at>statement_timestamp())
      OR NOT EXISTS(SELECT 1 FROM public.specialist_profiles sp JOIN public.stored_files f ON f.id=NEW.file_id
        WHERE sp.id=NEW.specialist_id AND sp.user_id=actor AND f.owner_user_id=sp.user_id AND f.bucket='documents'
          AND lower(f.folder)='personnel-photo' AND f.visibility='private'
          AND f.content_type IN ('image/jpeg','image/png','image/webp') AND f.byte_size BETWEEN 1 AND 5242880)
    THEN RAISE EXCEPTION 'invalid private personnel photo submission' USING ERRCODE='42501'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id,NEW.specialist_id,NEW.file_id,NEW.submitted_at,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.specialist_id,OLD.file_id,OLD.submitted_at,OLD.created_at)
  THEN RAISE EXCEPTION 'personnel photo evidence is immutable' USING ERRCODE='42501'; END IF;
  IF (NEW.status,NEW.reviewed_by,NEW.reviewed_at,NEW.rejection_reason) IS NOT DISTINCT FROM (OLD.status,OLD.reviewed_by,OLD.reviewed_at,OLD.rejection_reason) THEN RETURN NEW; END IF;
  IF OLD.status<>'pending' OR NEW.status NOT IN ('approved','rejected') OR actor IS NULL OR NOT public.karixo_rls_has_permission('admin.specialists.verify')
    OR NEW.reviewed_by IS DISTINCT FROM actor OR NEW.reviewed_at IS NULL OR NEW.reviewed_at>statement_timestamp()+interval '1 minute'
    OR (NEW.status='approved' AND (NEW.rejection_reason IS NOT NULL OR NOT public.karixo_rls_specialist_onboarding_service_ready(NEW.specialist_id)
      OR NOT EXISTS(SELECT 1 FROM public.specialist_onboarding_identity i WHERE i.specialist_id=NEW.specialist_id AND i.status='verified'
        AND i.provider_source='apiir-live' AND i.shahkar_status='verified' AND i.person_info_status='verified'
        AND i.expires_at>statement_timestamp())))
    OR (NEW.status='rejected' AND (NEW.rejection_reason IS NULL OR length(btrim(NEW.rejection_reason)) NOT BETWEEN 5 AND 500))
  THEN RAISE EXCEPTION 'invalid personnel photo review or onboarding prerequisite' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END
$function$;--> statement-breakpoint
CREATE TRIGGER specialist_personnel_photo_write_guard BEFORE INSERT OR UPDATE ON public.specialist_personnel_photos
  FOR EACH ROW EXECUTE FUNCTION public.karixo_specialist_personnel_photo_write_guard();--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_specialist_personnel_photo_write_guard() FROM PUBLIC,authenticated,karixo_runtime;--> statement-breakpoint
-- Expand only the private-upload lane for this one-purpose image folder.
CREATE POLICY karixo_stored_files_personnel_photo_insert ON public.stored_files FOR INSERT TO karixo_runtime
  WITH CHECK(owner_user_id=public.karixo_rls_user_id() AND bucket='documents' AND lower(folder)='personnel-photo'
    AND visibility='private' AND content_type IN ('image/jpeg','image/png','image/webp') AND byte_size BETWEEN 1 AND 5242880);--> statement-breakpoint
DO $stored_files_personnel_photo_insert_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    EXECUTE 'CREATE POLICY karixo_stored_files_personnel_photo_insert_backend ON public.stored_files FOR INSERT TO karixo_backend_api WITH CHECK(owner_user_id=public.karixo_rls_user_id() AND bucket=''documents'' AND lower(folder)=''personnel-photo'' AND visibility=''private'' AND content_type IN (''image/jpeg'',''image/png'',''image/webp'') AND byte_size BETWEEN 1 AND 5242880)';
  END IF;
END
$stored_files_personnel_photo_insert_backend$;--> statement-breakpoint
-- Private files become staff-readable only after a photo row binds this exact
-- stored object to the owner. Generic verification-document access remains
-- limited to the existing registered document flow.
CREATE OR REPLACE FUNCTION public.karixo_rls_stored_file_visible(
  p_id uuid,p_owner_user_id text,p_bucket text,p_folder text,p_content_type text,p_visibility text
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $function$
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
    WHEN lower(p_folder)='chat' THEN false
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
REVOKE ALL ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) TO karixo_runtime;--> statement-breakpoint
DO $stored_file_helper_backend$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) TO karixo_backend_api;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_has_permission(text) TO karixo_backend_api;
  END IF;
END
$stored_file_helper_backend$;--> statement-breakpoint
DO $stored_file_helper_migrator$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_migrator') THEN
    GRANT EXECUTE ON FUNCTION public.karixo_rls_stored_file_visible(uuid,text,text,text,text,text) TO karixo_migrator;
    GRANT EXECUTE ON FUNCTION public.karixo_rls_has_permission(text) TO karixo_migrator;
  END IF;
END
$stored_file_helper_migrator$;
