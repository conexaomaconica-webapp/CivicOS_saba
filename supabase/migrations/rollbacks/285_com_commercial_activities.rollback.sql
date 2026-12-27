-- ============================================================================
-- Rollback Migration 285: COM-2D — Registro de Visitas e Atividades Comerciais
-- ============================================================================

BEGIN;

DROP TRIGGER IF EXISTS trg_commercial_lead_activities_no_delete ON public.commercial_lead_activities;
DROP FUNCTION IF EXISTS public.commercial_prevent_activity_delete();

DROP INDEX IF EXISTS public.uq_commercial_lead_activities_idempotency;
DROP INDEX IF EXISTS public.idx_commercial_lead_activities_responsible;
DROP INDEX IF EXISTS public.idx_commercial_lead_activities_follow_up;

ALTER TABLE public.commercial_import_rows
  DROP COLUMN IF EXISTS historical_visit_activity_id,
  DROP COLUMN IF EXISTS historical_visit_review_note,
  DROP COLUMN IF EXISTS historical_visit_reviewed_at,
  DROP COLUMN IF EXISTS historical_visit_reviewed_by;

ALTER TABLE public.commercial_lead_activities
  DROP COLUMN IF EXISTS correction_reason,
  DROP COLUMN IF EXISTS correction_of_activity_id,
  DROP COLUMN IF EXISTS idempotency_key,
  DROP COLUMN IF EXISTS on_behalf_reason,
  DROP COLUMN IF EXISTS import_row_id,
  DROP COLUMN IF EXISTS source_origin,
  DROP COLUMN IF EXISTS next_follow_up_at,
  DROP COLUMN IF EXISTS next_action,
  DROP COLUMN IF EXISTS evidence_note,
  DROP COLUMN IF EXISTS interest_plan,
  DROP COLUMN IF EXISTS is_effective_prospecting,
  DROP COLUMN IF EXISTS is_qualified_contact,
  DROP COLUMN IF EXISTS outcome,
  DROP COLUMN IF EXISTS participant_user_ids,
  DROP COLUMN IF EXISTS credited_representative_id,
  DROP COLUMN IF EXISTS responsible_user_id,
  DROP COLUMN IF EXISTS territory_id;

COMMIT;

