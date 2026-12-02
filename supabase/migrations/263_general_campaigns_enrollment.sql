-- ============================================================================
-- Migration 263: Adesão Transacional a Campanhas Gerais + Vínculo em Convites
-- ============================================================================
-- Garante:
--   1. Coluna opcional campaign_id em public.business_signup_invites para
--      campanhas privadas (visibility = 'private_link').
--   2. RPC transacional idempotente e race-safe finalize_general_campaign_signup
--      para validar tenant, canal, janela, vagas e gravar business_commercial_terms
--      com preço, parcelamento e vigência exatos da campanha.
-- ============================================================================

ALTER TABLE public.business_signup_invites
  ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES public.commercial_campaigns(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_business_signup_invites_campaign_id
  ON public.business_signup_invites (tenant_id, campaign_id)
  WHERE campaign_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.finalize_general_campaign_signup(
  p_tenant_id UUID,
  p_business_id UUID,
  p_campaign_id UUID,
  p_actor_id UUID,
  p_condition TEXT DEFAULT 'avista',
  p_expected_visibility TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_business public.businesses%ROWTYPE;
  v_campaign public.commercial_campaigns%ROWTYPE;
  v_terms public.business_commercial_terms%ROWTYPE;
  v_amount INTEGER;
  v_installments INTEGER;
  v_canonical_plan TEXT;
  v_plan_tier_code TEXT;
  v_plan_title TEXT;
  v_billing_cycle TEXT;
BEGIN
  IF p_condition IS NULL OR p_condition NOT IN ('avista', 'parcelado') THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN_CONDITION';
  END IF;

  IF p_expected_visibility IS NOT NULL
     AND p_expected_visibility NOT IN ('public', 'private_link', 'admin_only') THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN_CHANNEL';
  END IF;

  SELECT * INTO STRICT v_business
  FROM public.businesses
  WHERE id = p_business_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  SELECT * INTO STRICT v_campaign
  FROM public.commercial_campaigns
  WHERE id = p_campaign_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF v_campaign.code = 'PEDRA_FUNDAMENTAL' THEN
    RAISE EXCEPTION 'USE_PEDRA_CAMPAIGN_RPC';
  END IF;

  -- Idempotência: se a empresa já aderiu a esta mesma campanha, não consome segunda vaga
  SELECT * INTO v_terms
  FROM public.business_commercial_terms
  WHERE business_id = p_business_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_terms.tenant_id = p_tenant_id AND v_terms.campaign_id = v_campaign.id THEN
      RETURN p_business_id;
    END IF;
    RAISE EXCEPTION 'BUSINESS_ALREADY_HAS_COMMERCIAL_TERMS';
  END IF;

  IF p_expected_visibility IS NOT NULL AND v_campaign.visibility IS DISTINCT FROM p_expected_visibility THEN
    RAISE EXCEPTION 'CAMPAIGN_CHANNEL_MISMATCH';
  END IF;

  IF v_campaign.status = 'paused' THEN
    RAISE EXCEPTION 'CAMPAIGN_PAUSED';
  END IF;

  IF v_campaign.status IN ('ended', 'archived') THEN
    RAISE EXCEPTION 'CAMPAIGN_ENDED';
  END IF;

  IF v_campaign.status IS DISTINCT FROM 'active'
     OR v_campaign.starts_at > now()
     OR (v_campaign.ends_at IS NOT NULL AND v_campaign.ends_at <= now()) THEN
    RAISE EXCEPTION 'CAMPAIGN_UNAVAILABLE';
  END IF;

  IF v_campaign.max_redemptions IS NOT NULL AND v_campaign.redeemed_count >= v_campaign.max_redemptions THEN
    RAISE EXCEPTION 'CAMPAIGN_CAPACITY_REACHED';
  END IF;

  v_canonical_plan := lower(btrim(COALESCE(v_campaign.plan_code, '')));
  IF v_canonical_plan NOT IN ('esquadro', 'compasso', 'acacia') THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN_PLAN';
  END IF;

  IF p_condition = 'parcelado' THEN
    v_amount := v_campaign.installment_total_cents;
    v_installments := v_campaign.installments_max;
  ELSE
    v_amount := v_campaign.pay_in_full_cents;
    v_installments := 1;
  END IF;

  IF v_amount <= 0 OR v_installments < 1 THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN_PRICE';
  END IF;

  v_plan_tier_code := CASE v_canonical_plan
    WHEN 'esquadro' THEN 'bronze'
    WHEN 'compasso' THEN 'prata'
    ELSE 'ouro'
  END;

  v_plan_title := CASE v_canonical_plan
    WHEN 'esquadro' THEN 'Plano Esquadro'
    WHEN 'compasso' THEN 'Plano Compasso'
    ELSE 'Plano Acácia'
  END || ' — ' || v_campaign.name;

  v_billing_cycle := CASE
    WHEN v_campaign.contract_duration_months = 24 THEN 'biennial'
    ELSE 'annual'
  END;

  UPDATE public.businesses
  SET plan_tier = v_canonical_plan,
      updated_at = now()
  WHERE id = p_business_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.business_commercial_terms (
    tenant_id,
    business_id,
    plan_code,
    plan_name,
    billing_cycle,
    payment_method,
    amount_cents,
    installments_count,
    installment_amount_cents,
    is_pedra_fundamental,
    campaign_id,
    campaign_code,
    contract_duration_months,
    notes,
    status,
    conferred_at,
    conferred_by
  ) VALUES (
    p_tenant_id,
    p_business_id,
    v_plan_tier_code,
    v_plan_title,
    v_billing_cycle,
    CASE WHEN v_installments = 1 THEN 'avista' ELSE 'parcelado' END,
    v_amount,
    v_installments,
    ROUND(v_amount::numeric / v_installments)::integer,
    false,
    v_campaign.id,
    v_campaign.code,
    v_campaign.contract_duration_months,
    nullif(btrim(p_notes), ''),
    'conferido',
    now(),
    p_actor_id
  );

  UPDATE public.commercial_campaigns
  SET redeemed_count = redeemed_count + 1,
      updated_at = now()
  WHERE id = v_campaign.id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.admin_audit_logs (
    tenant_id,
    actor_id,
    entity_type,
    entity_id,
    action,
    after_value,
    reason
  ) VALUES (
    p_tenant_id,
    p_actor_id,
    'business',
    p_business_id,
    'FINALIZE_GENERAL_CAMPAIGN_SIGNUP',
    jsonb_build_object(
      'campaign_id', v_campaign.id,
      'campaign_code', v_campaign.code,
      'visibility', v_campaign.visibility,
      'plan_code', v_canonical_plan,
      'amount_cents', v_amount,
      'installments', v_installments,
      'contract_duration_months', v_campaign.contract_duration_months
    ),
    'Adesão e termos comerciais da campanha confirmados na mesma transação.'
  );

  RETURN p_business_id;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_general_campaign_signup(UUID, UUID, UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_general_campaign_signup(UUID, UUID, UUID, UUID, TEXT, TEXT, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';

