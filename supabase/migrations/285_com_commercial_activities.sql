-- ============================================================================
-- Migration 285: COM-2D — Registro de Visitas e Atividades Comerciais
-- Base: 229_commercial_leads_attributions, 282, 283, 284
-- Estratégia: 100% aditiva e retrocompatível sobre commercial_lead_activities
--             e commercial_import_rows (sem criar segunda tabela de atividades).
-- ============================================================================

BEGIN;

-- 1. Expandir tipos de atividade em commercial_lead_activities (preservando legados 229)
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT c.conname INTO v_constraint_name
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'commercial_lead_activities'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%activity_type%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.commercial_lead_activities DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.commercial_lead_activities
  ADD CONSTRAINT commercial_lead_activities_activity_type_check
  CHECK (activity_type IN (
    -- Legados Gate 1B (229)
    'contact', 'meeting', 'proposal_sent', 'follow_up', 'qualification', 'status_change', 'note',
    -- Canônicos COM-2D
    'in_person_visit', 'phone_call', 'whatsapp', 'online_meeting',
    'commercial_presentation', 'commercial_return', 'admin_note'
  ));

-- 2. Colunas aditivas para D05, qualificação, evidências, retorno e correção auditável
ALTER TABLE public.commercial_lead_activities
  ADD COLUMN IF NOT EXISTS territory_id UUID REFERENCES public.commercial_territories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS responsible_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS credited_representative_id UUID REFERENCES public.commercial_representatives(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS participant_user_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS outcome TEXT,
  ADD COLUMN IF NOT EXISTS is_qualified_contact BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_effective_prospecting BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS interest_plan TEXT,
  ADD COLUMN IF NOT EXISTS evidence_note TEXT,
  ADD COLUMN IF NOT EXISTS next_action TEXT,
  ADD COLUMN IF NOT EXISTS next_follow_up_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS source_origin TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS import_row_id UUID REFERENCES public.commercial_import_rows(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS on_behalf_reason TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS correction_of_activity_id UUID REFERENCES public.commercial_lead_activities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS correction_reason TEXT;

-- 3. Índices de consulta e idempotência
CREATE UNIQUE INDEX IF NOT EXISTS uq_commercial_lead_activities_idempotency
  ON public.commercial_lead_activities (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_commercial_lead_activities_responsible
  ON public.commercial_lead_activities (tenant_id, responsible_user_id, occurred_at DESC)
  WHERE responsible_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_commercial_lead_activities_follow_up
  ON public.commercial_lead_activities (tenant_id, next_follow_up_at)
  WHERE next_follow_up_at IS NOT NULL;

-- 4. Impedir exclusão silenciosa de atividades comerciais (integridade auditável COM-2D)
CREATE OR REPLACE FUNCTION public.commercial_prevent_activity_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'ACTIVITY_DELETE_FORBIDDEN: Atividades comerciais não podem ser excluídas; utilize correção auditada.'
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

DROP TRIGGER IF EXISTS trg_commercial_lead_activities_no_delete ON public.commercial_lead_activities;
CREATE TRIGGER trg_commercial_lead_activities_no_delete
  BEFORE DELETE ON public.commercial_lead_activities
  FOR EACH ROW EXECUTE FUNCTION public.commercial_prevent_activity_delete();

-- 5. Expandir validação de visitas históricas em commercial_import_rows (COM-2A -> COM-2D)
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT c.conname INTO v_constraint_name
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'commercial_import_rows'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%historical_visit_status%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.commercial_import_rows DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.commercial_import_rows
  ADD CONSTRAINT commercial_import_rows_historical_visit_status_check
  CHECK (historical_visit_status IN ('none', 'pending_validation', 'validated', 'rejected'));

ALTER TABLE public.commercial_import_rows
  ADD COLUMN IF NOT EXISTS historical_visit_reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS historical_visit_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS historical_visit_review_note TEXT,
  ADD COLUMN IF NOT EXISTS historical_visit_activity_id UUID REFERENCES public.commercial_lead_activities(id) ON DELETE SET NULL;

COMMIT;

