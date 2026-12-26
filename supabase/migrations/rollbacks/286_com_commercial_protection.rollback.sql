-- ============================================================================
-- Rollback Migration 286: COM-2E — Reserva, Proteção e Liberação Automática
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.expire_commercial_lead_protections(UUID, TIMESTAMPTZ);
DROP FUNCTION IF EXISTS public.execute_commercial_lead_protection(
  UUID, UUID, UUID, TEXT, UUID, UUID, UUID, INTEGER, INTEGER, TEXT, TEXT, TIMESTAMPTZ
);

DROP TABLE IF EXISTS public.commercial_protection_extensions;
DROP TABLE IF EXISTS public.commercial_protection_events;

DROP INDEX IF EXISTS public.idx_commercial_leads_protection_expires;

ALTER TABLE public.commercial_leads
  DROP COLUMN IF EXISTS protection_reason,
  DROP COLUMN IF EXISTS protection_version,
  DROP COLUMN IF EXISTS protection_source_activity_id,
  DROP COLUMN IF EXISTS protection_policy_id,
  DROP COLUMN IF EXISTS protection_expires_at,
  DROP COLUMN IF EXISTS protection_started_at,
  DROP COLUMN IF EXISTS protection_state;

DROP TABLE IF EXISTS public.commercial_protection_policies;

COMMIT;

