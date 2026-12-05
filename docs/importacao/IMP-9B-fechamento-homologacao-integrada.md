# Relatório Final — IMP-9B: Revisão Pós-Migration e Homologação Final

- **Data:** 2026-12-05
- **Branch:** `feature/advertiser-smart-import`
- **Worktree:** `F:/projetos/saas-platform-smart-import`
- **Commit base (`main`):** `e4aaa9a` (sem alterações concorrentes em `main`)
- **Estado de Publicação de Código:** Código mantido exclusivamente na branch local `feature/advertiser-smart-import` (**sem merge, push ou deploy**).

---

## 1. Estado Real das Migrations

| Migration | Responsável pela Aplicação | Estado no Supabase | Observações |
| :--- | :--- | :--- | :--- |
| [271_business_import_jobs.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/271_business_import_jobs.sql) | Aplicada manualmente pelo responsável | Aplicada (confirmar via script SQL) | Arquivo histórico preservado intacto. |
| [272_smart_import_concurrency_idempotency.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/272_smart_import_concurrency_idempotency.sql) | Aplicada manualmente pelo responsável | Aplicada (confirmar via script SQL) | Arquivo histórico preservado intacto; auditoria identificou 3 divergências contra `044` e `plans-service.ts`. |
| [273_fix_smart_import_quota_alignment.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/273_fix_smart_import_quota_alignment.sql) | Criada pelo agente (não aplicada remotamente) | **Pendente de autorização** | Migration corretiva aditiva; validada em PostgreSQL real (`PGlite`). |

---

## 2. Diagnóstico Pós-Migration 272 e Riscos Identificados

A auditoria comparativa entre `272_smart_import_concurrency_idempotency.sql`, a Migration `044_media_storage_and_plan_entitlements.sql` e `apps/web/src/lib/billing/plans-service.ts` identificou **3 divergências estruturais** em `public.enforce_business_quota_atomic()`:

1. **Divergência nos `feature_code`s de `plan_entitlements`:**
   - A `272` consultava `'gallery_images'`, `'services'` e `'benefits'`, enquanto a base canônica utiliza **`'gallery_photos_limit'`**, **`'services_limit'`** e **`'benefits_limit'`**.
   - **Impacto:** O `SELECT` em `plan_entitlements` retornava `NULL` e caía nos fallbacks hardcoded da `272`, ignorando customizações administrativas em `/admin/planos`.
2. **Normalização de `plan_code` para Plano Acácia (`'ouro'` vs `'diamante'`):**
   - Na arquitetura canônica (`toEntitlementPlanCode`), `ouro`, `gold`, `acacia`, `acácia` e `ouro_founder` normalizam para `'ouro'`.
   - Na `272`, `'acacia'` era mapeado para `'diamante'` e `business_certifications` exigia `v_plan_code = 'diamante'`.
   - **Impacto:** Empresas do Plano Acácia cujo `plan_tier` ou `plans.code` esteja gravado como `'ouro'` podem receber `PLAN_INELIGIBLE` ao tentar cadastrar certificação manualmente.
3. **Benefícios em rascunho (`is_active = false`):**
   - Na Migration `044` (linha 174), benefícios inativos/rascunhos não consomem `benefits_limit`.
   - Na `272`, `business_benefits` contava todos os registros e bloqueava inserts com `is_active = false` em planos com `benefits_limit = 0` (Bronze/Esquadro).

> **Avaliação de operações não afetadas pela `272`:** Como os triggers da `272` são `BEFORE INSERT`, operações de `UPDATE` (edição manual), `DELETE` (exclusão), empresas com registros já acima da cota vigente que apenas editam/desativam itens, e inserções de `cover` (`display_order = 0`) ou `video` em `business_media` permanecem preservadas.

---

## 3. Correção Preparada (Migration Aditiva 273)

- [273_fix_smart_import_quota_alignment.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/273_fix_smart_import_quota_alignment.sql): redefine `public.enforce_business_quota_atomic()` (sem alterar `271` ou `272`) para:
  - Usar `'gallery_photos_limit'`, `'services_limit'`, `'benefits_limit'` e `'certifications_limit'`.
  - Normalizar `'ouro' | 'gold' | 'acacia' | 'acácia' | 'ouro_founder' | 'diamante'` -> `'ouro'` (elegível a certificações).
  - Ignorar verificação de cota em `business_benefits` quando `COALESCE(new.is_active, false) = false` e contabilizar apenas benefícios ativos (`coalesce(b.is_active, true) = true`).
  - Manter `pg_advisory_xact_lock` compartilhado entre cadastro manual e importação inteligente.
- Rollback não-destrutivo: [273_fix_smart_import_quota_alignment.rollback.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/rollbacks/273_fix_smart_import_quota_alignment.rollback.sql).

---

## 4. Script SQL Exclusivamente de Leitura para Auditoria no Supabase Oficial

Disponibilizado em [imp9b-auditoria-diagnostico-pos-272.sql](file:///F:/projetos/saas-platform-smart-import/docs/importacao/sql/imp9b-auditoria-diagnostico-pos-272.sql) para execução manual pelo responsável no SQL Editor do Supabase oficial:
- Confirma `current_database()`, existência de `business_import_jobs`, `business_import_items` e `business_import_operations`.
- Lista funções, triggers nas 4 tabelas compartilhadas, constraints, índices, políticas RLS, grants, locks ativos (`pg_stat_activity`) e empresas com contagem atual por recurso.

---

## 5. Resultados de Testes & Pendências de Infraestrutura

- `pnpm --filter web typecheck`: **0 erros**
- `eslint` (`src/lib/import`, `src/app/actions/smart-import.ts`, `src/components/admin/import`, `src/app/visual-lab/smart-import`): **0 erros e 0 avisos**
- Vitest Web (`imp1`–`imp6`, `imp9-postgres` com `271`+`272`+`273` em `PGlite` real, `business-certifications`): **8 arquivos, 42/42 testes aprovados**
  - Inclui provas concorrentes (`Promise.allSettled`), idempotência persistente (`UNIQUE`), RLS multi-tenant com `SET LOCAL ROLE` e `request.jwt.claim.sub`, preservação de rascunhos (`is_active = false`), `UPDATE`/`DELETE` com cota cheia, e limpeza compensatória de Storage.
- `pnpm --filter mobile typecheck`: **0 erros**
- `pnpm --filter mobile test`: **18 arquivos, 83/83 testes aprovados**
- **Pendências de infraestrutura local:** sem Docker/Supabase local e `.env.local` neste worktree, testes de escrita direta em Supabase Auth + Storage reais e captura Playwright autenticada no Prontuário 360 permanecem pendentes para validação em ambiente **Staging**.

---

## 6. Recomendação Final GO / NO-GO

- **Aplicação da migration corretiva aditiva `273` no Supabase:** **GO recomendado** (corrige imediatamente os 3 desvios da `272` no cadastro manual sem remover histórico nem alterar `271`/`272`).
- **Publicação do código e ativação de `ADVERTISER_SMART_IMPORT_ENABLED` em produção:** **NO-GO** até:
  1. Execução do script de leitura [imp9b-auditoria-diagnostico-pos-272.sql](file:///F:/projetos/saas-platform-smart-import/docs/importacao/sql/imp9b-auditoria-diagnostico-pos-272.sql) e aplicação da migration `273`.
  2. Smoke test do cadastro manual em Staging/Produção.
  3. Manter inicialmente **`ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false`** mesmo quando `ADVERTISER_SMART_IMPORT_ENABLED` vier a ser habilitada para mídias, serviços, benefícios e certificações.
