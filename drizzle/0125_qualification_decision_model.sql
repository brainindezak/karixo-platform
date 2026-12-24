-- Qualification decision model: explicit decision source, engine version,
-- evidence fingerprint, structured reason, and a transactional re-evaluation
-- outbox. Eligibility becomes a function of the evidence STATE: engine rows
-- are re-determined whenever evidence changes (event outbox + explicit
-- evaluation inside transacting gates); admin decisions are never rewritten
-- by the engine. Additive and backward-compatible: status/path semantics are
-- unchanged, new columns are nullable except decision_source (backfilled).
--> statement-breakpoint
ALTER TABLE public.specialist_service_qualifications
  ADD COLUMN IF NOT EXISTS decision_source text NOT NULL DEFAULT 'engine';--> statement-breakpoint
ALTER TABLE public.specialist_service_qualifications
  ADD COLUMN IF NOT EXISTS engine_version text;--> statement-breakpoint
ALTER TABLE public.specialist_service_qualifications
  ADD COLUMN IF NOT EXISTS evidence_fingerprint text;--> statement-breakpoint
ALTER TABLE public.specialist_service_qualifications
  ADD COLUMN IF NOT EXISTS evaluated_at timestamptz;--> statement-breakpoint
ALTER TABLE public.specialist_service_qualifications
  ADD COLUMN IF NOT EXISTS reason_code text;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ssq_decision_source_check'
      AND conrelid = 'public.specialist_service_qualifications'::regclass
  ) THEN
    ALTER TABLE public.specialist_service_qualifications
      ADD CONSTRAINT ssq_decision_source_check
      CHECK (decision_source IN ('engine', 'admin', 'legacy'));
  END IF;
END $$;--> statement-breakpoint
COMMENT ON COLUMN public.specialist_service_qualifications.decision_source IS
  'Who decided this row: engine (deterministic, recomputable), admin (explicit human decision, never auto-overwritten), legacy (pre-model rows).';--> statement-breakpoint
COMMENT ON COLUMN public.specialist_service_qualifications.engine_version IS
  'QUALIFICATION_ENGINE_VERSION that produced the current status (engine rows).';--> statement-breakpoint
COMMENT ON COLUMN public.specialist_service_qualifications.evidence_fingerprint IS
  'Hash of the evidence snapshot + risk rules used at the last engine evaluation; unchanged fingerprint = no-op re-evaluation.';--> statement-breakpoint
COMMENT ON COLUMN public.specialist_service_qualifications.evaluated_at IS
  'When the current status was last determined by the engine (null for untouched legacy rows).';--> statement-breakpoint
COMMENT ON COLUMN public.specialist_service_qualifications.reason_code IS
  'Structured machine-readable reason for the current status (see qualification engine).';--> statement-breakpoint
-- Backfill decision source from the only signal the old model recorded:
-- rows an admin decided carry reviewed_by; pre-model unattributed rows with
-- the legacy path stay 'legacy' (still recomputable); everything else was
-- engine-determined and keeps the 'engine' default.
UPDATE public.specialist_service_qualifications
  SET decision_source = 'admin'
  WHERE reviewed_by IS NOT NULL AND decision_source = 'engine';--> statement-breakpoint
UPDATE public.specialist_service_qualifications
  SET decision_source = 'legacy'
  WHERE reviewed_by IS NULL AND path = 'legacy' AND decision_source = 'engine';--> statement-breakpoint
-- Partial index for the recomputable candidate scan (drain / evaluate-all).
CREATE INDEX IF NOT EXISTS idx_ssq_engine_recomputable
  ON public.specialist_service_qualifications (specialist_id)
  WHERE decision_source IN ('engine', 'legacy')
    AND status IN ('pending', 'review_required', 'approved');--> statement-breakpoint
-- Transactional outbox for evidence-change re-evaluations. Writers insert a
-- row in the SAME transaction as the evidence change (no lost events), then
-- drain synchronously after commit; leftovers are drained by later writes or
-- superseded by explicit evaluation inside transacting gates. Service-scoped
-- dedupe via partial unique indexes keeps repeated events idempotent.
CREATE TABLE IF NOT EXISTS public.qualification_re_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  specialist_id text NOT NULL REFERENCES public.specialist_profiles(id) ON DELETE CASCADE,
  service_id text REFERENCES public.services(id) ON DELETE CASCADE,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_qre_specialist_id
  ON public.qualification_re_evaluations (specialist_id);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_qre_service_id
  ON public.qualification_re_evaluations (service_id);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_qre_pending_drain
  ON public.qualification_re_evaluations (created_at)
  WHERE status = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS uq_qre_pending_specialist
  ON public.qualification_re_evaluations (specialist_id)
  WHERE status = 'pending' AND service_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS uq_qre_pending_specialist_service
  ON public.qualification_re_evaluations (specialist_id, service_id)
  WHERE status = 'pending' AND service_id IS NOT NULL;--> statement-breakpoint
COMMENT ON TABLE public.qualification_re_evaluations IS
  'Outbox: one pending row per (specialist[, service]) evidence-change event; drained by the central qualification evaluator. Errors are recorded in last_error (SQLSTATE/code only, never evidence payloads).';--> statement-breakpoint
-- RLS: server-internal management table (same contract as 0098 tables).
-- Runtime role usable inside the application; admin mutations guarded by
-- app-layer RBAC. No end-user role access.
ALTER TABLE public.qualification_re_evaluations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS karixo_runtime_access ON public.qualification_re_evaluations;
CREATE POLICY karixo_runtime_access ON public.qualification_re_evaluations TO karixo_runtime
  USING (true) WITH CHECK (true);--> statement-breakpoint
REVOKE ALL ON public.qualification_re_evaluations FROM PUBLIC, authenticated;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.qualification_re_evaluations TO karixo_runtime;--> statement-breakpoint
DO $backend_grants$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='karixo_backend_api') THEN
    REVOKE ALL ON public.qualification_re_evaluations FROM karixo_backend_api;
    ALTER TABLE public.qualification_re_evaluations ENABLE ROW LEVEL SECURITY;
  END IF;
END
$backend_grants$;
