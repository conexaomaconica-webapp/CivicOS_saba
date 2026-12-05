-- Candidate migration for IMP-6 (Central de Importação Inteligente)
-- NOT APPLIED REMOTELY: only for local validation and future controlled rollout.

create table if not exists public.business_import_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_id uuid,
  import_mode text not null default 'complementary'
    check (import_mode in ('complementary', 'replace_selected')),
  status text not null default 'completed'
    check (status in ('running', 'completed', 'partial', 'failed', 'cancelled')),
  total_items integer not null default 0,
  imported_count integer not null default 0,
  skipped_count integer not null default 0,
  failed_count integer not null default 0,
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_business_import_jobs_tenant_biz
  on public.business_import_jobs (tenant_id, business_id, created_at desc);

create table if not exists public.business_import_items (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.business_import_jobs(id) on delete cascade,
  tenant_id uuid not null,
  business_id uuid not null references public.businesses(id) on delete cascade,
  category text not null,
  relative_path text not null,
  file_name text not null,
  file_sha256 text,
  action_taken text not null
    check (action_taken in ('imported', 'skipped', 'failed', 'cancelled', 'indeterminate')),
  message text,
  created_at timestamptz not null default now()
);

create index if not exists idx_business_import_items_job
  on public.business_import_items (job_id);

create index if not exists idx_business_import_items_sha
  on public.business_import_items (tenant_id, business_id, file_sha256);

alter table public.business_import_jobs enable row level security;
alter table public.business_import_items enable row level security;

drop policy if exists "Platform admins manage business_import_jobs" on public.business_import_jobs;
create policy "Platform admins manage business_import_jobs"
  on public.business_import_jobs
  for all
  using (public.has_platform_admin_access())
  with check (public.has_platform_admin_access());

drop policy if exists "Platform admins manage business_import_items" on public.business_import_items;
create policy "Platform admins manage business_import_items"
  on public.business_import_items
  for all
  using (public.has_platform_admin_access())
  with check (public.has_platform_admin_access());

