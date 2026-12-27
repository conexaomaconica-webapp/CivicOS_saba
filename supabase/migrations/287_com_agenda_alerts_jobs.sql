-- ============================================================================
-- Migration 287: COM-2F — Agenda Comercial, Alertas Idempotentes e Jobs
-- Base: 229, 282, 283, 284, 285, 286
-- Estratégia: 100% aditiva e retrocompatível
-- ============================================================================

BEGIN;

-- 1. Verificação complementar COM-2E: tornar limite de retrodatação parâmetro administrativo
ALTER TABLE public.commercial_protection_policies
  ADD COLUMN IF NOT EXISTS max_backdate_days INTEGER NOT NULL DEFAULT 14
    CHECK (max_backdate_days >= 0 AND max_backdate_days <= 90);

-- 2. Agenda comercial operacional (compromissos planejados, realizados, cancelados)
CREATE TABLE IF NOT EXISTS public.commercial_agenda_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  lead_id UUID NOT NULL,
  territory_id UUID REFERENCES public.commercial_territories(id) ON DELETE SET NULL,
  assigned_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  item_type TEXT NOT NULL CHECK (item_type IN (
    'planned_visit', 'meeting', 'phone_call', 'whatsapp', 'commercial_return'
  )),
  title TEXT NOT NULL,
  notes TEXT,
  scheduled_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'completed', 'cancelled')),
  cancel_reason TEXT,
  completed_activity_id UUID REFERENCES public.commercial_lead_activities(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_commercial_agenda_lead
    FOREIGN KEY (tenant_id, lead_id)
    REFERENCES public.commercial_leads (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_commercial_agenda_tenant_scheduled
  ON public.commercial_agenda_items (tenant_id, assigned_user_id, status, scheduled_at);

-- 3. Alertas comerciais idempotentes e segmentados por usuário/território
CREATE TABLE IF NOT EXISTS public.commercial_alert_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  recipient_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  territory_id UUID REFERENCES public.commercial_territories(id) ON DELETE SET NULL,
  lead_id UUID,
  alert_type TEXT NOT NULL CHECK (alert_type IN (
    'new_assignment',
    'visit_scheduled',
    'visit_upcoming',
    'return_pending',
    'return_overdue',
    'reservation_expiring',
    'protection_expiring_5d',
    'protection_expiring_1d',
    'protection_expired',
    'opportunity_released',
    'extension_requested',
    'extension_decided'
  )),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_commercial_alert_events_idempotency
  ON public.commercial_alert_events (tenant_id, recipient_user_id, idempotency_key);

CREATE INDEX IF NOT EXISTS idx_commercial_alert_events_recipient
  ON public.commercial_alert_events (tenant_id, recipient_user_id, read_at, created_at DESC);

-- 4. Registro de execuções de rotinas automáticas (jobs de expiração)
CREATE TABLE IF NOT EXISTS public.commercial_job_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  job_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
  processed_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_commercial_job_runs_latest
  ON public.commercial_job_runs (tenant_id, job_name, started_at DESC);

COMMIT;

