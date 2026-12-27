# COM-MVP-04 — Relatório Técnico de Hardening Final RLS e Grants

**Base:** `main` em `bca7886` (merge COM-MVP-03 `2563ef7`)  
**Migration Corretiva:** `supabase/migrations/289_com_mvp_04_rls_grants_final_hardening.sql`  
**Rollback Seguro:** `supabase/migrations/rollbacks/289_com_mvp_04_rls_grants_final_hardening.rollback.sql`  
**Status em Produção:** **Aguardando autorização expressa para aplicação do SQL corretivo**

---

## 1. Diagnóstico das Divergências (P0 e P1)

### P0-1: Funções `SECURITY DEFINER` com `EXECUTE` para `anon` e `authenticated`
- **Causa raiz:** Os `ALTER DEFAULT PRIVILEGES` do Supabase concedem `EXECUTE` diretamente aos papéis `anon` e `authenticated` (além de `PUBLIC`). Revogar apenas `PUBLIC` não remove grants diretos já atribuídos a `anon` e `authenticated`.
- **Correção (`289`):** `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated` + `GRANT EXECUTE ... TO service_role` nas 3 RPCs de mutação:
  - `public.execute_commercial_lead_assignment`
  - `public.execute_commercial_lead_protection`
  - `public.expire_commercial_lead_protections`
- **Verificação:** Todas as 3 funções são chamadas exclusivamente via `createServiceRoleClient()` nas Server Actions (`assignments-service.ts`, `protection-service.ts`, `agenda-dashboard-service.ts`), com `SET search_path = pg_catalog, public`.

### P0-2: Política RLS incorreta em `public.commercial_import_rows`
- **Causa raiz:** Na migration `283_com_commercial_import.sql` (linha 129), `AND b.tenant_id = tenant_id` dentro da subquery `FROM public.commercial_import_batches b` foi resolvido pelo PostgreSQL no escopo interno `b`, gerando a tautologia `b.tenant_id = b.tenant_id`.
- **Correção (`289`):** Recriada a policy `"Import rows readable by authorized batch viewer"` (restrita `TO authenticated`) com qualificação explícita:
  `b.id = commercial_import_rows.batch_id AND b.tenant_id = commercial_import_rows.tenant_id`.

### P1-1: Tabelas com RLS sem políticas explícitas (Default-Deny)
- `commercial_protection_policies`, `commercial_protection_events`, `commercial_protection_extensions`, `commercial_agenda_items`, `commercial_job_runs`:
- **Parecer:** Todas são acessadas exclusivamente server-side via `service_role` após validação de autenticação/tenant/permissão. Manter **default-deny** (RLS habilitado sem policies permissivas) é a postura mais segura.

### P1-2: Funções auxiliares territoriais
- `is_active_commercial_territory_member` e `is_commercial_territory_central_admin`:
- Usadas em policies RLS legítimas (`282`, `283`, `284`). Revogado `EXECUTE` de `PUBLIC` e `anon`, preservando `authenticated` e `service_role`.

---

## 2. Consultas SQL de Conferência Pós-Aplicação (Somente Leitura)
```sql
-- 1. Conferir privilégios efetivos (deve retornar false para anon/authenticated nas 3 RPCs de mutação)
SELECT
  p.proname,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'execute_commercial_lead_assignment',
    'execute_commercial_lead_protection',
    'expire_commercial_lead_protections',
    'is_active_commercial_territory_member',
    'is_commercial_territory_central_admin'
  )
ORDER BY p.proname;

-- 2. Conferir qualificação da policy de commercial_import_rows
SELECT policyname, roles, qual
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'commercial_import_rows';
```

## 3. Parecer Final
- **Aplicação da Migration `289` em Produção (SQL corretivo aditivo, sem impacto destrutivo):** **GO** (aguardando autorização expressa).

