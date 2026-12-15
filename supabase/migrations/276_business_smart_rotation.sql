-- ============================================================================
-- Migration 276: IMPULSO-1 & IMPULSO-2 — Rotatividade Inteligente e
--                Impulsionamento Automático de Empresas
-- ============================================================================
-- AVISO OBRIGATÓRIO:
-- Homologação local. NÃO aplicar em banco remoto sem aprovação expressa.
-- Reversão: supabase/rollbacks/impulso/276_business_smart_rotation_rollback.sql
--
-- Princípios:
--   1. Todas as funcionalidades novas iniciam DESLIGADAS por padrão.
--   2. Isolamento estrito por tenant_id e contexto territorial (state/city).
--   3. Preservação integral de analytics_events, Migration 258 (views_count)
--      e da busca inteligente por relevância (Migration 259).
--   4. Geração determinística sob demanda com pg_advisory_xact_lock (idempotente).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Configurações Administrativas por Tenant
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_rotation_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  rotation_enabled BOOLEAN NOT NULL DEFAULT false,
  smart_boost_enabled BOOLEAN NOT NULL DEFAULT false,
  renewal_interval_hours INTEGER NOT NULL DEFAULT 3
    CHECK (renewal_interval_hours IN (1, 2, 3, 4, 6, 12, 24)),
  impressions_window_days INTEGER NOT NULL DEFAULT 7
    CHECK (impressions_window_days IN (1, 3, 7, 15, 30)),
  prioritize_new_businesses BOOLEAN NOT NULL DEFAULT true,
  new_business_priority_days INTEGER NOT NULL DEFAULT 15
    CHECK (new_business_priority_days BETWEEN 1 AND 90),
  prioritize_low_exposure BOOLEAN NOT NULL DEFAULT true,
  consider_plan_priority BOOLEAN NOT NULL DEFAULT false,
  diversify_segments BOOLEAN NOT NULL DEFAULT true,
  avoid_consecutive_first_page BOOLEAN NOT NULL DEFAULT true,
  apply_on_home BOOLEAN NOT NULL DEFAULT true,
  apply_on_directory_without_search BOOLEAN NOT NULL DEFAULT false,
  apply_on_web BOOLEAN NOT NULL DEFAULT true,
  apply_on_android BOOLEAN NOT NULL DEFAULT true,
  apply_on_ios BOOLEAN NOT NULL DEFAULT true,
  weight_impressions_deficit NUMERIC(5,2) NOT NULL DEFAULT 40.00
    CHECK (weight_impressions_deficit >= 0 AND weight_impressions_deficit <= 100),
  weight_time_without_exposure NUMERIC(5,2) NOT NULL DEFAULT 35.00
    CHECK (weight_time_without_exposure >= 0 AND weight_time_without_exposure <= 100),
  weight_plan_priority NUMERIC(5,2) NOT NULL DEFAULT 0.00
    CHECK (weight_plan_priority >= 0 AND weight_plan_priority <= 100),
  weight_new_business NUMERIC(5,2) NOT NULL DEFAULT 15.00
    CHECK (weight_new_business >= 0 AND weight_new_business <= 100),
  weight_controlled_random NUMERIC(5,2) NOT NULL DEFAULT 10.00
    CHECK (weight_controlled_random >= 0 AND weight_controlled_random <= 100),
  plan_multipliers JSONB NOT NULL DEFAULT '{"esquadro": 1.0, "compasso": 1.5, "acacia": 2.0}'::jsonb,
  first_page_size INTEGER NOT NULL DEFAULT 12
    CHECK (first_page_size BETWEEN 1 AND 100),
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  updated_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_rotation_smart_boost_dependency
    CHECK (NOT (rotation_enabled = false AND smart_boost_enabled = true)),
  CONSTRAINT chk_rotation_weights_sum_100
    CHECK (
      ROUND(
        weight_impressions_deficit
        + weight_time_without_exposure
        + weight_plan_priority
        + weight_new_business
        + weight_controlled_random,
        2
      ) = 100.00
    )
);

-- ----------------------------------------------------------------------------
-- 2. Ciclos de Distribuição e Posições Calculadas
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_rotation_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  context_key TEXT NOT NULL,
  state TEXT,
  city TEXT,
  cycle_number BIGINT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('balanced', 'smart_boost')),
  seed TEXT NOT NULL,
  eligible_count INTEGER NOT NULL DEFAULT 0,
  first_page_size INTEGER NOT NULL DEFAULT 12,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'superseded', 'expired', 'invalidated')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  generated_by TEXT NOT NULL DEFAULT 'auto'
    CHECK (generated_by IN ('auto', 'manual', 'cron')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rotation_cycles_lookup
  ON public.business_rotation_cycles (tenant_id, context_key, status, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_rotation_cycles_number
  ON public.business_rotation_cycles (tenant_id, context_key, cycle_number DESC);

CREATE TABLE IF NOT EXISTS public.business_rotation_items (
  cycle_id UUID NOT NULL REFERENCES public.business_rotation_cycles(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 1),
  category_slug TEXT,
  plan_code TEXT,
  is_first_page BOOLEAN NOT NULL DEFAULT false,
  internal_score NUMERIC(10,6) NOT NULL DEFAULT 0,
  score_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (cycle_id, business_id)
);

CREATE INDEX IF NOT EXISTS idx_rotation_items_order
  ON public.business_rotation_items (cycle_id, position ASC);

CREATE TABLE IF NOT EXISTS public.business_rotation_history (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  context_key TEXT NOT NULL,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  total_cycles_participated INTEGER NOT NULL DEFAULT 0,
  first_page_appearances INTEGER NOT NULL DEFAULT 0,
  consecutive_first_page_count INTEGER NOT NULL DEFAULT 0,
  last_cycle_number BIGINT,
  last_position INTEGER,
  last_first_page_at TIMESTAMPTZ,
  last_first_page_cycle_number BIGINT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, context_key, business_id)
);

CREATE INDEX IF NOT EXISTS idx_rotation_history_fairness
  ON public.business_rotation_history (tenant_id, context_key, first_page_appearances ASC, last_first_page_at ASC NULLS FIRST);

-- ----------------------------------------------------------------------------
-- 3. Segurança & RLS (Zero exposição pública de scores ou settings)
-- ----------------------------------------------------------------------------
ALTER TABLE public.business_rotation_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_rotation_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_rotation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_rotation_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON
  public.business_rotation_settings,
  public.business_rotation_cycles,
  public.business_rotation_items,
  public.business_rotation_history
FROM anon;

DROP POLICY IF EXISTS rotation_settings_tenant_admin_all ON public.business_rotation_settings;
CREATE POLICY rotation_settings_tenant_admin_all
  ON public.business_rotation_settings
  FOR ALL TO authenticated
  USING (public.has_tenant_admin_access(tenant_id))
  WITH CHECK (public.has_tenant_admin_access(tenant_id));

DROP POLICY IF EXISTS rotation_cycles_tenant_admin_all ON public.business_rotation_cycles;
CREATE POLICY rotation_cycles_tenant_admin_all
  ON public.business_rotation_cycles
  FOR ALL TO authenticated
  USING (public.has_tenant_admin_access(tenant_id))
  WITH CHECK (public.has_tenant_admin_access(tenant_id));

DROP POLICY IF EXISTS rotation_items_tenant_admin_all ON public.business_rotation_items;
CREATE POLICY rotation_items_tenant_admin_all
  ON public.business_rotation_items
  FOR ALL TO authenticated
  USING (public.has_tenant_admin_access(tenant_id))
  WITH CHECK (public.has_tenant_admin_access(tenant_id));

DROP POLICY IF EXISTS rotation_history_tenant_admin_all ON public.business_rotation_history;
CREATE POLICY rotation_history_tenant_admin_all
  ON public.business_rotation_history
  FOR ALL TO authenticated
  USING (public.has_tenant_admin_access(tenant_id))
  WITH CHECK (public.has_tenant_admin_access(tenant_id));

-- ----------------------------------------------------------------------------
-- 4. Helpers de Contexto Territorial, Plano e Semente Determinística
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._rotation_context_key(p_state TEXT, p_city TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN NULLIF(btrim(p_state), '') IS NULL AND NULLIF(btrim(p_city), '') IS NULL THEN 'all'
    WHEN NULLIF(btrim(p_state), '') IS NOT NULL AND NULLIF(btrim(p_city), '') IS NULL
      THEN 'state=' || lower(btrim(p_state))
    WHEN NULLIF(btrim(p_state), '') IS NULL AND NULLIF(btrim(p_city), '') IS NOT NULL
      THEN 'city=' || lower(btrim(p_city))
    ELSE 'state=' || lower(btrim(p_state)) || '|city=' || lower(btrim(p_city))
  END;
$$;

CREATE OR REPLACE FUNCTION public._rotation_hash_unit(p_seed TEXT, p_business_id UUID)
RETURNS NUMERIC
LANGUAGE sql
IMMUTABLE
AS $$
  -- Retorna valor determinístico no intervalo [0, 1) a partir de md5(seed:business_id)
  SELECT (('x' || substr(md5(COALESCE(p_seed, '') || ':' || p_business_id::text), 1, 8))::bit(32)::bigint & 2147483647)::numeric / 2147483648.0;
$$;

-- ----------------------------------------------------------------------------
-- 5. Motor de Geração de Ciclo Determinístico (Idempotente + Advisory Lock)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ensure_business_rotation_cycle(
  p_tenant_id UUID,
  p_state TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_force BOOLEAN DEFAULT false,
  p_generated_by TEXT DEFAULT 'auto'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_settings public.business_rotation_settings%ROWTYPE;
  v_context_key TEXT;
  v_state TEXT := NULLIF(btrim(p_state), '');
  v_city TEXT := NULLIF(btrim(p_city), '');
  v_existing_cycle_id UUID;
  v_prev_cycle_number BIGINT := 0;
  v_new_cycle_number BIGINT;
  v_new_cycle_id UUID;
  v_mode TEXT;
  v_seed TEXT;
  v_now TIMESTAMPTZ := now();
  v_expires_at TIMESTAMPTZ;
  v_eligible_count INTEGER := 0;
  v_first_page_size INTEGER := 12;
  v_w_imp NUMERIC := 0;
  v_w_time NUMERIC := 0;
  v_w_plan NUMERIC := 0;
  v_w_new NUMERIC := 0;
  v_w_rand NUMERIC := 0;
  v_w_sum NUMERIC := 0;
  v_has_impressions BOOLEAN := false;
BEGIN
  IF p_tenant_id IS NULL THEN
    RETURN NULL;
  END IF;

  v_context_key := public._rotation_context_key(v_state, v_city);

  -- Garante execução única concorrente por tenant + contexto territorial
  PERFORM pg_advisory_xact_lock(hashtext('business_rotation:' || p_tenant_id::text || ':' || v_context_key));

  SELECT * INTO v_settings
  FROM public.business_rotation_settings s
  WHERE s.tenant_id = p_tenant_id
  LIMIT 1;

  IF NOT FOUND OR (v_settings.rotation_enabled = false AND p_force = false) THEN
    RETURN NULL;
  END IF;

  v_first_page_size := LEAST(GREATEST(COALESCE(v_settings.first_page_size, 12), 1), 100);

  -- Fast path: ciclo ativo ainda dentro do prazo
  IF p_force = false THEN
    SELECT c.id INTO v_existing_cycle_id
    FROM public.business_rotation_cycles c
    WHERE c.tenant_id = p_tenant_id
      AND c.context_key = v_context_key
      AND c.status = 'active'
      AND c.expires_at > v_now
    ORDER BY c.cycle_number DESC
    LIMIT 1;

    IF v_existing_cycle_id IS NOT NULL THEN
      RETURN v_existing_cycle_id;
    END IF;
  END IF;

  SELECT COALESCE(MAX(c.cycle_number), 0) INTO v_prev_cycle_number
  FROM public.business_rotation_cycles c
  WHERE c.tenant_id = p_tenant_id
    AND c.context_key = v_context_key;

  v_new_cycle_number := v_prev_cycle_number + 1;
  v_mode := CASE WHEN v_settings.smart_boost_enabled THEN 'smart_boost' ELSE 'balanced' END;
  v_expires_at := v_now + make_interval(hours => COALESCE(v_settings.renewal_interval_hours, 3));
  v_seed := p_tenant_id::text || ':' || v_context_key || ':' || v_new_cycle_number::text || ':' || to_char(v_now AT TIME ZONE 'UTC', 'YYYYMMDDHH24');

  -- Verifica se há impressões reais na janela configurada
  IF v_mode = 'smart_boost' AND v_settings.prioritize_low_exposure THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.analytics_events ae
      WHERE ae.tenant_id = p_tenant_id
        AND ae.event_name = 'search_impression'
        AND ae.created_at >= v_now - make_interval(days => COALESCE(v_settings.impressions_window_days, 7))
      LIMIT 1
    ) INTO v_has_impressions;
  END IF;

  -- Redistribuição proporcional de pesos ativos (nunca divisão por zero)
  IF v_mode = 'smart_boost' THEN
    v_w_imp := CASE WHEN v_settings.prioritize_low_exposure AND v_has_impressions THEN COALESCE(v_settings.weight_impressions_deficit, 40) ELSE 0 END;
    v_w_time := CASE WHEN v_settings.prioritize_low_exposure THEN COALESCE(v_settings.weight_time_without_exposure, 35) ELSE 0 END;
    v_w_plan := CASE WHEN v_settings.consider_plan_priority THEN COALESCE(v_settings.weight_plan_priority, 0) ELSE 0 END;
    v_w_new := CASE WHEN v_settings.prioritize_new_businesses THEN COALESCE(v_settings.weight_new_business, 15) ELSE 0 END;
    v_w_rand := COALESCE(v_settings.weight_controlled_random, 10);
    v_w_sum := v_w_imp + v_w_time + v_w_plan + v_w_new + v_w_rand;

    IF v_w_sum <= 0 THEN
      v_w_time := 90;
      v_w_rand := 10;
      v_w_sum := 100;
    END IF;
  END IF;

  -- Cria registro do novo ciclo
  INSERT INTO public.business_rotation_cycles (
    tenant_id, context_key, state, city, cycle_number, mode, seed,
    eligible_count, first_page_size, status, starts_at, expires_at, generated_by
  )
  VALUES (
    p_tenant_id, v_context_key, v_state, v_city, v_new_cycle_number, v_mode, v_seed,
    0, v_first_page_size, 'active', v_now, v_expires_at,
    CASE WHEN p_generated_by IN ('auto', 'manual', 'cron') THEN p_generated_by ELSE 'auto' END
  )
  RETURNING id INTO v_new_cycle_id;

  -- Marca ciclos ativos anteriores como superseded (preservando para paginação estável)
  UPDATE public.business_rotation_cycles
  SET status = 'superseded'
  WHERE tenant_id = p_tenant_id
    AND context_key = v_context_key
    AND status = 'active'
    AND id <> v_new_cycle_id;

  -- Calcula ordenação elegível e grava items do ciclo
  WITH eligible AS (
    SELECT DISTINCT ON (b.id)
      b.id AS business_id,
      COALESCE(b.published_at, b.created_at) AS effective_published_at,
      c.slug AS category_slug,
      lower(COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro')) AS plan_code,
      COALESCE(h.first_page_appearances, 0) AS first_page_appearances,
      COALESCE(h.consecutive_first_page_count, 0) AS consecutive_first_page_count,
      h.last_first_page_cycle_number,
      h.last_first_page_at
    FROM public.businesses b
    LEFT JOIN LATERAL (
      SELECT bl0.state, bl0.city
      FROM public.business_locations bl0
      WHERE bl0.tenant_id = b.tenant_id AND bl0.business_id = b.id
      ORDER BY bl0.is_headquarters DESC, bl0.created_at ASC
      LIMIT 1
    ) bl ON true
    LEFT JOIN public.business_categories bc ON bc.tenant_id = b.tenant_id AND bc.business_id = b.id
    LEFT JOIN public.categories c ON c.id = bc.category_id AND c.is_active = true
    LEFT JOIN LATERAL (
      SELECT bp.code AS plan_code
      FROM public.subscriptions s
      JOIN public.plan_versions pv ON pv.id = s.plan_version_id
      JOIN public.plans bp ON bp.id = pv.plan_id
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id AND s.status IN ('active', 'trailing', 'trialing')
      ORDER BY s.created_at DESC
      LIMIT 1
    ) effective_plan ON true
    LEFT JOIN public.business_rotation_history h
      ON h.tenant_id = b.tenant_id
     AND h.context_key = v_context_key
     AND h.business_id = b.id
    WHERE b.tenant_id = p_tenant_id
      AND b.is_active = true
      AND b.publication_status = 'published'
      AND (v_state IS NULL OR lower(bl.state) = lower(v_state))
      AND (v_city IS NULL OR lower(bl.city) = lower(v_city))
    ORDER BY b.id, c.id
  ),
  impressions_agg AS (
    SELECT
      ae.business_id,
      SUM(CASE WHEN ae.metadata->>'origin' = 'home' THEN 1.5 ELSE 1.0 END)::numeric AS weighted_impressions
    FROM public.analytics_events ae
    WHERE v_mode = 'smart_boost'
      AND v_has_impressions
      AND ae.tenant_id = p_tenant_id
      AND ae.event_name = 'search_impression'
      AND ae.business_id IS NOT NULL
      AND ae.created_at >= v_now - make_interval(days => COALESCE(v_settings.impressions_window_days, 7))
    GROUP BY ae.business_id
  ),
  stats AS (
    SELECT
      COUNT(*)::integer AS total_cnt,
      COALESCE(MAX(e.first_page_appearances), 0) AS max_fp_app
    FROM eligible e
  ),
  raw_metrics AS (
    SELECT
      e.*,
      st.total_cnt,
      st.max_fp_app,
      COALESCE(ia.weighted_impressions, 0)::numeric
        / GREATEST(1.0, LEAST(COALESCE(v_settings.impressions_window_days, 7)::numeric, EXTRACT(EPOCH FROM (v_now - e.effective_published_at)) / 86400.0))
        AS daily_imp_rate,
      -- Tempo/ciclos sem aparecer na 1ª página
      CASE
        WHEN e.last_first_page_cycle_number IS NULL THEN (v_new_cycle_number + 10)::numeric
        ELSE GREATEST(0, v_new_cycle_number - e.last_first_page_cycle_number)::numeric
      END AS cycles_since_fp,
      -- Novo anunciante com decaimento linear em new_business_priority_days
      CASE
        WHEN v_settings.prioritize_new_businesses
         AND EXTRACT(EPOCH FROM (v_now - e.effective_published_at)) / 86400.0 <= COALESCE(v_settings.new_business_priority_days, 15)
        THEN GREATEST(0.0, 1.0 - (GREATEST(0.0, EXTRACT(EPOCH FROM (v_now - e.effective_published_at)) / 86400.0) / GREATEST(1, COALESCE(v_settings.new_business_priority_days, 15))::numeric))
        ELSE 0.0
      END AS new_biz_score,
      -- Multiplicador de plano normalizado
      CASE
        WHEN e.plan_code IN ('acacia', 'ouro') THEN COALESCE((v_settings.plan_multipliers->>'acacia')::numeric, 2.0)
        WHEN e.plan_code IN ('compasso', 'prata') THEN COALESCE((v_settings.plan_multipliers->>'compasso')::numeric, 1.5)
        ELSE COALESCE((v_settings.plan_multipliers->>'esquadro')::numeric, 1.0)
      END AS plan_mult,
      public._rotation_hash_unit(v_seed, e.business_id) AS rand_unit
    FROM eligible e
    CROSS JOIN stats st
    LEFT JOIN impressions_agg ia ON ia.business_id = e.business_id
  ),
  bounds AS (
    SELECT
      COALESCE(MAX(daily_imp_rate), 0) AS max_imp_rate,
      COALESCE(MAX(cycles_since_fp), 1) AS max_cycles_since_fp,
      COALESCE(MAX(plan_mult), 1) AS max_plan_mult,
      COALESCE(MIN(plan_mult), 1) AS min_plan_mult
    FROM raw_metrics
  ),
  scored AS (
    SELECT
      rm.*,
      CASE
        WHEN v_mode = 'balanced' THEN
          -- Fila equilibrada: menor quantidade de aparições na 1ª página + penalidade se apareceu no ciclo anterior
          (
            (1000.0 - LEAST(rm.first_page_appearances, 999)::numeric)
            - CASE
                WHEN v_settings.avoid_consecutive_first_page
                 AND rm.total_cnt > v_first_page_size
                 AND rm.last_first_page_cycle_number = v_prev_cycle_number
                THEN 500.0
                ELSE 0.0
              END
            + rm.rand_unit
          )
        ELSE
          (
            (
              (CASE WHEN b.max_imp_rate > 0 THEN 1.0 - (rm.daily_imp_rate / b.max_imp_rate) ELSE 1.0 END) * (v_w_imp / v_w_sum)
              + (rm.cycles_since_fp / GREATEST(b.max_cycles_since_fp, 1.0)) * (v_w_time / v_w_sum)
              + (CASE WHEN b.max_plan_mult > b.min_plan_mult THEN (rm.plan_mult - b.min_plan_mult) / (b.max_plan_mult - b.min_plan_mult) ELSE 0.0 END) * (v_w_plan / v_w_sum)
              + rm.new_biz_score * (v_w_new / v_w_sum)
              + rm.rand_unit * (v_w_rand / v_w_sum)
            )
            - CASE
                WHEN v_settings.avoid_consecutive_first_page
                 AND rm.total_cnt > v_first_page_size
                 AND rm.last_first_page_cycle_number = v_prev_cycle_number
                THEN 0.35
                ELSE 0.0
              END
          )
      END AS final_score
    FROM raw_metrics rm
    CROSS JOIN bounds b
  ),
  diversified AS (
    SELECT
      s.*,
      -- Penalidade suave intra-categoria apenas quando diversify_segments = true para espalhar categorias na 1ª página
      ROW_NUMBER() OVER (PARTITION BY COALESCE(s.category_slug, '__none__') ORDER BY s.final_score DESC, s.rand_unit DESC, s.business_id ASC) AS cat_rank
    FROM scored s
  ),
  ordered AS (
    SELECT
      d.*,
      ROW_NUMBER() OVER (
        ORDER BY
          CASE WHEN v_settings.diversify_segments THEN (d.cat_rank - 1) / 2 ELSE 0 END ASC,
          d.final_score DESC,
          d.rand_unit DESC,
          d.business_id ASC
      )::integer AS pos
    FROM diversified d
  )
  INSERT INTO public.business_rotation_items (
    cycle_id, business_id, tenant_id, position, category_slug, plan_code,
    is_first_page, internal_score, score_breakdown
  )
  SELECT
    v_new_cycle_id,
    o.business_id,
    p_tenant_id,
    o.pos,
    o.category_slug,
    o.plan_code,
    (o.pos <= v_first_page_size),
    ROUND(o.final_score::numeric, 6),
    jsonb_build_object(
      'mode', v_mode,
      'first_page_appearances', o.first_page_appearances,
      'cycles_since_fp', o.cycles_since_fp,
      'daily_imp_rate', ROUND(o.daily_imp_rate, 4),
      'new_biz_score', ROUND(o.new_biz_score, 4),
      'rand_unit', ROUND(o.rand_unit, 6)
    )
  FROM ordered o;

  GET DIAGNOSTICS v_eligible_count = ROW_COUNT;

  UPDATE public.business_rotation_cycles
  SET eligible_count = v_eligible_count
  WHERE id = v_new_cycle_id;

  -- Atualiza histórico agregado de oportunidades (separado de analytics_events)
  INSERT INTO public.business_rotation_history (
    tenant_id, context_key, business_id, total_cycles_participated,
    first_page_appearances, consecutive_first_page_count,
    last_cycle_number, last_position, last_first_page_at,
    last_first_page_cycle_number, updated_at
  )
  SELECT
    p_tenant_id,
    v_context_key,
    ri.business_id,
    1,
    CASE WHEN ri.is_first_page THEN 1 ELSE 0 END,
    CASE WHEN ri.is_first_page THEN 1 ELSE 0 END,
    v_new_cycle_number,
    ri.position,
    CASE WHEN ri.is_first_page THEN v_now ELSE NULL END,
    CASE WHEN ri.is_first_page THEN v_new_cycle_number ELSE NULL END,
    v_now
  FROM public.business_rotation_items ri
  WHERE ri.cycle_id = v_new_cycle_id
  ON CONFLICT (tenant_id, context_key, business_id) DO UPDATE SET
    total_cycles_participated = public.business_rotation_history.total_cycles_participated + 1,
    first_page_appearances = public.business_rotation_history.first_page_appearances + CASE WHEN EXCLUDED.first_page_appearances > 0 THEN 1 ELSE 0 END,
    consecutive_first_page_count = CASE
      WHEN EXCLUDED.first_page_appearances > 0 THEN public.business_rotation_history.consecutive_first_page_count + 1
      ELSE 0
    END,
    last_cycle_number = EXCLUDED.last_cycle_number,
    last_position = EXCLUDED.last_position,
    last_first_page_at = COALESCE(EXCLUDED.last_first_page_at, public.business_rotation_history.last_first_page_at),
    last_first_page_cycle_number = COALESCE(EXCLUDED.last_first_page_cycle_number, public.business_rotation_history.last_first_page_cycle_number),
    updated_at = v_now;

  -- Retenção técnica: remove ciclos antigos (> 48h) que não estão mais ativos
  DELETE FROM public.business_rotation_cycles
  WHERE tenant_id = p_tenant_id
    AND context_key = v_context_key
    AND status <> 'active'
    AND created_at < v_now - interval '48 hours';

  RETURN v_new_cycle_id;
EXCEPTION WHEN OTHERS THEN
  -- Falha segura: nunca interrompe listagem pública
  RETURN NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_business_rotation_cycle(UUID, TEXT, TEXT, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_business_rotation_cycle(UUID, TEXT, TEXT, BOOLEAN, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. Atualização Retrocompatível de public_businesses_search
--    Preserva assinatura anterior via DEFAULT NULL nos 3 parâmetros opcionais.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.public_businesses_search(
  text, text, text[], text, text, text, text, text[], text[], text[],
  boolean, boolean, numeric, numeric, numeric, text, integer, integer
);

CREATE OR REPLACE FUNCTION public.public_businesses_search(
  p_host TEXT,
  p_query TEXT DEFAULT NULL,
  p_slugs TEXT[] DEFAULT NULL,
  p_state TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_category_slug TEXT DEFAULT NULL,
  p_subcategory_slug TEXT DEFAULT NULL,
  p_relationships TEXT[] DEFAULT NULL,
  p_recognitions TEXT[] DEFAULT NULL,
  p_plans TEXT[] DEFAULT NULL,
  p_verified BOOLEAN DEFAULT NULL,
  p_has_benefits BOOLEAN DEFAULT NULL,
  p_user_lat NUMERIC DEFAULT NULL,
  p_user_lng NUMERIC DEFAULT NULL,
  p_max_distance_km NUMERIC DEFAULT NULL,
  p_sort TEXT DEFAULT 'relevance',
  p_page INTEGER DEFAULT 1,
  p_page_size INTEGER DEFAULT 12,
  p_rotation_cycle_id UUID DEFAULT NULL,
  p_origin TEXT DEFAULT NULL,
  p_platform TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tenant_id UUID;
  v_query TEXT;
  v_state TEXT;
  v_city TEXT;
  v_category_slug TEXT;
  v_subcategory_slug TEXT;
  v_verified BOOLEAN;
  v_has_benefits BOOLEAN;
  v_sort TEXT;
  v_page INTEGER;
  v_page_size INTEGER;
  v_offset INTEGER;
  v_total INTEGER;
  v_total_pages INTEGER;
  v_items JSONB;
  v_search TEXT;
  v_member_search TEXT;
  v_origin TEXT;
  v_platform TEXT;
  v_context_key TEXT;
  v_settings public.business_rotation_settings%ROWTYPE;
  v_use_rotation BOOLEAN := false;
  v_rotation_cycle_id UUID := NULL;
BEGIN
  v_tenant_id := public._resolve_public_tenant_id(p_host);
  IF v_tenant_id IS NULL THEN
    RETURN jsonb_build_object(
      'items', '[]'::jsonb,
      'total', 0,
      'page', 1,
      'page_size', 12,
      'total_pages', 0,
      'has_next_page', false,
      'has_previous_page', false,
      'rotation_cycle_id', NULL
    );
  END IF;

  v_query := NULLIF(btrim(p_query), '');
  v_search := NULLIF(btrim(public._normalize_search(v_query)), '');
  v_member_search := NULLIF(regexp_replace(v_search, '^(ir|irmao|irma|cunhada|cunhado|sobrinho|sobrinha)[. :]+', ''), '');
  v_state := NULLIF(btrim(p_state), '');
  v_city := NULLIF(btrim(p_city), '');
  v_category_slug := NULLIF(btrim(p_category_slug), '');
  v_subcategory_slug := NULLIF(btrim(p_subcategory_slug), '');
  v_verified := p_verified;
  v_has_benefits := p_has_benefits;
  v_sort := COALESCE(lower(btrim(p_sort)), 'relevance');
  v_page := GREATEST(COALESCE(p_page, 1), 1);
  v_page_size := LEAST(GREATEST(COALESCE(p_page_size, 12), 1), 100);
  v_offset := (v_page - 1) * v_page_size;
  v_origin := lower(COALESCE(NULLIF(btrim(p_origin), ''), 'home'));
  v_platform := lower(COALESCE(NULLIF(btrim(p_platform), ''), 'web'));

  -- Avalia se rotatividade deve ser aplicada (apenas sem pesquisa textual e em ordenação padrão)
  IF v_search IS NULL
     AND v_sort = 'relevance'
     AND (p_slugs IS NULL OR CARDINALITY(p_slugs) = 0)
     AND v_origin <> 'live_search' THEN
    SELECT * INTO v_settings
    FROM public.business_rotation_settings s
    WHERE s.tenant_id = v_tenant_id
    LIMIT 1;

    IF FOUND AND v_settings.rotation_enabled = true THEN
      IF (
        (v_origin = 'home' AND v_settings.apply_on_home)
        OR (v_origin = 'directory' AND v_settings.apply_on_directory_without_search)
      ) AND (
        (v_platform IN ('web', 'web_desktop', 'web_mobile') AND v_settings.apply_on_web)
        OR (v_platform = 'android' AND v_settings.apply_on_android)
        OR (v_platform = 'ios' AND v_settings.apply_on_ios)
        OR (v_platform NOT IN ('web', 'web_desktop', 'web_mobile', 'android', 'ios'))
      ) THEN
        v_use_rotation := true;
        v_context_key := public._rotation_context_key(v_state, v_city);

        -- Paginação estável: tenta reutilizar o snapshot informado pelo cliente se válido e não invalidado
        IF p_rotation_cycle_id IS NOT NULL THEN
          SELECT c.id INTO v_rotation_cycle_id
          FROM public.business_rotation_cycles c
          WHERE c.id = p_rotation_cycle_id
            AND c.tenant_id = v_tenant_id
            AND c.context_key = v_context_key
            AND c.status IN ('active', 'superseded')
            AND c.created_at >= now() - interval '24 hours'
          LIMIT 1;
        END IF;

        IF v_rotation_cycle_id IS NULL THEN
          v_rotation_cycle_id := public.ensure_business_rotation_cycle(v_tenant_id, v_state, v_city, false, 'auto');
        END IF;
      END IF;
    END IF;
  END IF;

  WITH service_text AS MATERIALIZED (
    SELECT s.business_id, public._normalize_search(s.name) AS name,
           public._normalize_search(s.description) AS description
    FROM public.business_services s
    WHERE v_search IS NOT NULL AND s.tenant_id = v_tenant_id AND s.is_active
  ), service_matches AS (
    SELECT business_id, bool_or(name = v_search) AS exact_name,
           bool_or(strpos(name, v_search) > 0) AS partial_name,
           bool_or(strpos(description, v_search) > 0) AS description
    FROM service_text
    WHERE strpos(name, v_search) > 0 OR strpos(description, v_search) > 0
    GROUP BY business_id
  ), public_responsibles AS (
    SELECT br.business_id, min(br.name) AS name
    FROM public.business_responsibles br
    WHERE v_member_search IS NOT NULL AND br.tenant_id = v_tenant_id
    GROUP BY br.business_id
    HAVING count(*) = 1
  ), filtered_data AS MATERIALIZED (
    SELECT DISTINCT ON (b.id)
      b.id,
      b.slug,
      b.name,
      left(b.description, 200) AS short_description,
      b.description,
      public._safe_public_url(b.logo_url) AS logo_url,
      public._safe_public_url(media_cover.url) AS cover_url,
      b.is_active,
      b.publication_status,
      b.created_at,
      COALESCE(b.views_count, 0) AS views_count,
      bl.city,
      bl.state,
      bl.latitude,
      bl.longitude,
      c.name AS category_name,
      c.slug AS category_slug,
      (
        CASE
          WHEN p_user_lat IS NOT NULL AND p_user_lng IS NOT NULL AND bl.latitude IS NOT NULL AND bl.longitude IS NOT NULL THEN
            6371 * acos(
              LEAST(1.0, GREATEST(-1.0,
                cos(radians(p_user_lat)) * cos(radians(bl.latitude)) *
                cos(radians(bl.longitude) - radians(p_user_lng)) +
                sin(radians(p_user_lat)) * sin(radians(bl.latitude))
              ))
            )
          ELSE NULL
        END
      ) AS distance_km,
      COALESCE(public._business_is_registration_verified(b.tenant_id, b.id), false) AS is_verified,
      COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro') AS plan_code,
      COALESCE(recs.has_pedra, false) AS is_pedra_fundamental,
      COALESCE(recs.has_coluna, false) AS is_founder,
      COALESCE(recs.rec_keys, '{}'::text[]) AS recognitions,
      masonic_link.link_type AS masonic_link_type,
      masonic_link.lodge_name AS masonic_lodge_name,
      ri.position AS rotation_position,
      CASE
        WHEN v_search IS NULL OR v_sort <> 'relevance' THEN 0
        WHEN names.business = v_search THEN 0
        WHEN strpos(' ' || names.business_words || ' ', ' ' || v_search || ' ') > 0 THEN 1
        WHEN names.responsible = v_member_search THEN 2
        WHEN strpos(names.business, v_search) = 1 THEN 3
        WHEN strpos(' ' || names.responsible_words || ' ', ' ' || v_member_search || ' ') > 0 THEN 4
        WHEN service_match.exact_name THEN 5
        WHEN length(v_search) >= 3 AND strpos(names.business, v_search) > 0 THEN 6
        WHEN strpos(names.category, v_search) > 0 THEN 7
        WHEN service_match.partial_name OR service_match.description THEN 8
        WHEN strpos(names.description, v_search) > 0 THEN 9
        ELSE 10
      END AS relevance_score
    FROM public.businesses b
    LEFT JOIN LATERAL (
      SELECT bl0.*
      FROM public.business_locations bl0
      WHERE bl0.tenant_id = b.tenant_id AND bl0.business_id = b.id
      ORDER BY bl0.is_headquarters DESC, bl0.created_at ASC
      LIMIT 1
    ) bl ON true
    LEFT JOIN public.business_categories bc ON bc.tenant_id = b.tenant_id AND bc.business_id = b.id
    LEFT JOIN public.categories c ON c.id = bc.category_id AND c.is_active = true
    LEFT JOIN public.business_benefits ben ON ben.tenant_id = b.tenant_id AND ben.business_id = b.id AND ben.is_active = true
    LEFT JOIN LATERAL (
      SELECT bm.url
      FROM public.business_media bm
      WHERE bm.tenant_id = b.tenant_id
        AND bm.business_id = b.id
        AND bm.media_type IN ('cover', 'image')
      ORDER BY
        CASE WHEN bm.media_type = 'cover' THEN 0 ELSE 1 END,
        bm.display_order ASC,
        bm.created_at ASC
      LIMIT 1
    ) media_cover ON true
    LEFT JOIN LATERAL (
      SELECT bp.code AS plan_code
      FROM public.subscriptions s
      JOIN public.plan_versions pv ON pv.id = s.plan_version_id
      JOIN public.plans bp ON bp.id = pv.plan_id
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id AND s.status IN ('active', 'trailing', 'trialing')
      ORDER BY s.created_at DESC
      LIMIT 1
    ) effective_plan ON true
    LEFT JOIN LATERAL (
      SELECT
        bool_or(br.recognition_key = 'pedra_fundamental') AS has_pedra,
        bool_or(br.recognition_key = 'coluna_de_honra') AS has_coluna,
        array_agg(br.recognition_key) AS rec_keys
      FROM public.business_recognitions br
      WHERE br.tenant_id = b.tenant_id AND br.business_id = b.id
    ) recs ON true
    LEFT JOIN LATERAL (
      SELECT ml.link_type, o.name AS lodge_name
      FROM public.business_masonic_links ml
      LEFT JOIN public.organizations o ON o.id = ml.organization_id
      WHERE ml.tenant_id = b.tenant_id AND ml.business_id = b.id AND ml.status IN ('verified', 'active', 'approved')
      ORDER BY ml.is_primary DESC, ml.created_at DESC
      LIMIT 1
    ) masonic_link ON true
    LEFT JOIN public_responsibles responsible ON responsible.business_id = b.id
    LEFT JOIN service_matches service_match ON service_match.business_id = b.id
    LEFT JOIN public.business_rotation_items ri
      ON v_use_rotation = true
     AND v_rotation_cycle_id IS NOT NULL
     AND ri.cycle_id = v_rotation_cycle_id
     AND ri.business_id = b.id
    CROSS JOIN LATERAL (
      SELECT public._normalize_search(b.name) AS business,
             regexp_replace(public._normalize_search(b.name), '[^[:alnum:]]+', ' ', 'g') AS business_words,
             public._normalize_search(b.description) AS description,
             public._normalize_search(c.name) AS category,
             public._normalize_search(responsible.name) AS responsible,
             regexp_replace(public._normalize_search(responsible.name), '[^[:alnum:]]+', ' ', 'g') AS responsible_words
    ) names
    WHERE b.tenant_id = v_tenant_id
      AND b.is_active = true
      AND b.publication_status = 'published'
      AND (
        p_slugs IS NULL
        OR CARDINALITY(p_slugs) = 0
        OR lower(b.slug) = ANY(ARRAY(SELECT lower(x) FROM unnest(p_slugs) x))
      )
      AND (
        v_search IS NULL
        OR strpos(names.business, v_search) > 0
        OR strpos(names.description, v_search) > 0
        OR strpos(names.category, v_search) > 0
        OR strpos(lower(b.slug), lower(v_query)) > 0
        OR strpos(' ' || names.responsible_words || ' ', ' ' || v_member_search) > 0
        OR strpos(names.responsible, v_member_search) > 0
        OR service_match.partial_name
        OR service_match.description
      )
      AND (v_state IS NULL OR lower(bl.state) = lower(v_state))
      AND (v_city IS NULL OR lower(bl.city) = lower(v_city))
      AND (v_category_slug IS NULL OR c.slug = v_category_slug)
      AND (v_verified IS NOT TRUE OR public._business_is_registration_verified(b.tenant_id, b.id) = true)
      AND (v_has_benefits IS NOT TRUE OR ben.id IS NOT NULL)
      AND (
        p_max_distance_km IS NULL OR p_user_lat IS NULL OR p_user_lng IS NULL
        OR (
          bl.latitude IS NOT NULL AND bl.longitude IS NOT NULL
          AND 6371 * acos(
            LEAST(1.0, GREATEST(-1.0,
              cos(radians(p_user_lat)) * cos(radians(bl.latitude)) *
              cos(radians(bl.longitude) - radians(p_user_lng)) +
              sin(radians(p_user_lat)) * sin(radians(bl.latitude))
            ))
          ) <= p_max_distance_km
        )
      )
      AND (
        p_relationships IS NULL
        OR CARDINALITY(p_relationships) = 0
        OR COALESCE((
          SELECT CASE
            WHEN lower(br_f.community_label) LIKE '%cunhada%' THEN 'cunhada'
            WHEN lower(br_f.community_label) LIKE '%sobrinh%' THEN 'sobrinho'
            ELSE 'macom'
          END
          FROM public.business_responsibles br_f
          WHERE br_f.business_id = b.id
          LIMIT 1
        ), 'macom') = ANY(ARRAY(SELECT lower(x) FROM unnest(p_relationships) x))
      )
      AND (
        p_plans IS NULL
        OR CARDINALITY(p_plans) = 0
        OR lower(COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro')) = ANY(ARRAY(SELECT lower(x) FROM unnest(p_plans) x))
      )
      AND (
        p_recognitions IS NULL
        OR CARDINALITY(p_recognitions) = 0
        OR (
          ('pedra_fundamental' = ANY(p_recognitions) AND COALESCE(recs.has_pedra, false))
          OR ('coluna_de_honra' = ANY(p_recognitions) AND COALESCE(recs.has_coluna, false))
        )
      )
    ORDER BY b.id, relevance_score, c.id
  )
  SELECT (SELECT count(*) FROM filtered_data), to_jsonb(ARRAY(
    SELECT
      jsonb_build_object(
        'id', id,
        'slug', slug,
        'name', name,
        'short_description', short_description,
        'logo_url', logo_url,
        'cover_url', cover_url,
        'category_name', category_name,
        'category_slug', category_slug,
        'city', city,
        'state', state,
        'latitude', latitude,
        'longitude', longitude,
        'distance_km', CASE WHEN distance_km IS NOT NULL THEN ROUND(distance_km::numeric, 1) ELSE NULL END,
        'is_verified', is_verified,
        'effective_plan_code', plan_code,
        'plan_code', plan_code,
        'recognitions', recognitions,
        'is_founder', is_founder,
        'is_pedra_fundamental', is_pedra_fundamental,
        'views_count', views_count,
        'masonic_connection', (
          CASE
            WHEN masonic_link_type IS NOT NULL THEN
              jsonb_build_object(
                'type', masonic_link_type,
                'lodge_name', masonic_lodge_name
              )
            ELSE NULL
          END
        )
      ) AS item_json
    FROM filtered_data
    ORDER BY
      CASE WHEN v_search IS NOT NULL AND v_sort = 'relevance' THEN relevance_score END ASC,
      CASE WHEN v_sort = 'distance' THEN distance_km END ASC NULLS LAST,
      CASE WHEN v_sort = 'name_asc' OR v_sort = 'name' THEN name END ASC,
      CASE WHEN v_sort = 'name_desc' THEN name END DESC,
      CASE WHEN v_sort = 'recent' THEN created_at END DESC,
      CASE WHEN v_use_rotation AND v_rotation_cycle_id IS NOT NULL THEN COALESCE(rotation_position, 2147483647) END ASC,
      is_pedra_fundamental DESC,
      is_founder DESC,
      CASE lower(plan_code)
        WHEN 'acacia' THEN 3
        WHEN 'ouro' THEN 3
        WHEN 'compasso' THEN 2
        WHEN 'prata' THEN 2
        ELSE 1
      END DESC,
      name ASC, id ASC
    LIMIT v_page_size OFFSET v_offset
  ))
  INTO v_total, v_items;

  v_total_pages := CEIL(v_total::NUMERIC / GREATEST(v_page_size, 1)::NUMERIC);

  RETURN jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'page', v_page,
    'page_size', v_page_size,
    'total_pages', v_total_pages,
    'has_next_page', (v_page < v_total_pages),
    'has_previous_page', (v_page > 1),
    'rotation_cycle_id', v_rotation_cycle_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.public_businesses_search(
  text, text, text[], text, text, text, text, text[], text[], text[],
  boolean, boolean, numeric, numeric, numeric, text, integer, integer,
  uuid, text, text
) TO anon, authenticated, service_role;

