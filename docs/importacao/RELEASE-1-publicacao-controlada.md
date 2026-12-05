# Relatório — RELEASE-1: Publicação Controlada da Central de Importação Inteligente

- **Data:** 2026-12-05
- **Branch Exclusiva:** `feature/advertiser-smart-import` (worktree `F:/projetos/saas-platform-smart-import`)
- **Estado Inicial / Atual da `main` e `origin/main`:** `e4aaa9a` (sem commits concorrentes)
- **Checkpoint Remoto Enviado:** `origin/feature/advertiser-smart-import` (`2c46771` -> `df72dd6` -> correção CI lint incremental)
- **URL para Abertura do Pull Request:** https://github.com/conexaomaconica-webapp/CivicOS_saba/pull/new/feature/advertiser-smart-import

---

## 0. Correção de Falha do CI Remoto (`Lint Incremental`)

- **Causa raiz (falha em 28s):** O script `pnpm lint` (`scripts/lint-incremental.mjs`) executa ESLint estrito sobre **todos os arquivos alterados em relação a `origin/main` (`e4aaa9a`)**. A edição anterior em `apps/web/src/app/admin/empresas/[id]/company-360-client.tsx` (7.052 linhas) expôs 112 erros legados preexistentes nesse arquivo, além de 2 variáveis `_err` não utilizadas em `apps/web/src/app/admin/empresas/[id]/page.tsx`.
- **Correção aplicada (sem relaxar nenhum gate):**
  - Restaurado `apps/web/src/app/admin/empresas/[id]/company-360-client.tsx` exatamente ao estado de `origin/main` (`diff = 0`, preservação absoluta do cadastro manual).
  - Extraído o ponto de entrada para [SmartImportEntryBar.tsx](file:///F:/projetos/saas-platform-smart-import/apps/web/src/components/admin/import/SmartImportEntryBar.tsx), renderizado em [page.tsx](file:///F:/projetos/saas-platform-smart-import/apps/web/src/app/admin/empresas/%5Bid%5D/page.tsx) apenas quando `smartImportEnabled = true`.
  - Removidos os 2 `_err` não utilizados em `page.tsx`.
- **Resultado local após correção:** `pnpm lint` (`lint-incremental.mjs` nos 25 arquivos modificados) **aprovado com 0 erros e 0 warnings**; `pnpm typecheck` **16/16 tasks aprovadas**.
- **Nota sobre `pnpm test` completo do monorepo:** todas as 8 suítes do importador/certificações e todas as 18 suítes Mobile passaram; 18 suítes pré-existentes não relacionadas em `@saas/web` (ex.: `public-shell-architecture.test.ts`, `update-password-page.test.tsx`) já falham no baseline `e4aaa9a`.

---

## 1. Gates Executados e Resultados

| Gate | Descrição | Status | Observações |
| :--- | :--- | :--- | :--- |
| **1–2** | Ambiente e compatibilidade com `271`, `272`, `273` | **APROVADO** | Migrations aplicadas manualmente pelo responsável preservadas intactas. |
| **3** | Revisão pré-integração (`origin/main` vs branch) | **APROVADO** | `origin/main` permanece em `e4aaa9a`; zero conflitos; zero credenciais versionadas. |
| **4** | Verificação das feature flags padrão | **APROVADO** | `ADVERTISER_SMART_IMPORT_ENABLED=false` e `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false` por padrão (ausência equivale a desativado). |
| **5** | Proteção fail-closed do piloto (`2c46771`) | **APROVADO** | `isSmartImportAllowedForPilot` bloqueia por padrão se `PILOT_BUSINESS_IDS` e `PILOT_USER_IDS` estiverem vazias (a menos que `ADVERTISER_SMART_IMPORT_SCOPE=all`). |
| **6** | Laboratório visual (`/visual-lab/smart-import`) | **APROVADO** | Retorna `notFound()` (404) sempre que `NODE_ENV === 'production'`. |
| **7** | Testes e Build antes da publicação | **APROVADO** | `web typecheck` (0), `eslint` (0), Vitest Web (8 arquivos, 43/43), `mobile typecheck` (0), `mobile test` (18 arquivos, 83/83), `pnpm --filter web build` (exit 0). |
| **8** | Push remoto da branch exclusiva | **CONCLUÍDO** | Branch publicada em `origin/feature/advertiser-smart-import`. |
| **8–10** | Abertura/Merge do PR no GitHub, CI remoto, Deploy Vercel e Smoke tests em produção | **BLOQUEADO POR CREDENCIAIS LOCAIS** | `gh` CLI não autenticado localmente (`gh auth login` pendente) e `vercel` CLI ausente para confirmar env vars/deployment remoto. |

---

## 2. Estado das Feature Flags & Segurança do Piloto

- **Produção Inicial (RELEASE-1):**
  - `ADVERTISER_SMART_IMPORT_ENABLED=false` (ou ausente)
  - `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false` (ou ausente)
- **Comportamento Fail-Closed do Piloto (`smart-import-config.ts`):**
  - Listas vazias (`ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS` e `ADVERTISER_SMART_IMPORT_PILOT_USER_IDS`) resultam em **bloqueio total** (`false`), impedindo liberação acidental para todos os anunciantes caso a flag global seja ligada sem allowlist.
  - Liberação ampla futura exigirá `ADVERTISER_SMART_IMPORT_SCOPE=all` explicitamente.

---

## 3. Ações Pendentes para Conclusão do Deploy RELEASE-1 (Autorização Humana)

1. Abrir e revisar o Pull Request em:  
   `https://github.com/conexaomaconica-webapp/CivicOS_saba/pull/new/feature/advertiser-smart-import`
2. Aguardar checks de CI no GitHub e realizar o merge controlado na `main`.
3. Confirmar no painel da **Vercel (Production)** que `ADVERTISER_SMART_IMPORT_ENABLED` e `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED` estão ausentes ou definidas como `false`.
4. Após o deploy automático na Vercel, registrar o ID do deployment anterior (para rollback) e executar os **smoke tests não destrutivos** no ambiente publicado:
   - Guia público, Portal do Anunciante e Prontuário 360 acessíveis;
   - Cadastro manual e edição de mídia/serviços/benefícios/certificações preservados;
   - Botão *Importação inteligente* ausente e `/visual-lab/smart-import` retornando 404.

---

## 4. Estratégia de Rollback & Recomendação para RELEASE-2

- **Rollback operacional:** reverter na Vercel para o deployment anterior seguro (efeito imediato). **Não** executar rollback automático das migrations `271`, `272` ou `273`.
- **Recomendação para RELEASE-2 (Piloto Controlado):** **GO condicional** após conclusão dos smoke tests pós-deploy (item 3), com `ADVERTISER_SMART_IMPORT_ENABLED=true`, `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false`, e `ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS` / `ADVERTISER_SMART_IMPORT_PILOT_USER_IDS` preenchidos com 1 anunciante e 1 administrador expressamente autorizados.

