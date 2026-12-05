-- Candidate migration 272: Atomic concurrency quota locks, persistent idempotency operations,
-- and tenant-scoped admin RLS for Smart Import (IMP-9).
-- NOT APPLIED REMOTELY: only for local/disposable validation and controlled rollout.

-- 1. Função de autorização administrativa com escopo de tenant
create or replace function public.has_smart_import_admin_access(target_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and (
        lower(coalesce(p.role, '')) in ('superadmin', 'platform_admin', 'master', 'socio_admin')
        or (
          lower(coalesce(p.role, '')) = 'admin'
          and (p.tenant_id is null or p.tenant_id = target_tenant_id)
        )
      )
  );
$$;

alter function public.has_smart_import_admin_access(uuid) owner to postgres;
grant execute on function public.has_smart_import_admin_access(uuid) to authenticated, service_role;
revoke execute on function public.has_smart_import_admin_access(uuid) from anon;

-- 2. Refinamento das políticas RLS das tabelas de histórico (271) com escopo de tenant
drop policy if exists "Platform admins manage business_import_jobs" on public.business_import_jobs;
create policy "Scoped admins manage business_import_jobs"
  on public.business_import_jobs
  for all
  using (public.has_smart_import_admin_access(tenant_id))
  with check (public.has_smart_import_admin_access(tenant_id));

drop policy if exists "Platform admins manage business_import_items" on public.business_import_items;
create policy "Scoped admins manage business_import_items"
  on public.business_import_items
  for all
  using (public.has_smart_import_admin_access(tenant_id))
  with check (public.has_smart_import_admin_access(tenant_id));

-- 3. Tabela de operações idempotentes persistentes (intent antes do efeito externo)
create table if not exists public.business_import_operations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  business_id uuid not null references public.businesses(id) on delete cascade,
  job_id uuid references public.business_import_jobs(id) on delete set null,
  idempotency_key text not null,
  category text not null,
  operation_type text not null default 'create'
    check (operation_type in ('create', 'replace', 'upsert_details')),
  content_sha256 text,
  status text not null default 'pending'
    check (status in ('pending', 'imported', 'skipped', 'failed', 'indeterminate')),
  result_url text,
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_business_import_ops_key unique (tenant_id, business_id, idempotency_key)
);

create index if not exists idx_business_import_ops_lookup
  on public.business_import_operations (tenant_id, business_id, status, updated_at desc);

alter table public.business_import_operations enable row level security;

drop policy if exists "Scoped admins manage business_import_operations" on public.business_import_operations;
create policy "Scoped admins manage business_import_operations"
  on public.business_import_operations
  for all
  using (public.has_smart_import_admin_access(tenant_id))
  with check (public.has_smart_import_admin_access(tenant_id));

-- 4. Proteção atômica compartilhada de cotas no banco (manual + importação inteligente)
create or replace function public.enforce_business_quota_atomic()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant_id uuid;
  v_raw_plan text;
  v_plan_code text;
  v_feature_code text;
  v_limit integer;
  v_current integer;
begin
  -- Apenas imagens de galeria (display_order > 0) consomem cota de galeria em business_media
  if tg_table_name = 'business_media' then
    if coalesce(new.media_type, '') <> 'image' or coalesce(new.display_order, 0) <= 0 then
      return new;
    end if;
    v_feature_code := 'gallery_images';
  elsif tg_table_name = 'business_services' then
    v_feature_code := 'services';
  elsif tg_table_name = 'business_benefits' then
    v_feature_code := 'benefits';
  elsif tg_table_name = 'business_certifications' then
    v_feature_code := 'certifications';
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

  v_plan_code := case lower(coalesce(v_raw_plan, 'bronze'))
    when 'esquadro' then 'bronze'
    when 'compasso' then 'prata'
    when 'compaso' then 'prata'
    when 'mestre' then 'ouro'
    when 'acacia' then 'diamante'
    when 'acácia' then 'diamante'
    else lower(coalesce(v_raw_plan, 'bronze'))
  end;

  if v_feature_code = 'certifications' and v_plan_code <> 'diamante' then
    raise exception 'PLAN_INELIGIBLE: Certificacoes disponiveis apenas no Plano Acacia.' using errcode = 'P0001';
  end if;

  select pe.max_limit
    into v_limit
  from public.plan_entitlements pe
  where pe.tenant_id = v_tenant_id
    and pe.plan_code = v_plan_code
    and pe.feature_code = v_feature_code
  limit 1;

  if v_limit is null then
    v_limit := case v_feature_code
      when 'gallery_images' then case v_plan_code when 'bronze' then 3 when 'prata' then 10 when 'ouro' then 20 else 40 end
      when 'services' then case v_plan_code when 'bronze' then 3 when 'prata' then 8 when 'ouro' then 15 else 30 end
      when 'benefits' then case v_plan_code when 'bronze' then 0 when 'prata' then 2 when 'ouro' then 5 else 10 end
      when 'certifications' then case v_plan_code when 'diamante' then 3 else 0 end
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
    select count(*) into v_current from public.business_benefits b where b.business_id = new.business_id;
  elsif tg_table_name = 'business_certifications' then
    select count(*) into v_current from public.business_certifications c where c.business_id = new.business_id;
  else
    v_current := 0;
  end if;

  if v_current >= v_limit then
    raise exception 'QUOTA_EXCEEDED: Cota de % atingida (%/%) para o plano %.', v_feature_code, v_current, v_limit, v_plan_code
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_quota_business_media on public.business_media;
create trigger trg_enforce_quota_business_media
  before insert on public.business_media
  for each row execute function public.enforce_business_quota_atomic();

drop trigger if exists trg_enforce_quota_business_services on public.business_services;
create trigger trg_enforce_quota_business_services
  before insert on public.business_services
  for each row execute function public.enforce_business_quota_atomic();

drop trigger if exists trg_enforce_quota_business_benefits on public.business_benefits;
create trigger trg_enforce_quota_business_benefits
  before insert on public.business_benefits
  for each row execute function public.enforce_business_quota_atomic();

drop trigger if exists trg_enforce_quota_business_certifications on public.business_certifications;
create trigger trg_enforce_quota_business_certifications
  before insert on public.business_certifications
  for each row execute function public.enforce_business_quota_atomic();

