# Relatório de Implementação — IMP-6: Atualização Controlada, Idempotência e Histórico

- **Data:** 2026-12-05
- **Branch:** `feature/advertiser-smart-import`
- **Worktree:** `F:/projetos/saas-platform-smart-import`
- **Status:** Concluída localmente (Produção: NO-GO)

## 1. Entregas Realizadas

1. **Migration Candidata & Rollback (NÃO aplicada remotamente):**
   - [271_business_import_jobs.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/271_business_import_jobs.sql): criação das tabelas `public.business_import_jobs` e `public.business_import_items` com índices por `(tenant_id, business_id, created_at desc)` e `(tenant_id, business_id, file_sha256)`, além de RLS habilitado restrito a `public.has_platform_admin_access()`.
   - [271_business_import_jobs.rollback.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/rollbacks/271_business_import_jobs.rollback.sql): rollback completo (`drop table if exists ... cascade`).
2. **Serviço de Histórico com Fallback Seguro (`apps/web/src/lib/import/smart-import-history-service.ts`):**
   - `recordSmartImportJob` e `listSmartImportJobs`: registram e listam lotes importados com isolamento multi-tenant (`tenant_id` + `business_id`). Caso a migration `271` ainda não esteja aplicada no banco local, operam em fallback seguro sem quebrar a importação.
3. **Server Actions (`apps/web/src/app/actions/smart-import.ts`):**
   - Adicionadas `recordAdminSmartImportJobAction` e `listAdminSmartImportJobsAction`.
4. **Modos de Atualização, Comparativo e Histórico (`apps/web/src/components/admin/import/SmartImportModal.tsx`):**
   - Seletor entre **Complementar (padrão)** e **Substituição controlada** (habilita substituição explícita de Logo/Capa apenas para o lote selecionado).
   - Painel **Comparar com cadastro atual** exibindo lado a lado os dados/quantitativos atuais no Prontuário e os novos itens selecionados na pasta.
   - Painel **Histórico de importações** carregado sob demanda com registro não-bloqueante ao término da execução.

## 2. Validação Executada

- `pnpm --filter web typecheck` (`tsc --noEmit`): **0 erros**
- `eslint src/lib/import src/app/actions/smart-import.ts src/components/admin/import`: **0 erros e 0 avisos**
- `vitest run test/smart-import-imp1.test.tsx test/smart-import-imp2.test.tsx test/smart-import-imp3.test.tsx test/smart-import-imp4.test.tsx test/smart-import-imp5.test.tsx test/smart-import-imp6.test.tsx test/business-certifications.test.tsx`: **7 arquivos, 33/33 testes aprovados**
