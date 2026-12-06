-- ============================================================================
-- IMP-9B: Script SQL EXCLUSIVAMENTE DE LEITURA para Verificação Pós-Migration 273
-- Protegido por transação READ ONLY. Executar após eventual aplicação manual da 273.
-- ============================================================================

begin read only;

-- 1. Confirmar banco e definição atual da função corrigida
select current_database() as db_name, current_user as db_user, now() as checked_at;

select p.proname,
       pg_get_userbyid(p.proowner) as owner_name,
       p.prosecdef as security_definer,
       p.proconfig as function_config,
       pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'enforce_business_quota_atomic';

-- 2. Confirmar triggers instaladas nas 4 tabelas compartilhadas
select event_object_table as table_name,
       trigger_name,
       action_timing,
       event_manipulation,
       action_statement
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table in ('business_media', 'business_services', 'business_benefits', 'business_certifications')
order by event_object_table, trigger_name;

-- 3. Confirmar políticas RLS das tabelas de histórico e idempotência
select tablename, policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('business_import_jobs', 'business_import_items', 'business_import_operations')
order by tablename, policyname;

-- 4. Integridade quantitativa das estruturas de histórico e idempotência
select 'business_import_jobs' as table_name, count(*) as total_rows from public.business_import_jobs
union all
select 'business_import_items', count(*) from public.business_import_items
union all
select 'business_import_operations', count(*) from public.business_import_operations;

commit;

