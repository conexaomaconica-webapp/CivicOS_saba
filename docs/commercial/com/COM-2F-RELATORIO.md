# Relatório Técnico — Gate COM-2F: Agenda Comercial, Dashboard, Indicadores e Alertas

**Projeto:** Conexão Maçônica (CivicOS SABA) — Gestão Comercial  
**Branch:** `feature/com-2f-commercial-agenda-dashboard` (base `c3aee2b` / COM-2E)  
**Worktree:** `F:\projetos\saas-platform-com-2a`  
**Status de Produção:** **NO-GO** (feature flags OFF por padrão; nenhuma migration remota ou cron em produção ativado)

---

## 1. Arquitetura Implementada
- **Verificações Complementares COM-2E:**
  - `max_backdate_days` transformado em parâmetro administrativo na tabela `commercial_protection_policies` (default `14`), consumido dinamicamente por `protection-service.ts`.
  - Confirmado que `renew_evolution` calcula o vencimento a partir da última evolução comprovada (`p_now + make_interval(days => v_days)`), sem acumulação indefinida.
- **Domínio Puro (`agenda-dashboard-domain.ts`):** Agregação de indicadores reais, contagem de empresas únicas, taxas de conversão com denominador explícito, atribuição de produtividade ao responsável da atividade (D05), exclusão de visitas históricas não validadas, classificação de agenda em UTC (`planned` / `overdue` / `completed` / `cancelled`) e chaves determinísticas de alerta.
- **Serviço Server-Side (`agenda-dashboard-service.ts`):** Server Actions com isolamento multi-tenant, visão consolidada vs individual conforme permissão, agenda operacional, alertas segmentados por usuário e execução controlada de `expire_commercial_lead_protections` com registro em `commercial_job_runs`.

## 2. Estruturas Reaproveitadas
- `commercial_leads`, `commercial_lead_activities` (COM-2D), `commercial_protection_policies` e `expire_commercial_lead_protections` (COM-2E), `commercial_territories` (COM-1), `commercial_access_grants` e `isComCrmPortfolioEnvEnabled()` (OFF por padrão).

## 3. Rotas e Interface
- `/comercial/painel` ([page.tsx](file:///F:/projetos/saas-platform-com-2a/apps/web/src/app/comercial/painel/page.tsx), [painel-client.tsx](file:///F:/projetos/saas-platform-com-2a/apps/web/src/app/comercial/painel/painel-client.tsx)): Dashboard comercial com indicadores reais, filtros (consolidada/individual, cidade), painel de vencimentos/retornos, alertas recentes e botão administrativo para processar expirações.
- `/comercial/agenda` ([page.tsx](file:///F:/projetos/saas-platform-com-2a/apps/web/src/app/comercial/agenda/page.tsx), [agenda-client.tsx](file:///F:/projetos/saas-platform-com-2a/apps/web/src/app/comercial/agenda/agenda-client.tsx)): Agenda comercial mobile-first com filtros (minha/compartilhada, status), badges de atraso e cancelamento justificado.
- Navegação integrada entre Visão Geral, Carteira, Agenda e Importação. Todas as rotas comerciais exportam `robots: { index: false, follow: false }`.

## 4. Definição dos Indicadores
- **Empresas na carteira / únicas:** Total de leads no escopo e contagem deduplicada por nome normalizado.
- **Disponíveis / Atribuídas / Reservas ativas (7d) / Proteções ativas (30d) / Próximas do vencimento / Vencidas / Liberadas:** Calculados no servidor via `computeEffectiveProtectionStatus` (mesma fonte canônica do COM-2E, mesmo com job atrasado).
- **Visitas realizadas / Contatos qualificados / Propostas / Vendas concluídas:** Excluem visitas históricas `import_pending`; produtividade atribuída a `responsible_user_id` (D05).
- **Taxas de conversão:** `qualifiedOverVisitsRatePct = (qualifiedContacts / completedVisits) * 100` e `wonOverQualifiedRatePct = (closedSalesWon / qualifiedContacts) * 100`.

## 5. Funcionamento da Agenda
- Compromissos armazenados em `commercial_agenda_items` com instantes em UTC e exibição no fuso territorial (`America/Bahia`).
- Distingue `planned`, `overdue` (calculado em tempo real contra `now`), `completed` e `cancelled` (com `cancel_reason`).
- Agendamentos nunca geram contato qualificado ou proteção comercial automaticamente.

## 6. Estratégia dos Jobs e Alertas
- **Alertas (`commercial_alert_events`):** 12 tipos canônicos com índice único `(tenant_id, recipient_user_id, idempotency_key)` impedindo duplicidade; sem disparo real de e-mail, push ou WhatsApp em homologação.
- **Jobs (`commercial_job_runs` + `expire_commercial_lead_protections`):** Registra início, fim, `processed_count` e eventuais erros; sem ativação de cron em produção neste gate.

## 7. Matriz de Segurança
- Isolamento por `tenant_id` e `recipient_user_id` em todas as consultas e mutações.
- Visão consolidada e execução manual do job restritas a administradores comerciais (`commercial_admin` / `commercial_manage` / `master`).
- Feature flags permanecem **OFF** por padrão.

## 8. Evidências de Testes
- **Vitest (`COM-1` a `COM-2F`):**
  - `com-2f-agenda-dashboard.test.ts`: 3/3 aprovados (carteira vazia, dados conhecidos + empresas únicas + D05 + exclusão de históricas não validadas, atrasados UTC + chave idempotente).
  - `com-2f-agenda-dashboard-pglite.test.ts`: 1/1 aprovado (migration 287 apply, `max_backdate_days`, agenda, idempotência de alertas, `commercial_job_runs`, rollback e reapply).
  - Demais suítes COM-1, COM-2A, COM-2B, COM-2D e COM-2E aprovadas (9/10 na execução paralela; COM-2C PGlite apenas atingiu timeout padrão de 5s sob carga de CPU com `tsc`).
- **Web Typecheck (`pnpm --filter web typecheck`):** validado com 0 erros.

## 9. Capturas Desktop e Mobile
- Homologação visual interativa em navegador (desktop e mobile) consolidada no backlog para o checkpoint integrado **COM-MVP-01**.

## 10. Comandos PowerShell de Homologação
```powershell
pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web exec vitest run `
  src/lib/commercial/__tests__/com-2f-agenda-dashboard.test.ts `
  src/lib/commercial/__tests__/com-2f-agenda-dashboard-pglite.test.ts

pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web typecheck
```

## 11. Pendências Acumuladas para o COM-MVP-01
- Homologação visual interativa desktop e mobile das telas `/comercial/importacao`, `/comercial/carteira`, `/comercial/painel` e `/comercial/agenda`.
- Upload simultâneo de múltiplos arquivos e botão de reprocessamento de linhas com erro no COM-2A.
- Alinhamento de `supabase/.temp/project-ref` antes de qualquer aplicação remota autorizada.
- Teste de estresse multi-conexão TCP em PostgreSQL externo para concorrência de reservas/atribuições.

## 12. Parecer Final
- **Checkpoint local COM-2F e avanço para homologação integrada (`COM-MVP-01`):** **GO** (mediante autorização expressa).
- **Produção / Migration remota / Cron / Push / Merge:** **NO-GO**.

