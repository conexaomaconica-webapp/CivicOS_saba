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
  FOR SHARE;

  IF NOT FOUND OR NOT v_settings.rotation_enabled THEN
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
      b.created_at AS effective_published_at,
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

  IF p_force AND v_context_key = 'all' THEN
    UPDATE public.business_rotation_cycles SET status = 'superseded'
    WHERE tenant_id = p_tenant_id AND context_key <> 'all' AND status = 'active';
  END IF;
  RETURN v_new_cycle_id;
EXCEPTION WHEN OTHERS THEN
  IF p_force THEN RAISE; END IF;
  -- Falha segura: nunca interrompe listagem pública
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ensure_business_rotation_cycle(UUID, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_business_rotation_cycle(UUID, TEXT, TEXT, BOOLEAN, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.invalidate_business_rotation_settings_cycles()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.business_rotation_cycles SET status = 'invalidated'
  WHERE tenant_id = NEW.tenant_id AND status IN ('active', 'superseded');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS invalidate_rotation_on_settings_change ON public.business_rotation_settings;
CREATE TRIGGER invalidate_rotation_on_settings_change AFTER UPDATE ON public.business_rotation_settings
FOR EACH ROW EXECUTE FUNCTION public.invalidate_business_rotation_settings_cycles();
