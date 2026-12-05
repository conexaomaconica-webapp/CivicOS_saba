# Relatório Final — IMP-9: Gate Final de Segurança, Integridade e Homologação

- **Data:** 2026-12-05
- **Branch:** `feature/advertiser-smart-import`
- **Worktree:** `F:/projetos/saas-platform-smart-import`
- **Base (`main`):** `e4aaa9a` (sem commits concorrentes em `main` desde a abertura da branch)
- **Migration 271:** Aplicada pelo usuário conforme informado; arquivo histórico mantido intacto.
- **Migration 272 (candidata):** [272_smart_import_concurrency_idempotency.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/272_smart_import_concurrency_idempotency.sql) (não aplicada remotamente).
- **Recomendação de Produção:** **NO-GO até aplicação da migration `272` e validação em staging com Supabase Auth + Storage reais.** (Para liberação imediata controlada após `272`, `ADVERTISER_SMART_IMPORT_ENABLED=false` por padrão; `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED` independente).

---

## 1. Diagnóstico e Correções Realizadas (IMP-9)

| Área | Lacuna Identificada | Correção Aplicada | Evidência |
| :--- | :--- | :--- | :--- |
| **Parser Excel (§2)** | Uso de `xlsx@0.18.5` (`CVE-2023-30533`, `CVE-2024-22363`) | Substituição integral em [smart-import-excel.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/smart-import-excel.ts) por leitor/gerador OOXML + CSV nativo sem dependências externas vulneráveis; proteção anti-ZIP-bomb (`<=1MB`, `<=64` entradas, `<=50:1`, streaming byte cap); bloqueio de `.xls`, macros, XXE, links externos e fórmulas `<f>`; preservação de zeros iniciais; flag isolada `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED`. | `test/smart-import-imp5.test.tsx` (8/8) |
| **Concorrência & Cotas (§3)** | Checagem prévia em leitura (risco TOCTOU entre sessões/upload manual) | Trigger atômica `enforce_business_quota_atomic()` com `pg_advisory_xact_lock` em `business_media`, `business_services`, `business_benefits` e `business_certifications` na migration `272`. | `test/smart-import-imp9-postgres.test.tsx` (PGlite real) |
| **Idempotência (§4)** | Histórico gravado apenas ao final do lote | Tabela `business_import_operations` (`UNIQUE (tenant_id, business_id, idempotency_key)`) + [smart-import-idempotency.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/smart-import-idempotency.ts) registrando intenção (`pending`) antes do efeito externo e permitindo reuso do mesmo arquivo em categorias distintas. | `test/smart-import-imp9-postgres.test.tsx` |
| **Storage & Limpeza (§5)** | Risco de objeto órfão se upload concluir e gravação no banco falhar | Limpeza compensatória `cleanupNewlyUploadedStorageObject(upRes.url)` removendo **exclusivamente** o objeto recém-criado em `business-assets`, preservando URLs anteriores. | `test/smart-import-imp9-postgres.test.tsx` |
| **RLS & Rollback (§6-7)** | `has_platform_admin_access()` sem filtro de `tenant_id` para `admin` local; rollback destrutivo | Função `has_smart_import_admin_access(tenant_id)` diferenciando perfis globais de `admin` com escopo de tenant; rollback não-destrutivo em [272_smart_import_concurrency_idempotency.rollback.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/rollbacks/272_smart_import_concurrency_idempotency.rollback.sql) preservando `business_import_jobs`. | `test/smart-import-imp9-postgres.test.tsx` |
| **Benefícios (§8)** | Regra simplificada (`description \|\| discount`) | Exigência de `publishNow=true`, `description.trim().length >= 10` e `(discountPercentage > 0 \|\| externalUrl)`; incompletos permanecem em rascunho (`is_active: false`). | `test/smart-import-imp4.test.tsx` & `imp9-postgres` |
| **Dados & SEO (§9)** | Falha parcial entre detalhes e SEO sem sinalização granular | `partialSuccess: true` e `updatedFields` exatos retornados em [smart-import-details-service.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/smart-import-details-service.ts). | `test/smart-import-imp5.test.tsx` |
| **Feature Flag Vercel (§10)** | IMP-8 afirmava desligamento instantâneo via env var sem redeploy | Plano corrigido: alteração de env var na Vercel exige **redeploy** (ou rollback instantâneo para deployment anterior seguro). | [IMP-8-relatorio-pre-publicacao.md](file:///F:/projetos/saas-platform-smart-import/docs/importacao/IMP-8-relatorio-pre-publicacao.md) |

---

## 2. Matriz de Testes Executados

| Suite / Comando | Resultado | Escopo & Observações |
| :--- | :--- | :--- |
| `pnpm --filter web typecheck` | **0 erros** (exit 0) | Tipagem completa Next.js / TypeScript |
| `eslint src/lib/import src/app/actions/smart-import.ts src/components/admin/import src/app/visual-lab/smart-import` | **0 erros, 0 avisos** (exit 0) | Lint estrito `@typescript-eslint` |
| `vitest run` (`imp1`–`imp6`, `imp9-postgres`, `business-certifications`) | **8 arquivos, 42/42 aprovados** (exit 0) | Inclui PostgreSQL real (`PGlite`) para concorrência, RLS e rollback |
| `pnpm --filter mobile typecheck` | **0 erros** (exit 0) | Paridade mobile preservada |
| `pnpm --filter mobile test` | **18 arquivos, 83/83 aprovados** (exit 0) | Zero regressão no app Capacitor |
| `pnpm --filter web build` | **Sucesso** (exit 0) | Compilação de produção completa (13 projetos workspace + Next 15.5.20) |
| Playwright visual (`/visual-lab/smart-import`) | **Bloqueado no ambiente local** | `next dev` / `next start` sem `.env.local` e sem Supabase local ativo atingiu timeout no `webServer` (documentado como bloqueio de infraestrutura local). |

---

## 3. Bloqueios e Riscos Residuais Documentados

1. **Supabase Storage & Auth reais em ambiente local:** Sem container Docker/Supabase local ativo com credenciais de teste neste worktree, os testes de Storage compensatório e RLS foram comprovados respectivamente com mocks tipados do cliente Storage e PostgreSQL real em memória (`PGlite`). Recomenda-se smoke test em **Staging** após aplicar a migration `272`.
2. **Escopo da Feature Flag:** `ADVERTISER_SMART_IMPORT_ENABLED` e `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED` são flags globais de ambiente (não por `business_id`). Para restringir a um único anunciante em piloto, usar controle operacional da equipe admin ou adicionar allowlist por `business_id` antes da ativação ampla.
3. **Módulo legado `/admin/lojas/importar`:** Mantém `xlsx@0.18.5` exclusivamente fora do fluxo de anunciantes para não introduzir regressão; substituição futura recomendada em frente própria.

---

## 4. Plano de Publicação Revisado (Ordem Obrigatória)

1. Revisar diff consolidado entre `main` (`e4aaa9a`) e `feature/advertiser-smart-import`.
2. Executar CI completo em ambiente de staging após autorização humana de merge.
3. Confirmar Project Ref do Supabase alvo e aplicar a migration aditiva `272_smart_import_concurrency_idempotency.sql`.
4. Realizar deploy em produção com `ADVERTISER_SMART_IMPORT_ENABLED=false` e `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false`.
5. Executar smoke tests do **cadastro manual** no Prontuário 360 (criação, edição, upload de mídia, serviços, benefícios, certificações, SEO).
6. Ativar `ADVERTISER_SMART_IMPORT_ENABLED=true` (com **redeploy** explícito na Vercel) mantendo `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false` inicialmente ou habilitando após validação em anunciante piloto.
7. **Rollback operacional seguro:** Reverter para o deployment anterior seguro na Vercel (efeito imediato) ou alterar `ADVERTISER_SMART_IMPORT_ENABLED=false` + redeploy; em banco, usar [272_smart_import_concurrency_idempotency.rollback.sql](file:///F:/projetos/saas-platform-smart-import/supabase/migrations/rollbacks/272_smart_import_concurrency_idempotency.rollback.sql) sem apagar histórico.

