# Relatório de Pré-Publicação — IMP-8

- **Data:** 2026-12-05
- **Branch:** `feature/advertiser-smart-import`
- **Worktree:** `F:/projetos/saas-platform-smart-import`
- **Status Atual de Produção:** **NO-GO** (aguardando autorização expressa do responsável)

## 1. Checklist de Pré-Publicação

- [x] Código isolado integralmente na branch `feature/advertiser-smart-import` (sem alterações em `main`).
- [x] Feature flags `ADVERTISER_SMART_IMPORT_ENABLED` e `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED` desativadas por padrão.
- [x] Migration `271_business_import_jobs.sql` aplicada pelo usuário; migration candidata `272_smart_import_concurrency_idempotency.sql` e rollback não-destrutivo `272_smart_import_concurrency_idempotency.rollback.sql` validados em PostgreSQL real (`PGlite`).
- [x] Zero regressão em Web (`tsc --noEmit`, `eslint`, `vitest` 8 arquivos / 42 testes, `next build`) e Mobile (`tsc --noEmit`, `vitest` 18 arquivos / 83 testes).
- [ ] Aprovação humana para merge na `main` (pendente).
- [ ] Aplicação controlada da migration `272` no Supabase oficial mediante confirmação de Project Ref (pendente).
- [ ] Ativação gradual via redeploy na Vercel após smoke test do cadastro manual (pendente).

## 2. Plano de Rollout Controlado (Quando Autorizado)

1. Revisar diff entre `e4aaa9a` (`main`) e `feature/advertiser-smart-import`.
2. Realizar merge controlado para `main` e validar CI.
3. Confirmar Project Ref do Supabase oficial e aplicar [272_smart_import_concurrency_idempotency.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/272_smart_import_concurrency_idempotency.sql).
4. Publicar com `ADVERTISER_SMART_IMPORT_ENABLED=false` e `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false` e validar smoke tests do cadastro manual.
5. Habilitar `ADVERTISER_SMART_IMPORT_ENABLED=true` acompanhado de **novo deploy na Vercel** (variáveis de ambiente na Vercel só entram em vigor após redeploy).
6. **Plano de Rollback Imediato:**
   - Promover/reverter para o deployment anterior seguro na Vercel (ou definir `ADVERTISER_SMART_IMPORT_ENABLED=false` + redeploy).
   - No banco, executar o rollback não-destrutivo [272_smart_import_concurrency_idempotency.rollback.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/rollbacks/272_smart_import_concurrency_idempotency.rollback.sql), preservando todo o histórico em `business_import_jobs` e `business_import_items`.

