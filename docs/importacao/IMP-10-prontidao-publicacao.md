# Relatório Final — IMP-10: Prontidão para Publicação (Central de Importação Inteligente)

- **Data:** 2026-12-05
- **Branch Exclusiva:** `feature/advertiser-smart-import`
- **Worktree Isolado:** `F:/projetos/saas-platform-smart-import`
- **Commit Base (`main`):** `e4aaa9a` (sem alterações concorrentes em `main`)
- **Checkpoints Relevantes:** `70a8519` (`IMP-9B`), `dc749a1` (`273` hardening + scripts READ ONLY)

---

## 1. Estado Real das Migrations (Aplicadas Manualmente pelo Responsável)

| Migration | Responsável | Status Confirmado |
| :--- | :--- | :--- |
| [271_business_import_jobs.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/271_business_import_jobs.sql) | Aplicada manualmente pelo responsável | Confirmada (`business_import_jobs`, `business_import_items`, 0 registros) |
| [272_smart_import_concurrency_idempotency.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/272_smart_import_concurrency_idempotency.sql) | Aplicada manualmente pelo responsável | Confirmada (`business_import_operations`, 0 registros) |
| [273_fix_smart_import_quota_alignment.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/273_fix_smart_import_quota_alignment.sql) | Aplicada manualmente pelo responsável | Confirmada via `pg_get_functiondef` (`gallery_photos_limit`, `acacia` → `'ouro'`, rascunhos `is_active = false`) |

> **Regra obrigatória:** Não reaplicar, editar ou excluir as migrations `271`, `272` ou `273`.

---

## 2. O Que Está Pronto vs O Que Ainda Depende de Homologação

### Pronto e Comprovado Localmente
- **Preservação integral do cadastro manual:** formulários manuais em `company-360-client.tsx` intactos; proteção por feature flag (`ADVERTISER_SMART_IMPORT_ENABLED=false` e `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false` por padrão).
- **Proteção do ambiente de laboratório:** `/visual-lab/smart-import` bloqueado explicitamente quando `process.env.NODE_ENV === 'production'` (além de `noindex` e feature flag).
- **Restrição efetiva para piloto no servidor:** `isSmartImportAllowedForPilot({ businessId, userId })` em [smart-import-config.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/smart-import-config.ts) e [smart-import-server-validation.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/smart-import-server-validation.ts) via `ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS` e `ADVERTISER_SMART_IMPORT_PILOT_USER_IDS`.
- **Segurança do parser Excel/CSV:** substituição de `xlsx@0.18.5` por leitor/gerador OOXML + CSV nativo endurecido (mantendo `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false` na publicação inicial).
- **Qualidade de código:** `web typecheck` (0 erros), `eslint` (0 erros/avisos nos módulos do importador), Vitest Web (8 arquivos, 43/43 aprovados incluindo `PGlite`), `mobile typecheck` (0 erros), `mobile test` (18 arquivos, 83/83 aprovados) e `next build` (exit 0).

### O Que Depende de Homologação / Bloqueios Locais
- **Supabase Auth + Storage reais & Playwright autenticado no Prontuário 360:** não executados neste worktree por ausência de instância Docker/Supabase local e `.env.local` (concorrência validada via `PGlite` em processo único e Storage validado via mocks tipados).
- **Validação operacional do primeiro anunciante piloto:** a ser executada após deploy em ambiente com Storage e Auth reais, com `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false`.

---

## 3. Plano de Publicação Definitivo (12 Etapas)

1. **Checkpoint remoto:** `git push` da branch `feature/advertiser-smart-import` mediante autorização humana.
2. **Revisão de código:** PR / diff consolidado contra `main` (`e4aaa9a`).
3. **Integração com a `main`:** merge controlado após aprovação.
4. **CI:** aguardar pipeline verde (`typecheck`, `lint`, `vitest`, `build`).
5. **Deploy na Vercel com ambas as flags desativadas:** `ADVERTISER_SMART_IMPORT_ENABLED=false` e `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false` (as migrations `271`, `272` e `273` já constam aplicadas no banco).
6. **Smoke tests do cadastro manual:** validar criação/edição manual, mídias, serviços, benefícios e certificações no Prontuário 360.
7. **Ativação controlada da importação inteligente (Piloto):** configurar `ADVERTISER_SMART_IMPORT_ENABLED=true`, `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false`, `ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS=<uuid_piloto>` e `ADVERTISER_SMART_IMPORT_PILOT_USER_IDS=<uuid_admin>`, seguido de **redeploy** na Vercel.
8. **Validação do primeiro anunciante:** importar Logomarca, Capa, Galeria, Serviços, Benefícios e Certificações.
9. **Conferência do histórico de importações:** verificar registros em `business_import_jobs`, `business_import_items` e `business_import_operations`.
10. **Conferência dos registros e objetos no Storage:** validar ausência de arquivos órfãos em `business-assets`.
11. **Liberação progressiva:** remover/ampliar `ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS` mediante novo deploy; manter Excel desativado até sua homologação dedicada.
12. **Rollback operacional seguro:** reverter para o deployment anterior seguro na Vercel (imediato) ou definir `ADVERTISER_SMART_IMPORT_ENABLED=false` + redeploy; em banco, utilizar exclusivamente [273_fix_smart_import_quota_alignment.rollback.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/rollbacks/273_fix_smart_import_quota_alignment.rollback.sql) sem apagar histórico.

---

## 4. Recomendação Definitiva

- **Publicação do código na `main` / produção com as flags desativadas (`ENABLED=false`, `EXCEL_ENABLED=false`):** **GO técnico** (zero impacto no cadastro manual; rota de laboratório bloqueada em `NODE_ENV=production`).
- **Ativação do piloto controlado (`ENABLED=true` + `PILOT_BUSINESS_IDS`/`PILOT_USER_IDS`, `EXCEL_ENABLED=false`):** **GO condicional** à execução dos smoke tests do cadastro manual (etapa 6) e conferência do primeiro anunciante com Storage/Auth reais (etapas 8–10).
- **Ativação ampla ou da importação Excel (`EXCEL_ENABLED=true`):** **NO-GO** até conclusão da etapa piloto e homologação específica do fluxo Excel.

