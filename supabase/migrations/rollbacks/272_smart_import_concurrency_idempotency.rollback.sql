-- Rollback não-destrutivo para migration 272 (preserva histórico em business_import_jobs e business_import_items)
drop trigger if exists trg_enforce_quota_business_media on public.business_media;
drop trigger if exists trg_enforce_quota_business_services on public.business_services;
drop trigger if exists trg_enforce_quota_business_benefits on public.business_benefits;
drop trigger if exists trg_enforce_quota_business_certifications on public.business_certifications;
drop function if exists public.enforce_business_quota_atomic();

-- Políticas RLS restauradas para has_platform_admin_access() sem apagar registros de histórico
drop policy if exists "Scoped admins manage business_import_jobs" on public.business_import_jobs;
drop policy if exists "Scoped admins manage business_import_items" on public.business_import_items;
drop policy if exists "Scoped admins manage business_import_operations" on public.business_import_operations;
drop function if exists public.has_smart_import_admin_access(uuid);

