-- ============================================================================
-- Migration 286: COM-2E — Reserva, Proteção e Liberação Automática
-- Base: 229, 282, 283, 284, 285
-- Estratégia: 100% aditiva, versionada, atômica (FOR UPDATE) e retrocompatível
-- ============================================================================

BEGIN;

-- 1. Parâmetros administrativos versionados e auditáveis (sem hardcode no código)
CREATE TABLE IF NOT EXISTS public.commercial_protection_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  territory_id UUID REFERENCES public.commercial_territories(id) ON DELETE SET NULL,
  version INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT true,
  reservation_days INTEGER NOT NULL DEFAULT 7 CHECK (reservation_days > 0 AND reservation_days <= 60),
  protection_days INTEGER NOT NULL DEFAULT 30 CHECK (protection_days > 0 AND protection_days <= 180),
  renewal_days INTEGER NOT NULL DEFAULT 30 CHECK (renewal_days > 0 AND renewal_days <= 180),
  historical_window_days INTEGER NOT NULL DEFAULT 30 CHECK (historical_window_days > 0 AND historical_window_days <= 180),
  alert_before_days INTEGER[] NOT NULL DEFAULT ARRAY[5, 1],
  timezone TEXT NOT NULL DEFAULT 'America/Bahia',
  -- D06: Data formal de aprovação da política comercial (NULL por padrão; NUNCA presumida)
  policy_approved_at TIMESTAMPTZ,
  policy_approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commercial_protection_policies_active
  ON public.commercial_protection_policies (tenant_id, territory_id, is_active, version DESC);

-- 2. Colunas de máquina de disponibilidade em commercial_leads
ALTER TABLE public.commercial_leads
  ADD COLUMN IF NOT EXISTS protection_state TEXT NOT NULL DEFAULT 'available'
    CHECK (protection_state IN (
      'available',
      'assigned_unprotected',
      'reserved_visit',
      'protected_qualified',
      'extension_pending',
      'expired',
      'released',
      'blocked_contract_in_progress',
      'unavailable_active_contract',
      'blocked_under_review'
    )),
  ADD COLUMN IF NOT EXISTS protection_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS protection_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS protection_policy_id UUID REFERENCES public.commercial_protection_policies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS protection_source_activity_id UUID REFERENCES public.commercial_lead_activities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS protection_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS protection_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_commercial_leads_protection_expires
  ON public.commercial_leads (tenant_id, protection_state, protection_expires_at)
  WHERE protection_expires_at IS NOT NULL;

-- 3. Trilha auditável de eventos de reserva, proteção, renovação e liberação
CREATE TABLE IF NOT EXISTS public.commercial_protection_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  lead_id UUID NOT NULL,
  territory_id UUID REFERENCES public.commercial_territories(id) ON DELETE SET NULL,
  policy_id UUID REFERENCES public.commercial_protection_policies(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'reserve_visit',
    'protect_qualified',
    'renew_evolution',
    'expire_auto',
    'release_manual',
    'historical_transition',
    'extension_approved',
    'impediment_set',
    'impediment_cleared'
  )),
  previous_state TEXT,
  new_state TEXT NOT NULL,
  responsible_representative_id UUID REFERENCES public.commercial_representatives(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  source_activity_id UUID REFERENCES public.commercial_lead_activities(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  reason TEXT,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_protection_events_lead
    FOREIGN KEY (tenant_id, lead_id)
    REFERENCES public.commercial_leads (tenant_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_commercial_protection_events_idempotency
  ON public.commercial_protection_events (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Uma atividade válida gera no máximo 1 proteção/renovação
CREATE UNIQUE INDEX IF NOT EXISTS uq_commercial_protection_events_source_activity
  ON public.commercial_protection_events (tenant_id, source_activity_id)
  WHERE source_activity_id IS NOT NULL
    AND event_type IN ('protect_qualified', 'renew_evolution');

-- 4. Solicitações de prorrogação excepcional (sem autoaprovação)
CREATE TABLE IF NOT EXISTS public.commercial_protection_extensions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  lead_id UUID NOT NULL,
  requested_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  requested_days INTEGER NOT NULL CHECK (requested_days > 0 AND requested_days <= 60),
  justification TEXT NOT NULL,
  evidence_note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  decision_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_extension_no_self_approval
    CHECK (reviewed_by IS NULL OR reviewed_by IS DISTINCT FROM requested_by),
  CONSTRAINT fk_protection_extensions_lead
    FOREIGN KEY (tenant_id, lead_id)
    REFERENCES public.commercial_leads (tenant_id, id) ON DELETE CASCADE
);

-- 5. RPC Atômica de Transição de Reserva / Proteção / Renovação / Liberação
CREATE OR REPLACE FUNCTION public.execute_commercial_lead_protection(
  p_tenant_id UUID,
  p_lead_id UUID,
  p_actor_user_id UUID,
  p_event_type TEXT,
  p_responsible_representative_id UUID DEFAULT NULL,
  p_policy_id UUID DEFAULT NULL,
  p_source_activity_id UUID DEFAULT NULL,
  p_duration_days INTEGER DEFAULT NULL,
  p_expected_version INTEGER DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_now TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (
  new_state TEXT,
  new_version INTEGER,
  expires_at TIMESTAMPTZ,
  idempotent_replay BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_lead RECORD;
  v_existing RECORD;
  v_next_state TEXT;
  v_next_expires TIMESTAMPTZ;
  v_next_version INTEGER;
  v_days INTEGER;
BEGIN
  -- 1. Idempotência por chave
  IF p_idempotency_key IS NOT NULL THEN
    SELECT e.new_state, l.protection_version, e.expires_at
      INTO v_existing
      FROM public.commercial_protection_events e
      JOIN public.commercial_leads l ON l.id = e.lead_id AND l.tenant_id = e.tenant_id
     WHERE e.tenant_id = p_tenant_id AND e.idempotency_key = p_idempotency_key
     LIMIT 1;
    IF FOUND THEN
      RETURN QUERY SELECT v_existing.new_state, v_existing.protection_version, v_existing.expires_at, true;
      RETURN;
    END IF;
  END IF;

  -- 2. Lock transacional exclusivo no lead
  SELECT * INTO v_lead
    FROM public.commercial_leads
   WHERE tenant_id = p_tenant_id AND id = p_lead_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'LEAD_NOT_FOUND: Oportunidade não encontrada neste tenant.'
      USING ERRCODE = 'no_data_found';
  END IF;

  -- 3. Controle otimista de versão
  IF p_expected_version IS NOT NULL AND v_lead.protection_version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'CONFLICT_PROTECTION_VERSION: Estado de proteção alterado concorrentemente.'
      USING ERRCODE = 'serialization_failure';
  END IF;

  -- 4. Impedimentos contratuais canônicos (nunca sobrescrever contratação ativa)
  IF v_lead.protection_state IN ('blocked_contract_in_progress', 'unavailable_active_contract')
     AND p_event_type NOT IN ('impediment_cleared') THEN
    RAISE EXCEPTION 'LEAD_CONTRACT_PROTECTED: Oportunidade possui impedimento contratual ativo.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 5. Expiração lazy em tempo real antes de avaliar disponibilidade
  IF v_lead.protection_state IN ('reserved_visit', 'protected_qualified')
     AND v_lead.protection_expires_at IS NOT NULL
     AND v_lead.protection_expires_at <= p_now THEN
    v_lead.protection_state := 'expired';
  END IF;

  -- 6. Regras de transição por tipo de evento
  IF p_event_type = 'reserve_visit' THEN
    IF v_lead.protection_state NOT IN ('available', 'assigned_unprotected', 'expired', 'released') THEN
      RAISE EXCEPTION 'LEAD_NOT_AVAILABLE_FOR_RESERVATION: Oportunidade não está disponível para reserva (estado: %).', v_lead.protection_state
        USING ERRCODE = 'check_violation';
    END IF;
    v_days := COALESCE(p_duration_days, 7);
    v_next_state := 'reserved_visit';
    v_next_expires := p_now + make_interval(days => v_days);

  ELSIF p_event_type = 'protect_qualified' THEN
    IF p_source_activity_id IS NULL THEN
      RAISE EXCEPTION 'SOURCE_ACTIVITY_REQUIRED: Proteção de 30 dias exige atividade qualificada do COM-2D.'
        USING ERRCODE = 'check_violation';
    END IF;
    v_days := COALESCE(p_duration_days, 30);
    v_next_state := 'protected_qualified';
    v_next_expires := p_now + make_interval(days => v_days);

  ELSIF p_event_type = 'renew_evolution' THEN
    IF p_source_activity_id IS NULL THEN
      RAISE EXCEPTION 'SOURCE_ACTIVITY_REQUIRED: Renovação exige atividade de evolução válida.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_lead.protection_state NOT IN ('protected_qualified', 'reserved_visit') THEN
      RAISE EXCEPTION 'INVALID_RENEWAL_STATE: Renovação só é permitida sobre reserva/proteção vigente.'
        USING ERRCODE = 'check_violation';
    END IF;
    v_days := COALESCE(p_duration_days, 30);
    v_next_state := 'protected_qualified';
    v_next_expires := p_now + make_interval(days => v_days);

  ELSIF p_event_type = 'historical_transition' THEN
    v_days := COALESCE(p_duration_days, 30);
    v_next_state := 'protected_qualified';
    v_next_expires := p_now + make_interval(days => v_days);

  ELSIF p_event_type = 'extension_approved' THEN
    v_days := COALESCE(p_duration_days, 15);
    v_next_state := 'protected_qualified';
    v_next_expires := GREATEST(COALESCE(v_lead.protection_expires_at, p_now), p_now) + make_interval(days => v_days);

  ELSIF p_event_type = 'release_manual' THEN
    v_next_state := 'released';
    v_next_expires := NULL;

  ELSE
    RAISE EXCEPTION 'INVALID_PROTECTION_EVENT: Evento não suportado (%).', p_event_type
      USING ERRCODE = 'check_violation';
  END IF;

  v_next_version := v_lead.protection_version + 1;

  UPDATE public.commercial_leads
     SET protection_state = v_next_state,
         protection_started_at = CASE WHEN v_next_expires IS NOT NULL THEN p_now ELSE NULL END,
         protection_expires_at = v_next_expires,
         protection_policy_id = COALESCE(p_policy_id, protection_policy_id),
         protection_source_activity_id = COALESCE(p_source_activity_id, protection_source_activity_id),
         protection_version = v_next_version,
         protection_reason = p_reason,
         representative_id = COALESCE(p_responsible_representative_id, representative_id)
   WHERE tenant_id = p_tenant_id AND id = p_lead_id;

  INSERT INTO public.commercial_protection_events (
    tenant_id, lead_id, policy_id, event_type,
    previous_state, new_state, responsible_representative_id,
    actor_user_id, source_activity_id, started_at, expires_at,
    reason, idempotency_key
  ) VALUES (
    p_tenant_id, p_lead_id, p_policy_id, p_event_type,
    v_lead.protection_state, v_next_state, COALESCE(p_responsible_representative_id, v_lead.representative_id),
    p_actor_user_id, p_source_activity_id,
    CASE WHEN v_next_expires IS NOT NULL THEN p_now ELSE NULL END,
    v_next_expires, p_reason, p_idempotency_key
  );

  RETURN QUERY SELECT v_next_state, v_next_version, v_next_expires, false;
END;
$$;

-- 6. Processamento idempotente de expirações (com FOR UPDATE SKIP LOCKED)
CREATE OR REPLACE FUNCTION public.expire_commercial_lead_protections(
  p_tenant_id UUID,
  p_now TIMESTAMPTZ DEFAULT now()
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row RECORD;
  v_count INTEGER := 0;
BEGIN
  FOR v_row IN
    SELECT id, protection_state, representative_id, protection_policy_id, protection_expires_at
      FROM public.commercial_leads
     WHERE tenant_id = p_tenant_id
       AND protection_state IN ('reserved_visit', 'protected_qualified')
       AND protection_expires_at IS NOT NULL
       AND protection_expires_at <= p_now
     FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.commercial_leads
       SET protection_state = 'released',
           protection_expires_at = NULL,
           protection_version = protection_version + 1,
           protection_reason = 'Expiração automática após vencimento sem evolução válida'
     WHERE tenant_id = p_tenant_id AND id = v_row.id;

    INSERT INTO public.commercial_protection_events (
      tenant_id, lead_id, policy_id, event_type,
      previous_state, new_state, responsible_representative_id,
      expires_at, reason
    ) VALUES (
      p_tenant_id, v_row.id, v_row.protection_policy_id, 'expire_auto',
      v_row.protection_state, 'released', v_row.representative_id,
      v_row.protection_expires_at, 'Liberação automática por vencimento de prazo'
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

COMMIT;

