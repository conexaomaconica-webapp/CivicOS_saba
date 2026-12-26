# COM-MVP-01 — Relatório de Homologação Integrada

**Projeto:** Conexão Maçônica (CivicOS SABA) — Gestão Comercial  
**Branch:** `feature/com-mvp-01-homologation` (base `2a1e3df`)  
**Worktree:** `F:\projetos\saas-platform-com-2a`  
**Status de Produção:** **NO-GO** (aguardando autorização de Preview / Publicação)

---

## 1. Ancestralidade dos Checkpoints Validada
Todos os 7 checkpoints anteriores foram confirmados como ancestrais diretos de `HEAD`:
- COM-1 / COM-1.1: `1f5a045` (`ancestor=True`)
- COM-2A: `a5ee9e2` (`ancestor=True`)
- COM-2B: `8ec83f4` (`ancestor=True`)
- COM-2C: `6d5f82c` (`ancestor=True`)
- COM-2D: `e79b3b8` (`ancestor=True`)
- COM-2E: `c3aee2b` (`ancestor=True`)
- COM-2F: `2a1e3df` (`ancestor=True`)

## 2. Arquitetura Consolidada (COM-1 a COM-2F)
- **Migrations Incrementais (`282` a `288`):**
  - `282`: Fundação territorial (`commercial_territories`, `commercial_territory_memberships`, `can_log_for_other_partner`).
  - `283`: Importação comercial (`commercial_import_batches`, `commercial_import_rows`).
  - `284`: Atribuições atômicas (`execute_commercial_lead_assignment`, `commercial_lead_assignments_log`).
  - `285`: Atividades comerciais D05 e validação histórica (`commercial_lead_activities` aditivo, trigger anti-exclusão).
  - `286`: Reserva 7d, proteção 30d, renovação única por atividade, prorrogação sem autoaprovação, expiração automática e D06 (`policy_approved_at = NULL`).
  - `287`: Agenda comercial, alertas idempotentes, jobs (`commercial_job_runs`) e parâmetro `max_backdate_days`.
  - `288`: **Hardening COM-MVP-01** — `ENABLE ROW LEVEL SECURITY` nas 6 tabelas criadas em 286/287 e `REVOKE ALL FROM PUBLIC` + `GRANT EXECUTE TO service_role` nas funções `SECURITY DEFINER` da 286.
- **Rotas Comerciais (`noindex`, Feature Flag OFF por padrão):**
  - `/comercial/painel` (Dashboard & Indicadores reais)
  - `/comercial/carteira` (Carteira compartilhada, Tabela/Kanban, Atribuições COM-2C, Atividades COM-2D, Proteções COM-2E)
  - `/comercial/importacao` (Importador XLSX/CSV com seleção de abas, mapeamento manual, prévia e idempotência)
  - `/comercial/agenda` (Agenda operacional mobile-first)
  - Navegação integrada em `apps/web/src/app/comercial/layout.tsx` (exibida apenas quando `isComCrmPortfolioEnvEnabled()` estiver ativa).

## 3. Auditoria Integrada e Correções Aplicadas no COM-MVP-01
1. **RLS e Grants em 286/287 (Crítico — Corrigido):** Identificado na auditoria que as 6 novas tabelas de 286/287 estavam sem `ENABLE ROW LEVEL SECURITY` e as 2 RPCs `SECURITY DEFINER` da 286 sem `REVOKE FROM PUBLIC`. Resolvido com a migration aditiva `288_com_mvp_01_rls_grants_hardening.sql` e validado em PGlite.
2. **Navegação Comercial Unificada (Corrigido):** Links para Painel CRM, Carteira, Agenda e Importação integrados ao `CommercialLayout` sob feature flag.
3. **Homologação Ponta a Ponta (3 Sócios Fictícios):** Validado o fluxo completo em `com-mvp-01-e2e-pglite.test.ts` (reserva 7d → atividade sem resposta bloqueada → visita qualificada D05 → proteção 30d → renovação por proposta → expiração automática → retomada por outro sócio preservando histórico → dashboard atribuindo produtividade ao responsável).

## 4. Preparação do Primeiro Acesso (Sem Hardcode de Nomes/IDs)
Para habilitar o CRM aos 3 sócios em momento futuro autorizado:
1. Criar território sede da região em `commercial_territories` (vinculado ao `tenant_id` oficial).
2. Conceder `commercial_admin` ou `commercial_manage` em `commercial_access_grants` e vínculo ativo em `commercial_territory_memberships` com `can_log_for_other_partner = true` para os usuários dos sócios.
3. Ativar em ordem controlada: `FEATURE_COMMERCIAL_MODULE_ENABLED=true`, `FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED=true`, `FEATURE_COM_CRM_PORTFOLIO_ENABLED=true`.
4. Manter `policy_approved_at = NULL` até aprovação formal da política comercial (D06) e manter cron de produção desligado até validação final em Preview.
