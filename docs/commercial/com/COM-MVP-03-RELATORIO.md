# COM-MVP-03 — Relatório de Homologação sem Nova Infraestrutura e Plano de Publicação Controlada

**Projeto:** Conexão Maçônica (CivicOS SABA) — Gestão Comercial  
**Branch:** `feature/com-mvp-03-homologation` (base `b12f343`)  
**Worktree:** `F:\projetos\saas-platform-com-2a`  
**Diretriz:** **Sem** criação de novo projeto Supabase e **sem** Docker local — utilizando exclusivamente a infraestrutura já existente (GitHub Actions + Vercel + Supabase oficial).

---

## 1. Concorrência PostgreSQL Real via GitHub Actions (Sem Docker e Sem Novo Supabase)
- Criado o workflow [com-pg-concurrency.yml](file:///F:/projetos/saas-platform-com-2a/.github/workflows/com-pg-concurrency.yml) seguindo o padrão existente em `.github/workflows/` (`gate-views-concurrency.yml`).
- Utiliza `services: postgres:16` efêmero e 100% isolado do Supabase de produção para rodar `scripts/com-mvp-02-pg-concurrency.mjs` com **2 conexões TCP independentes**.
- Acionável via `pull_request` ou `workflow_dispatch` assim que o push for autorizado.

## 2. Fechamento Funcional na Interface
- **Painel de Aprovação/Rejeição de Prorrogações (`/comercial/painel`):** conectado em [page.tsx](file:///F:/projetos/saas-platform-com-2a/apps/web/src/app/comercial/painel/page.tsx) e [painel-client.tsx](file:///F:/projetos/saas-platform-com-2a/apps/web/src/app/comercial/painel/painel-client.tsx) às Server Actions `listPendingProtectionExtensionsAction` e `reviewProtectionExtensionAction` (com bloqueio server-side de autoaprovação).
- **Fluxo completo na UI:** `/comercial/importacao`, `/comercial/carteira` (COM-2B/2C/2D/2E), `/comercial/painel` (indicadores, alertas, job manual e aprovação de prorrogações) e `/comercial/agenda`.

## 3. Validação Técnica Local
- **Web Typecheck (`pnpm --filter web typecheck`):** validado sem erros.
- **Mobile Typecheck (`@saas/shared build` + `mobile typecheck`):** 0 erros.
- **Suíte Comercial Vitest (`COM-1` a `COM-MVP-01`):** 11/11 arquivos, 28/28 testes aprovados.
- **Política Comercial:** todas as novas regras financeiras, comissões, remuneração de expansão e transição histórica D06 (`policy_approved_at = NULL`) permanecem **desativadas**.

## 4. Plano de Publicação Controlada (Usando Apenas Supabase e Vercel Existentes)
1. **Autorização de Push & PR:** fazer push da branch `feature/com-mvp-03-homologation` e abrir PR para `main`.
2. **Validação Automática no GitHub Actions:** executar automaticamente `com-pg-concurrency.yml` (PostgreSQL 16 TCP efêmero) + CI padrão antes de qualquer merge.
3. **Conferência Somente Leitura + Backup no Supabase Oficial:**
   - Confirmar Project Ref oficial (`AGENTS.md` §6) e listar migrations já aplicadas.
   - Gerar backup/snapshot completo antes de aplicar as migrations `282 → 288` (aditivas e retrocompatíveis).
4. **Dark Launch na Vercel (Feature Flags OFF):**
   - Fazer merge na `main` com `FEATURE_COMMERCIAL_MODULE_ENABLED=false`, `FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED=false`, `FEATURE_COM_CRM_PORTFOLIO_ENABLED=false` (zero impacto nos usuários atuais).
5. **Configuração dos 3 Sócios & Ativação Gradual:**
   - Cadastrar território sede em `commercial_territories` e vínculos em `commercial_territory_memberships` (`can_log_for_other_partner = true`) + `commercial_access_grants`.
   - Ativar as 3 feature flags na Vercel e executar smoke tests nas 4 rotas `/comercial/*`.
6. **Rollback Seguro (Sem Perda de Dados):**
   - Desligar as feature flags (`false`) remove o acesso imediatamente preservando 100% das tabelas e históricos. Nunca rodar `*.rollback.sql` destrutivos em produção após início da operação.

## 5. Evidências Reais do GitHub Actions e Vercel Preview (PR #8)
- **PR de Homologação (Draft):** `https://github.com/conexaomaconica-webapp/CivicOS_saba/pull/8`
- **SHA Validado no Workflow:** `df2b378` (`feature/com-mvp-03-homologation`)
- **Workflow PostgreSQL 16 TCP Real:** `https://github.com/conexaomaconica-webapp/CivicOS_saba/actions/runs/52040245925` — **SUCCESS (10/10 cenários PASS)**
- **Vercel Preview Build:** `https://vercel.com/saas-platform1/saas-platform/jxNvuCNubHo8SheXZ6NAbee6bzCa` — **PASS** (`Deployment has completed`, feature flags **OFF**)

| # | Cenário TCP (2 Sessões Independentes PG 16) | Resultado |
| :--- | :--- | :---: |
| 1 | `1_concurrent_claim` (2 usuários assumindo mesma empresa) | **PASS** |
| 2 | `2_concurrent_reserve` (reservas simultâneas 7d) | **PASS** |
| 3 | `3_transfer_during_protection` (transferência durante proteção) | **PASS** |
| 4 | `4_concurrent_renew_vs_expire` (expiração concorrente c/ renovação) | **PASS** |
| 5 | `5_idempotency_replay` (idempotência de atribuição) | **PASS** |
| 6 | `6_self_approval_blocked` (bloqueio de autoaprovação) | **PASS** |
| 7 | `7_third_party_extension_approval` (aprovação por terceiro) | **PASS** |
| 8 | `8_contract_state_preserved` (proteção de contratos ativos) | **PASS** |
| 9 | `9_cross_tenant_isolation` (isolamento multi-tenant) | **PASS** |
| 10 | `10_concurrent_expiration_jobs` (jobs simultâneos `SKIP LOCKED`) | **PASS** |

## 6. Parecer Final
- **Integração com a `main` (Dark Launch com feature flags OFF):** **GO** (aguardando sua autorização expressa para merge).
- **Aplicação de Migrations Remotas (`282 → 288`) e Ativação em Produção:** **NO-GO** até sua autorização expressa após backup no Supabase oficial.

