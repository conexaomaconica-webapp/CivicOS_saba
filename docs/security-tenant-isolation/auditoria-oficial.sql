-- Somente leitura. Metadados e totais, sem registros reais dos logs.
WITH alvo(oid) AS (
  VALUES ('public.admin_audit_logs'::regclass), ('public.roles'::regclass),
         ('public.user_roles'::regclass), ('public.tenant_members'::regclass)
)
SELECT c.oid::regclass AS tabela, r.rolname AS proprietario,
       c.relrowsecurity AS rls, c.relforcerowsecurity AS rls_forcada,
       c.relacl, p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check
FROM alvo a JOIN pg_catalog.pg_class c ON c.oid=a.oid
JOIN pg_catalog.pg_roles r ON r.oid=c.relowner
LEFT JOIN pg_catalog.pg_policies p ON p.schemaname='public' AND p.tablename=c.relname
ORDER BY tabela, p.policyname;

WITH tabelas(nome) AS (
  VALUES ('public.admin_audit_logs'), ('public.roles'), ('public.user_roles'), ('public.tenant_members')
), papeis(nome) AS (VALUES ('anon'), ('authenticated'), ('service_role'))
SELECT t.nome AS tabela,r.nome AS papel,pr.rolbypassrls,
       has_table_privilege(r.nome,t.nome,'SELECT') AS le,
       has_table_privilege(r.nome,t.nome,'INSERT') AS insere,
       has_table_privilege(r.nome,t.nome,'UPDATE') AS atualiza,
       has_table_privilege(r.nome,t.nome,'DELETE') AS exclui
FROM tabelas t CROSS JOIN papeis r JOIN pg_catalog.pg_roles pr ON pr.rolname=r.nome
ORDER BY tabela,papel;

SELECT c.oid::regclass AS tabela,a.attname AS coluna,
       pg_catalog.format_type(a.atttypid,a.atttypmod) AS tipo,a.attnotnull AS obrigatoria,
       pg_catalog.pg_get_expr(d.adbin,d.adrelid) AS valor_padrao, a.attacl
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid
LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
WHERE c.oid IN ('public.roles'::regclass,'public.user_roles'::regclass,'public.tenant_members'::regclass)
  AND a.attnum>0 AND NOT a.attisdropped
ORDER BY tabela,a.attnum;

SELECT c.conrelid::regclass AS tabela,c.conname,c.convalidated,pg_get_constraintdef(c.oid) AS definicao
FROM pg_catalog.pg_constraint c
WHERE c.conrelid IN ('public.roles'::regclass,'public.user_roles'::regclass,'public.tenant_members'::regclass)
ORDER BY tabela,c.conname;

SELECT count(*) FILTER (WHERE r.id IS NULL) AS papel_ausente,
       count(*) FILTER (WHERE r.tenant_id IS NOT NULL AND r.tenant_id IS DISTINCT FROM ur.tenant_id)
         AS tenant_divergente,
       count(*) FILTER (WHERE r.tenant_id IS NOT NULL AND r.is_global) AS papel_local_marcado_global
FROM public.user_roles ur LEFT JOIN public.roles r ON r.id=ur.role_id;

SELECT t.tgrelid::regclass AS tabela,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) AS gatilho,
       pg_get_functiondef(t.tgfoid) AS funcao
FROM pg_catalog.pg_trigger t
WHERE t.tgrelid IN ('public.roles'::regclass,'public.user_roles'::regclass,'public.tenant_members'::regclass)
  AND NOT t.tgisinternal
ORDER BY tabela,t.tgname;

SELECT p.oid::regprocedure AS assinatura, r.rolname AS proprietario,
       p.prosecdef, p.proconfig, p.proacl,
       has_function_privilege('anon',p.oid,'EXECUTE') AS anon_executa,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_executa,
       pg_get_functiondef(p.oid) AS definicao
FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
WHERE p.oid IN (to_regprocedure('public.has_global_platform_role(text)'),
                to_regprocedure('public.has_platform_admin_access()'),
                to_regprocedure('public.has_tenant_admin_access(uuid)'))
ORDER BY p.oid::regprocedure::text;

SELECT schemaname,tablename,policyname,roles,cmd,qual,with_check
FROM pg_policies
WHERE coalesce(qual,'') ILIKE '%has_tenant_admin_access%'
   OR coalesce(with_check,'') ILIKE '%has_tenant_admin_access%'
ORDER BY schemaname,tablename,policyname;

SELECT p.oid::regprocedure AS rotina, p.prosecdef, p.proconfig,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_executa
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.prokind IN ('f','p')
  AND p.prosrc ILIKE '%has_tenant_admin_access%'
ORDER BY p.oid::regprocedure::text;
