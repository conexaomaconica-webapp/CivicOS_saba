-- ============================================================================
-- Migration 284: COM-2C — Atribuições, Distribuição e Transferências Comerciais
-- ============================================================================
-- 100% aditiva e retrocompatível com COM-1 (282), COM-2A (283) e Gates 1A–1E.
-- NÃO inicia reserva 7d, proteção 30d ou comissão automática (exclusivo COM-2E).
-- ============================================================================

-- 1. Colunas aditivas de controle de versão e atribuição em commercial_leads
ALTER TABLE public.commercial_leads
  ADD COLUMN IF NOT EXISTS assignment_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS previous_representative_id UUID REFERENCES public.commercial_representatives(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS closing_representative_id UUID REFERENCES public.commercial_representatives(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS collaborator_user_ids UUID[] NOT NULL DEFAULT '{}';

-- 2. Trilha append-only de auditoria das atribuições e transferências
CREATE TABLE IF NOT EXISTS public.commercial_lead_assignment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.commercial_leads(id) ON DELETE CASCADE,
  territory_id UUID REFERENCES public.commercial_territories(id) ON DELETE SET NULL,
  actor_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  previous_representative_id UUID REFERENCES public.commercial_representatives(id) ON DELETE SET NULL,
  new_representative_id UUID REFERENCES public.commercial_representatives(id) ON DELETE SET NULL,
  participants UUID[] NOT NULL DEFAULT '{}',
  operation_type TEXT NOT NULL CHECK (
    operation_type IN ('assign', 'claim', 'transfer', 'return_to_pool', 'share_collaboration')
  ),
  reason TEXT,
  batch_correlation_id UUID,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commercial_lead_assignment_events_lead
  ON public.commercial_lead_assignment_events (tenant_id, lead_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_commercial_lead_assignment_events_idem
  ON public.commercial_lead_assignment_events (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND btrim(idempotency_key) <> '';

-- 3. Função transacional atômica com FOR UPDATE + optimistic lock (assignment_version) + idempotência
CREATE OR REPLACE FUNCTION public.execute_commercial_lead_assignment(
  p_tenant_id UUID,
  p_lead_id UUID,
  p_actor_user_id UUID,
  p_operation_type TEXT,
  p_target_representative_id UUID DEFAULT NULL,
  p_collaborator_user_ids UUID[] DEFAULT NULL,
  p_expected_version INTEGER DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_batch_correlation_id UUID DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS TABLE (
  event_id UUID,
  new_version INTEGER,
  applied BOOLEAN,
  idempotent_replay BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing_event UUID;
  v_lead RECORD;
  v_next_rep UUID;
  v_next_collab UUID[];
  v_new_ver INTEGER;
  v_event_id UUID;
BEGIN
  IF p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) <> '' THEN
    SELECT e.id INTO v_existing_event
    FROM public.commercial_lead_assignment_events e
    WHERE e.tenant_id = p_tenant_id AND e.idempotency_key = p_idempotency_key;

    IF v_existing_event IS NOT NULL THEN
      SELECT l.assignment_version INTO v_new_ver
      FROM public.commercial_leads l
      WHERE l.id = p_lead_id AND l.tenant_id = p_tenant_id;
      RETURN QUERY SELECT v_existing_event, COALESCE(v_new_ver, 1), true, true;
      RETURN;
    END IF;
  END IF;

  SELECT l.id, l.tenant_id, l.territory_id, l.representative_id, l.status, l.assignment_version, l.collaborator_user_ids
  INTO v_lead
  FROM public.commercial_leads l
  WHERE l.id = p_lead_id AND l.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'LEAD_NOT_FOUND: Oportunidade não localizada neste tenant.';
  END IF;

  IF p_expected_version IS NOT NULL AND v_lead.assignment_version <> p_expected_version THEN
    RAISE EXCEPTION 'ASSIGNMENT_VERSION_CONFLICT: Oportunidade foi alterada concorrentemente por outro usuário.';
  END IF;

  IF v_lead.status IN ('contract_sent', 'awaiting_payment', 'won') THEN
    RAISE EXCEPTION 'LEAD_CONTRACT_LOCKED: Oportunidade em contratação ou concluída não pode ser reatribuída.';
  END IF;

  IF p_operation_type = 'claim' THEN
    IF v_lead.representative_id IS NOT NULL THEN
      RAISE EXCEPTION 'LEAD_ALREADY_ASSIGNED: Oportunidade já foi assumida por outro responsável.';
    END IF;
    IF p_target_representative_id IS NULL THEN
      RAISE EXCEPTION 'TARGET_REP_REQUIRED: Responsável obrigatório para assumir oportunidade.';
    END IF;
    v_next_rep := p_target_representative_id;
    v_next_collab := v_lead.collaborator_user_ids;
  ELSIF p_operation_type IN ('assign', 'transfer') THEN
    IF p_target_representative_id IS NULL THEN
      RAISE EXCEPTION 'TARGET_REP_REQUIRED: Novo responsável obrigatório.';
    END IF;
    v_next_rep := p_target_representative_id;
    v_next_collab := v_lead.collaborator_user_ids;
  ELSIF p_operation_type = 'return_to_pool' THEN
    v_next_rep := NULL;
    v_next_collab := '{}';
  ELSIF p_operation_type = 'share_collaboration' THEN
    v_next_rep := v_lead.representative_id;
    v_next_collab := COALESCE(p_collaborator_user_ids, v_lead.collaborator_user_ids);
  ELSE
    RAISE EXCEPTION 'INVALID_OPERATION: Operação de atribuição inválida.';
  END IF;

  v_new_ver := v_lead.assignment_version + 1;

  UPDATE public.commercial_leads
  SET
    previous_representative_id = CASE
      WHEN v_next_rep IS DISTINCT FROM v_lead.representative_id THEN v_lead.representative_id
      ELSE previous_representative_id
    END,
    representative_id = v_next_rep,
    collaborator_user_ids = v_next_collab,
    assignment_version = v_new_ver
  WHERE id = v_lead.id;

  INSERT INTO public.commercial_lead_assignment_events (
    tenant_id,
    lead_id,
    territory_id,
    actor_user_id,
    previous_representative_id,
    new_representative_id,
    participants,
    operation_type,
    reason,
    batch_correlation_id,
    idempotency_key
  )
  VALUES (
    p_tenant_id,
    v_lead.id,
    v_lead.territory_id,
    p_actor_user_id,
    v_lead.representative_id,
    v_next_rep,
    v_next_collab,
    p_operation_type,
    NULLIF(btrim(COALESCE(p_reason, '')), ''),
    p_batch_correlation_id,
    NULLIF(btrim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING id INTO v_event_id;

  RETURN QUERY SELECT v_event_id, v_new_ver, true, false;
END;
$$;

REVOKE ALL ON FUNCTION public.execute_commercial_lead_assignment(UUID, UUID, UUID, TEXT, UUID, UUID[], INTEGER, TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.execute_commercial_lead_assignment(UUID, UUID, UUID, TEXT, UUID, UUID[], INTEGER, TEXT, UUID, TEXT) TO authenticated, service_role;

-- 4. RLS estrito na tabela de eventos de atribuição
ALTER TABLE public.commercial_lead_assignment_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Assignment events readable by authorized actor" ON public.commercial_lead_assignment_events;
CREATE POLICY "Assignment events readable by authorized actor"
  ON public.commercial_lead_assignment_events FOR SELECT
  USING (
    public.is_commercial_territory_central_admin(tenant_id, auth.uid())
    OR actor_user_id = auth.uid()
    OR (territory_id IS NOT NULL AND public.is_active_commercial_territory_member(tenant_id, territory_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Assignment events insertable by central admin" ON public.commercial_lead_assignment_events;
CREATE POLICY "Assignment events insertable by central admin"
  ON public.commercial_lead_assignment_events FOR INSERT
  WITH CHECK (public.is_commercial_territory_central_admin(tenant_id, auth.uid()));

