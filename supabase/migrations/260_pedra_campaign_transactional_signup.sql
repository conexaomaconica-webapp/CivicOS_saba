-- Expansion preserves the Web currently in production. Cutover is fail-closed.
CREATE OR REPLACE FUNCTION public.pedra_campaign_cutover_ready()
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT COALESCE(
    NOT pg_catalog.has_function_privilege(
      'service_role',
      pg_catalog.to_regprocedure('public.consume_commercial_campaign_slot(uuid,text,uuid,text,text,uuid)'),
      'EXECUTE'
    ), false
  );
$$;
REVOKE ALL ON FUNCTION public.pedra_campaign_cutover_ready() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pedra_campaign_cutover_ready() TO service_role;

-- Gate 1C. Run after 257. No historical data changes.
CREATE OR REPLACE FUNCTION public.finalize_pedra_campaign_signup(
  p_tenant_id uuid, p_business_id uuid, p_actor_id uuid,
  p_condition text, p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_business public.businesses%ROWTYPE;
  v_campaign public.commercial_campaigns%ROWTYPE;
  v_terms public.business_commercial_terms%ROWTYPE;
  v_exception uuid;
  v_email text;
  v_document text;
  v_amount integer;
  v_installments integer;
BEGIN
  IF public.pedra_campaign_cutover_ready() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'CAMPAIGN_CUTOVER_REQUIRED';
  END IF;

  IF p_actor_id IS NULL OR p_condition IS NULL OR p_condition NOT IN ('avista_1200', 'parcelado_4x325') THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN_CONDITION';
  END IF;

  SELECT * INTO STRICT v_business FROM public.businesses
  WHERE id = p_business_id AND tenant_id = p_tenant_id FOR UPDATE;

  SELECT * INTO STRICT v_campaign FROM public.commercial_campaigns
  WHERE tenant_id = p_tenant_id AND code = 'PEDRA_FUNDAMENTAL' FOR UPDATE;

  SELECT * INTO v_terms FROM public.business_commercial_terms
  WHERE business_id = p_business_id FOR UPDATE;
  IF FOUND THEN
    IF v_terms.tenant_id = p_tenant_id AND v_terms.campaign_id = v_campaign.id THEN
      RETURN p_business_id;
    END IF;
    RAISE EXCEPTION 'BUSINESS_ALREADY_HAS_COMMERCIAL_TERMS';
  END IF;

  IF v_business.publication_status IS DISTINCT FROM 'draft'
    OR v_business.commercial_status IS DISTINCT FROM 'pre_cadastro'
    OR v_business.plan_tier IS DISTINCT FROM 'acacia'
    OR v_campaign.plan_code IS DISTINCT FROM 'acacia'
    OR v_campaign.recognition_key IS DISTINCT FROM 'pedra_fundamental'
    OR v_campaign.contract_duration_months IS DISTINCT FROM 24 THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN_SIGNUP';
  END IF;

  IF v_campaign.max_redemptions IS NOT NULL AND v_campaign.redeemed_count >= v_campaign.max_redemptions THEN
    RAISE EXCEPTION 'CAMPAIGN_CAPACITY_REACHED';
  END IF;

  IF (v_campaign.status = 'active' AND v_campaign.starts_at <= now()
      AND (v_campaign.ends_at IS NULL OR v_campaign.ends_at > now())) IS NOT TRUE THEN
    IF v_campaign.allow_admin_exception IS DISTINCT FROM true
      OR (v_campaign.status IN ('active','paused','ended')) IS NOT TRUE THEN
      RAISE EXCEPTION 'CAMPAIGN_UNAVAILABLE';
    END IF;
    SELECT lower(btrim(email)) INTO v_email FROM auth.users WHERE id = v_business.owner_id;
    v_document := regexp_replace(coalesce(v_business.cnpj, ''), '\D', '', 'g');
    SELECT e.id INTO v_exception FROM public.commercial_campaign_exceptions e
    WHERE e.tenant_id = p_tenant_id AND e.campaign_id = v_campaign.id
      AND e.status = 'authorized' AND (e.expires_at IS NULL OR e.expires_at > now())
      AND e.lead_id IS NULL
      AND (e.business_id IS NOT NULL OR e.target_document IS NOT NULL OR e.target_email IS NOT NULL)
      AND (e.business_id IS NULL OR e.business_id = p_business_id)
      AND (e.target_document IS NULL OR (v_document <> '' AND regexp_replace(e.target_document, '\D', '', 'g') = v_document))
      AND (e.target_email IS NULL OR (v_email <> '' AND lower(btrim(e.target_email)) = v_email))
    ORDER BY e.created_at, e.id LIMIT 1 FOR UPDATE;
    IF v_exception IS NULL THEN RAISE EXCEPTION 'CAMPAIGN_EXCEPTION_REQUIRED'; END IF;
  END IF;

  IF p_condition = 'parcelado_4x325' THEN
    v_amount := v_campaign.installment_total_cents;
    v_installments := v_campaign.installments_max;
  ELSE
    v_amount := v_campaign.pay_in_full_cents;
    v_installments := 1;
  END IF;
  IF v_amount <= 0 OR v_installments <= 0 OR v_amount % v_installments <> 0 THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN_PRICE';
  END IF;

  INSERT INTO public.business_recognitions
    (tenant_id,business_id,recognition_key,is_active,granted_at,granted_by,justification)
    VALUES (p_tenant_id,p_business_id,v_campaign.recognition_key,true,now(),p_actor_id,'Campanha Pedra Fundamental');

  INSERT INTO public.business_commercial_terms
    (tenant_id,business_id,plan_code,plan_name,billing_cycle,payment_method,amount_cents,
     installments_count,installment_amount_cents,is_pedra_fundamental,campaign_id,campaign_code,
     contract_duration_months,campaign_exception_id,notes,status,conferred_at,conferred_by)
    VALUES (p_tenant_id,p_business_id,'ouro','Plano Acácia (Pedra Fundamental)','biennial',
      CASE WHEN v_installments = 1 THEN 'avista' ELSE 'parcelado' END,
      v_amount,v_installments,v_amount / v_installments,true,v_campaign.id,v_campaign.code,
      v_campaign.contract_duration_months,v_exception,nullif(btrim(p_notes),''),'conferido',now(),p_actor_id);

  IF v_exception IS NOT NULL THEN
    UPDATE public.commercial_campaign_exceptions
    SET status='consumed',consumed_business_id=p_business_id,consumed_at=now(),updated_at=now()
    WHERE id=v_exception AND tenant_id=p_tenant_id AND status='authorized';
    IF NOT FOUND THEN RAISE EXCEPTION 'CAMPAIGN_EXCEPTION_UNAVAILABLE'; END IF;
  END IF;
  UPDATE public.commercial_campaigns SET redeemed_count=redeemed_count+1,updated_at=now()
  WHERE id=v_campaign.id AND tenant_id=p_tenant_id;
  INSERT INTO public.admin_audit_logs (tenant_id,actor_id,entity_type,entity_id,action,after_value,reason)
  VALUES (p_tenant_id,p_actor_id,'business',p_business_id,'FINALIZE_PEDRA_CAMPAIGN_SIGNUP',
    jsonb_build_object('campaign_id',v_campaign.id,'exception_id',v_exception,'amount_cents',v_amount),
    'Adesão e termos comerciais confirmados na mesma transação');
  RETURN p_business_id;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_pedra_campaign_signup(uuid,uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_pedra_campaign_signup(uuid,uuid,uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.set_pedra_campaign_status(
  p_tenant_id uuid,p_campaign_id uuid,p_actor_id uuid,p_expected text,p_status text,
  p_confirmed boolean,p_reason text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_before text;
BEGIN
  IF public.pedra_campaign_cutover_ready() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'CAMPAIGN_CUTOVER_REQUIRED';
  END IF;
  SELECT status INTO STRICT v_before FROM public.commercial_campaigns
  WHERE id=p_campaign_id AND tenant_id=p_tenant_id AND code='PEDRA_FUNDAMENTAL' FOR UPDATE;
  IF p_actor_id IS NULL OR v_before IS DISTINCT FROM p_expected OR p_status IS NULL
    OR p_status NOT IN ('active','paused','ended') OR v_before NOT IN ('active','paused','ended')
    OR (v_before='ended' AND p_status='paused') THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN_TRANSITION';
  END IF;
  IF v_before=p_status THEN RETURN; END IF;
  IF (p_status='ended' OR v_before='ended') AND p_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'CAMPAIGN_CONFIRMATION_REQUIRED';
  END IF;
  IF v_before='ended' AND length(btrim(coalesce(p_reason,'')))<10 THEN
    RAISE EXCEPTION 'CAMPAIGN_REOPEN_JUSTIFICATION_REQUIRED';
  END IF;
  UPDATE public.commercial_campaigns SET status=p_status,updated_by=p_actor_id,updated_at=now(),
    ended_at=CASE WHEN p_status='ended' THEN now() ELSE ended_at END,
    ended_by=CASE WHEN p_status='ended' THEN p_actor_id ELSE ended_by END
  WHERE id=p_campaign_id AND tenant_id=p_tenant_id;
  INSERT INTO public.admin_audit_logs (tenant_id,actor_id,entity_type,entity_id,action,before_value,after_value,reason)
  VALUES (p_tenant_id,p_actor_id,'commercial_campaigns',p_campaign_id,'UPDATE_COMMERCIAL_CAMPAIGN_STATUS',
    jsonb_build_object('status',v_before),jsonb_build_object('status',p_status),
    coalesce(nullif(btrim(p_reason),''),'Disponibilidade comercial alterada'));
END;
$$;

REVOKE ALL ON FUNCTION public.set_pedra_campaign_status(uuid,uuid,uuid,text,text,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_pedra_campaign_status(uuid,uuid,uuid,text,text,boolean,text) TO service_role;

CREATE OR REPLACE FUNCTION public.audit_pedra_campaign_exception()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.pedra_campaign_cutover_ready() IS DISTINCT FROM true THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM public.commercial_campaigns WHERE id=NEW.campaign_id AND tenant_id=NEW.tenant_id) OR
      (NEW.business_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.businesses WHERE id=NEW.business_id AND tenant_id=NEW.tenant_id)) OR
      (NEW.lead_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.commercial_leads WHERE id=NEW.lead_id AND tenant_id=NEW.tenant_id)) THEN
      RAISE EXCEPTION 'INVALID_CAMPAIGN_EXCEPTION_TENANT';
    END IF;
  END IF;
  IF TG_OP='INSERT' AND NEW.status='authorized' THEN
    INSERT INTO public.admin_audit_logs (tenant_id,actor_id,entity_type,entity_id,action,after_value,reason)
    VALUES (NEW.tenant_id,NEW.authorized_by,'commercial_campaign_exceptions',NEW.id,
      'GRANT_CAMPAIGN_EXCEPTION',jsonb_build_object('campaign_id',NEW.campaign_id,'status',NEW.status),NEW.justification);
  ELSIF TG_OP='UPDATE' AND OLD.status IS DISTINCT FROM NEW.status AND NEW.status='revoked' THEN
    INSERT INTO public.admin_audit_logs (tenant_id,actor_id,entity_type,entity_id,action,before_value,after_value,reason)
    VALUES (NEW.tenant_id,NEW.revoked_by,'commercial_campaign_exceptions',NEW.id,
      'REVOKE_CAMPAIGN_EXCEPTION',jsonb_build_object('status',OLD.status),jsonb_build_object('status',NEW.status),'Autorizacao individual revogada');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.audit_pedra_campaign_exception() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_audit_pedra_campaign_exception ON public.commercial_campaign_exceptions;
CREATE TRIGGER trg_audit_pedra_campaign_exception AFTER INSERT OR UPDATE OF status ON public.commercial_campaign_exceptions
FOR EACH ROW EXECUTE FUNCTION public.audit_pedra_campaign_exception();

NOTIFY pgrst, 'reload schema';
