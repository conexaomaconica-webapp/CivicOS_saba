# Relatório de Pré-Publicação — IMP-8

- **Data:** 2026-12-05
- **Branch:** `feature/advertiser-smart-import`
- **Worktree:** `F:/projetos/saas-platform-smart-import`
- **Status Atual de Produção:** **NO-GO** (aguardando autorização expressa do responsável)

## 1. Checklist de Pré-Publicação

- [x] Código isolado integralmente na branch `feature/advertiser-smart-import` (sem alterações em `main`).
- [x] Feature flag `ADVERTISER_SMART_IMPORT_ENABLED` desativada por padrão.
- [x] Migration candidata `271_business_import_jobs.sql` e rollback `271_business_import_jobs.rollback.sql` revisados e testados em estrutura/RLS.
- [x] Zero regressão em Web (`tsc --noEmit`, `eslint`, `vitest`, `next build`) e Mobile (`tsc --noEmit`, `vitest`, `vite build`).
- [ ] Aprovação humana para merge na `main` (pendente).
- [ ] Aplicação controlada da migration `271` no Supabase oficial mediante confirmação de Project Ref (pendente).
- [ ] Ativação gradual da variável `ADVERTISER_SMART_IMPORT_ENABLED=true` após deploy validado (pendente).

## 2. Plano de Rollout Controlado (Quando Autorizado)

1. Revisar diff entre `e4aaa9a` (`main`) e `feature/advertiser-smart-import`.
2. Realizar merge controlado para `main` e validar build/CI.
3. Confirmar Project Ref do Supabase oficial e aplicar [271_business_import_jobs.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/271_business_import_jobs.sql).
4. Manter `ADVERTISER_SMART_IMPORT_ENABLED=false` inicialmente; validar rota/admin e então habilitar `ADVERTISER_SMART_IMPORT_ENABLED=true` para teste piloto em 1 anunciante.
5. **Plano de Rollback Imediato:**
   - Definir `ADVERTISER_SMART_IMPORT_ENABLED=false` no ambiente (desativa instantaneamente o módulo sem deploy).
   - Se necessário remover tabelas de histórico, executar [271_business_import_jobs.rollback.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/rollbacks/271_business_import_jobs.rollback.sql).
