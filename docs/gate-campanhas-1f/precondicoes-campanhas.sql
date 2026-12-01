-- Gate Campanhas. Executar como a role de implantação no projeto rwvztwsjcjljphqttiws.
-- As consultas retornam apenas catálogo e permissões, sem linhas comerciais.
WITH objetos(nome) AS (
  VALUES ('public.businesses'), ('public.commercial_campaigns'),
    ('public.commercial_campaign_exceptions'), ('public.business_commercial_terms'),
    ('public.business_recognitions'), ('public.commercial_leads'),
    ('public.admin_audit_logs'), ('auth.users')
)
SELECT current_user AS executor, o.nome, c.oid IS NOT NULL AS existe,
       c.relrowsecurity AS rls, c.relforcerowsecurity AS rls_forcada,
       pg_catalog.has_table_privilege(current_user, c.oid, 'SELECT') AS executor_le,
       pg_catalog.has_table_privilege(current_user, c.oid, 'INSERT') AS executor_insere,
       pg_catalog.has_table_privilege(current_user, c.oid, 'UPDATE') AS executor_atualiza,
       pg_catalog.has_table_privilege('service_role', c.oid, 'SELECT') AS service_role_le
FROM objetos o
LEFT JOIN pg_catalog.pg_class c ON c.oid = pg_catalog.to_regclass(o.nome)
ORDER BY o.nome;

SELECT c.conrelid::pg_catalog.regclass::text AS tabela, c.conname, c.convalidated,
       pg_catalog.pg_get_constraintdef(c.oid) AS definicao
FROM pg_catalog.pg_constraint c
WHERE c.conrelid IN (
  pg_catalog.to_regclass('public.commercial_campaigns'),
  pg_catalog.to_regclass('public.commercial_campaign_exceptions'),
  pg_catalog.to_regclass('public.business_commercial_terms'),
  pg_catalog.to_regclass('public.business_recognitions')
)
ORDER BY tabela, c.conname;

SELECT n.nspname AS schema, p.proname, p.prosecdef,
       pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_executa,
       pg_catalog.md5(pg_catalog.pg_get_functiondef(p.oid)) AS definicao_md5
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'consume_commercial_campaign_slot', 'finalize_pedra_campaign_signup',
    'pedra_campaign_cutover_ready', 'set_pedra_campaign_status',
    'audit_pedra_campaign_exception'
  )
ORDER BY p.proname;
