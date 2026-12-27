-- ============================================================================
-- Rollback da Migration 284: COM-2C — Atribuições e Transferências Comerciais
-- ============================================================================
-- Remove apenas os objetos da migration 284, preservando commercial_leads,
-- commercial_lead_activities, COM-1, COM-2A e Gates 1A–1E.
-- ============================================================================

DROP FUNCTION IF EXISTS public.execute_commercial_lead_assignment(UUID, UUID, UUID, TEXT, UUID, UUID[], INTEGER, TEXT, UUID, TEXT);
DROP TABLE IF EXISTS public.commercial_lead_assignment_events;

ALTER TABLE public.commercial_leads
  DROP COLUMN IF EXISTS collaborator_user_ids,
  DROP COLUMN IF EXISTS closing_representative_id,
  DROP COLUMN IF EXISTS previous_representative_id,
  DROP COLUMN IF EXISTS assignment_version;

