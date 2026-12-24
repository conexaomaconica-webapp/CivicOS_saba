-- ============================================================================
-- Migration 281: Coluna idempotency_key em bolao_entries (incremental)
-- ============================================================================

ALTER TABLE public.bolao_entries
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bolao_entries_idempotency
  ON public.bolao_entries (tenant_id, campaign_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND btrim(idempotency_key) <> '';

