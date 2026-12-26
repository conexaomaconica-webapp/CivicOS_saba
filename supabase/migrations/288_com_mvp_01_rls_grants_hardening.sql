-- ============================================================================
-- Migration 288: COM-MVP-01 — Hardening de RLS e Grants (286 e 287)
-- Garante Row Level Security em todas as tabelas comerciais criadas em 286/287
-- e revoga EXECUTE de PUBLIC nas funções SECURITY DEFINER da 286.
-- ============================================================================

BEGIN;

-- 1. Habilitar RLS nas tabelas criadas em 286 e 287
ALTER TABLE public.commercial_protection_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_protection_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_protection_extensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_agenda_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_alert_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_job_runs ENABLE ROW LEVEL SECURITY;

-- 2. Políticas fail-closed (acesso apenas via service_role / server actions autenticadas;
--    alertas também legíveis pelo próprio destinatário autenticado)
DROP POLICY IF EXISTS commercial_alert_events_self_select ON public.commercial_alert_events;
CREATE POLICY commercial_alert_events_self_select
  ON public.commercial_alert_events
  FOR SELECT
  TO authenticated
  USING (recipient_user_id = auth.uid());

-- 3. Revogar EXECUTE de PUBLIC/anon nas funções SECURITY DEFINER da 286
REVOKE ALL ON FUNCTION public.execute_commercial_lead_protection(
  UUID, UUID, UUID, TEXT, UUID, UUID, UUID, INTEGER, INTEGER, TEXT, TEXT, TIMESTAMPTZ
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.expire_commercial_lead_protections(
  UUID, TIMESTAMPTZ
) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.execute_commercial_lead_protection(
      UUID, UUID, UUID, TEXT, UUID, UUID, UUID, INTEGER, INTEGER, TEXT, TEXT, TIMESTAMPTZ
    ) TO service_role;

    GRANT EXECUTE ON FUNCTION public.expire_commercial_lead_protections(
      UUID, TIMESTAMPTZ
    ) TO service_role;
  END IF;
END $$;

COMMIT;

