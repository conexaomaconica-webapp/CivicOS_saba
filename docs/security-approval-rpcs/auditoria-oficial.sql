-- Somente leitura. Nenhuma RPC de aplicação é executada.
WITH alvo(nome) AS (VALUES
  ('public.get_admin_approval_dossier_360(uuid)'),
  ('public.admin_finalize_business_approval(uuid)'),
  ('public.get_admin_approval_dossier_360(uuid,uuid,uuid)'),
  ('public.admin_finalize_business_approval(uuid,uuid,uuid)')
)
SELECT a.nome, p.oid IS NOT NULL AS existe, r.rolname AS proprietario,
       p.prosecdef, p.proconfig, p.proacl,
       has_function_privilege('anon',p.oid,'EXECUTE') AS anon_executa,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_executa,
       has_function_privilege('service_role',p.oid,'EXECUTE') AS service_role_executa,
       md5(pg_get_functiondef(p.oid)) AS definicao_md5
FROM alvo a LEFT JOIN pg_proc p ON p.oid=to_regprocedure(a.nome)
LEFT JOIN pg_roles r ON r.oid=p.proowner ORDER BY a.nome;

SELECT c.relname AS tabela, a.attname AS coluna, format_type(a.atttypid,a.atttypmod) AS tipo
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
WHERE n.nspname='public' AND c.relname IN (
  'profiles','tenant_members','roles','user_roles','businesses','masonic_affiliations',
  'business_masonic_links','contracts','contract_acceptances','contract_snapshots',
  'subscriptions','business_recognitions','plan_entitlements','admin_audit_logs'
) ORDER BY tabela,a.attnum;
