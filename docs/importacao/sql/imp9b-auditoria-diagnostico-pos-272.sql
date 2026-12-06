-- ============================================================================
-- IMP-9B: Script SQL EXCLUSIVAMENTE DE LEITURA para Auditoria Pós-Migration 271/272
-- Protegido por transação READ ONLY (nenhuma operação de escrita é permitida).
-- ============================================================================

begin read only;

-- 1. Confirmar ambiente / database atual
select current_database() as db_name, current_user as db_user, now() as checked_at;

-- 2. Verificar existência das tabelas do módulo de importação
select table_schema, table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in ('business_import_jobs', 'business_import_items', 'business_import_operations')
order by table_name;

-- 3. Verificar funções instaladas (272)
select n.nspname as schema_name,
       p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer,
       pg_get_userbyid(p.proowner) as owner_name
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'has_platform_admin_access',
    'has_smart_import_admin_access',
    'enforce_business_quota_atomic'
  )
order by p.proname;

-- 4. Verificar triggers instaladas nas tabelas compartilhadas
select event_object_table as table_name,
       trigger_name,
       action_timing,
       event_manipulation,
       action_statement
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table in ('business_media', 'business_services', 'business_benefits', 'business_certifications')
order by event_object_table, trigger_name;

-- 5. Verificar constraints e índices das tabelas de importação
select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in ('business_import_jobs', 'business_import_items', 'business_import_operations')
order by tablename, indexname;

select conrelid::regclass as table_name, conname, contype, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid in (
  'public.business_import_jobs'::regclass,
  'public.business_import_items'::regclass,
  'public.business_import_operations'::regclass
)
order by table_name, conname;

-- 6. Verificar políticas RLS e grants
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('business_import_jobs', 'business_import_items', 'business_import_operations')
order by tablename, policyname;

select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('business_import_jobs', 'business_import_items', 'business_import_operations')
order by table_name, grantee, privilege_type;

-- 7. Verificar feature_codes e plan_codes reais em plan_entitlements
select plan_code, feature_code, count(*) as rows_count, min(max_limit) as min_limit, max(max_limit) as max_limit
from public.plan_entitlements
group by plan_code, feature_code
order by plan_code, feature_code;

-- 8. Diagnóstico de locks prolongados / bloqueios ativos no momento
select pid, state, wait_event_type, wait_event, now() - query_start as duration, left(query, 120) as query_preview
from pg_stat_activity
where datname = current_database()
  and state <> 'idle'
order by duration desc
limit 20;

-- 9. Diagnóstico de empresas com registros atuais acima do limite (somente leitura)
select b.id as business_id,
       b.name,
       b.plan_tier,
       (select count(*) from public.business_media m where m.business_id = b.id and m.media_type = 'image' and coalesce(m.display_order, 0) > 0) as gallery_count,
       (select count(*) from public.business_services s where s.business_id = b.id) as services_count,
       (select count(*) from public.business_benefits ben where ben.business_id = b.id and coalesce(ben.is_active, true) = true) as active_benefits_count,
       (select count(*) from public.business_certifications c where c.business_id = b.id) as certifications_count
from public.businesses b
order by b.created_at desc
limit 50;

commit;
