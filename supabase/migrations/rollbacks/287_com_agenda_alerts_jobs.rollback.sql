-- ============================================================================
-- Rollback Migration 287: COM-2F — Agenda Comercial, Alertas e Jobs
-- ============================================================================

BEGIN;

DROP TABLE IF EXISTS public.commercial_job_runs;
DROP TABLE IF EXISTS public.commercial_alert_events;
DROP TABLE IF EXISTS public.commercial_agenda_items;

ALTER TABLE public.commercial_protection_policies
  DROP COLUMN IF EXISTS max_backdate_days;

COMMIT;

