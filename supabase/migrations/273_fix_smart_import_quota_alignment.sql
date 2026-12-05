-- Migration corretiva aditiva 273 (IMP-9B):
-- Alinha public.enforce_business_quota_atomic() com os feature_codes canônicos de plan_entitlements
-- ('gallery_photos_limit', 'services_limit', 'benefits_limit'), normalização ('bronze'|'prata'|'ouro'),
-- elegibilidade de certificações para Plano Acácia ('ouro'/'acacia'/'ouro_founder'/'diamante'),
-- e preservação de benefícios em rascunho (is_active = false) conforme Migration 044.
-- NÃO APLICADA REMOTAMENTE pelo agente; aguarda autorização do responsável.

create or replace function public.enforce_business_quota_atomic()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant_id uuid;
  v_raw_plan text;
  v_ent_plan_code text;
  v_is_acacia boolean := false;
  v_feature_code text;
  v_limit integer;
  v_current integer;
begin
  -- Apenas imagens de galeria (display_order > 0) consomem cota em business_media;
  -- Capa (display_order = 0), vídeo e documentos não são bloqueados aqui.
  if tg_table_name = 'business_media' then
    if coalesce(new.media_type, '') <> 'image' or coalesce(new.display_order, 0) <= 0 then
      return new;
    end if;
    v_feature_code := 'gallery_photos_limit';
  elsif tg_table_name = 'business_services' then
    v_feature_code := 'services_limit';
  elsif tg_table_name = 'business_benefits' then
    -- Rascunhos (is_active = false) não consomem cota de benefícios ativos (alinhado à Migration 044)
    if coalesce(new.is_active, false) = false then
      return new;
    end if;
    v_feature_code := 'benefits_limit';
  elsif tg_table_name = 'business_certifications' then
    v_feature_code := 'certifications_limit';
  else
    return new;
  end if;

  -- Lock transacional por empresa e recurso: serializa sessões concorrentes e upload manual
  perform pg_advisory_xact_lock(hashtext(new.business_id::text || ':' || tg_table_name));

  select b.tenant_id, b.plan_tier
    into v_tenant_id, v_raw_plan
  from public.businesses b
  where b.id = new.business_id;

  if v_tenant_id is null then
    raise exception 'INVALID_BUSINESS: Empresa % nao encontrada.', new.business_id using errcode = 'P0001';
  end if;

  -- Prioriza assinatura ativa/trialing/past_due mais recente quando existir
  select coalesce(
    (
      select pl.code
      from public.subscriptions s
      join public.plan_versions pv on pv.id = s.plan_version_id
      join public.plans pl on pl.id = pv.plan_id
      where s.tenant_id = v_tenant_id
        and s.business_id = new.business_id
        and s.status in ('active', 'trialing', 'past_due')
      order by s.created_at desc
      limit 1
    ),
    v_raw_plan,
    'bronze'
  ) into v_raw_plan;

  v_ent_plan_code := case lower(trim(coalesce(v_raw_plan, 'bronze')))
    when 'ouro' then 'ouro'
    when 'gold' then 'ouro'
    when 'acacia' then 'ouro'
    when 'acácia' then 'ouro'
    when 'ouro_founder' then 'ouro'
    when 'diamante' then 'ouro'
    when 'prata' then 'prata'
    when 'silver' then 'prata'
    when 'compasso' then 'prata'
    when 'compaso' then 'prata'
    else 'bronze'
  end;

  v_is_acacia := (v_ent_plan_code = 'ouro');

  if v_feature_code = 'certifications_limit' and not v_is_acacia then
    raise exception 'PLAN_INELIGIBLE: Certificacoes disponiveis apenas no Plano Acacia.' using errcode = 'P0001';
  end if;

  select pe.max_limit
    into v_limit
  from public.plan_entitlements pe
  where pe.tenant_id = v_tenant_id
    and pe.plan_code = v_ent_plan_code
    and pe.feature_code = v_feature_code
  limit 1;

  if v_limit is null then
    v_limit := case v_feature_code
      when 'gallery_photos_limit' then case v_ent_plan_code when 'bronze' then 1 when 'prata' then 6 else 10 end
      when 'services_limit' then case v_ent_plan_code when 'bronze' then 2 when 'prata' then 5 else 10 end
      when 'benefits_limit' then case v_ent_plan_code when 'bronze' then 0 when 'prata' then 3 else 5 end
      when 'certifications_limit' then case when v_is_acacia then 3 else 0 end
      else 0
    end;
  end if;

  if tg_table_name = 'business_media' then
    select count(*) into v_current
    from public.business_media m
    where m.business_id = new.business_id
      and m.media_type = 'image'
      and coalesce(m.display_order, 0) > 0;
  elsif tg_table_name = 'business_services' then
    select count(*) into v_current from public.business_services s where s.business_id = new.business_id;
  elsif tg_table_name = 'business_benefits' then
    select count(*) into v_current
    from public.business_benefits b
    where b.business_id = new.business_id
      and coalesce(b.is_active, true) = true;
  elsif tg_table_name = 'business_certifications' then
    select count(*) into v_current from public.business_certifications c where c.business_id = new.business_id;
  else
    v_current := 0;
  end if;

  if v_current >= v_limit then
    raise exception 'QUOTA_EXCEEDED: Cota de % atingida (%/%) para o plano %.', v_feature_code, v_current, v_limit, v_ent_plan_code
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

alter function public.enforce_business_quota_atomic() owner to postgres;
revoke all on function public.enforce_business_quota_atomic() from public;

