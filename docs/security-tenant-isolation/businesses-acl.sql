-- Somente leitura. NULLIF evita expandir ACL vazia (SQLSTATE 22023).
SELECT r.rolname AS papel,a.attname AS coluna,
       has_table_privilege(r.oid,c.oid,'UPDATE') AS update_tabela_efetivo,
       has_column_privilege(r.oid,c.oid,a.attnum,'UPDATE') AS update_coluna_efetivo,
       coalesce(origens.grants,'[]'::jsonb) AS origens_do_update
FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid
CROSS JOIN pg_roles r
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object(
    'escopo',g.escopo,
    'beneficiario',CASE WHEN g.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(g.grantee) END,
    'origem',CASE WHEN g.grantee=0 THEN 'PUBLIC' WHEN g.grantee=r.oid THEN 'direto' ELSE 'herdado' END
  )) AS grants
  FROM (
    SELECT 'tabela' AS escopo,x.* FROM aclexplode(nullif(coalesce(c.relacl,acldefault('r',c.relowner)),'{}'::aclitem[])) x
    UNION ALL
    SELECT 'coluna',x.* FROM aclexplode(nullif(a.attacl,'{}'::aclitem[])) x
  ) g
  WHERE g.privilege_type='UPDATE'
    AND CASE WHEN g.grantee=0 OR g.grantee=r.oid THEN true ELSE pg_has_role(r.oid,g.grantee,'USAGE') END
) origens ON true
WHERE c.oid='public.businesses'::regclass
  AND r.rolname IN ('anon','authenticated','service_role')
  AND a.attnum>0 AND NOT a.attisdropped
  AND a.attname IN ('tenant_id','owner_id','plan_tier','plan_code','commercial_status','publication_status','is_active')
ORDER BY papel,coluna;
