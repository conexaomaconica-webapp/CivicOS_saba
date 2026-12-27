-- ============================================================================
-- Rollback Migration 288: COM-MVP-01 — Hardening de RLS e Grants
-- ============================================================================

BEGIN;

DROP POLICY IF EXISTS commercial_alert_events_self_select ON public.commercial_alert_events;

ALTER TABLE public.commercial_job_runs DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_alert_events DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_agenda_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_protection_extensions DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_protection_events DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_protection_policies DISABLE ROW LEVEL SECURITY;

COMMIT;

