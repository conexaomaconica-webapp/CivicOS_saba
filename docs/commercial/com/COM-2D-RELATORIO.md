# Relatório Técnico — Gate COM-2D: Registro de Visitas e Atividades Comerciais

**Projeto:** Conexão Maçônica (CivicOS SABA) — Gestão Comercial  
**Branch:** `feature/com-2d-commercial-activities` (base `6d5f82c` / COM-2C)  
**Worktree:** `F:\projetos\saas-platform-com-2a`  
**Status de Produção:** **NO-GO** (feature flags OFF por padrão; nenhuma migration remota aplicada)

---

## 1. Arquitetura Implementada
- **Reaproveitamento Canônico:** Toda a camada de atividades foi construída de forma 100% aditiva sobre a tabela existente `public.commercial_lead_activities` (criada na migration `229_commercial_leads_attributions.sql`) e sobre `public.commercial_import_rows` (`283_com_commercial_import.sql`), sem criar uma segunda estrutura de atividades.
- **Domínio Puro (`activities-domain.ts`):** Define os 8 tipos canônicos de atividade (`in_person_visit`, `phone_call`, `whatsapp`, `online_meeting`, `commercial_presentation`, `proposal_sent`, `commercial_return`, `admin_note`), os 7 resultados (`outcome`), a distinção entre prospecção efetiva e observação administrativa/tentativa sem resposta, a regra D05 (`canRegisterActivityOnBehalf`) e a validação de entrada (incluindo bloqueio de datas futuras).
- **Serviço Server-Side (`activities-service.ts`):** Server Actions com derivação estrita de `actor_user_id` via `supabase.auth.getUser()`, validação de tenant via `resolveStrictDomainTenantId`, isolamento territorial via `commercial_territory_memberships`, controle de idempotência (`idempotency_key`), correção auditada append-only (`correctCommercialActivityAction`) e validação/rejeição de visitas históricas importadas (`reviewHistoricalImportVisitAction`).

## 2. Estruturas Reutilizadas
- `public.commercial_lead_activities` (Gate 1B / Migration 229)
- `public.commercial_leads` e `public.commercial_representatives` (Gates 1A–1B)
- `public.commercial_territories` e `public.commercial_territory_memberships.can_log_for_other_partner` (COM-1 / Migration 282)
- `public.commercial_import_rows.historical_visit_status` (COM-2A / Migration 283)
- `execute_commercial_lead_assignment` e `assignments-service.ts` (COM-2C / Migration 284)
- Feature flag `isComCrmPortfolioEnvEnabled()` (OFF por padrão)

## 3. Verificações Complementares do COM-2C
- **Integração UI COM-2C:** As ações de atribuição individual, transferência, devolução à carteira compartilhada e atribuição em massa (`executeLeadAssignmentAction`, `executeBulkLeadAssignmentAction`, `listActiveCommercialAssigneesAction`) foram conectadas à interface `/comercial/carteira` (`carteira-client.tsx`).
- **Segurança & Concorrência COM-2C:** Revalidada a execução da suíte PGlite (`com-2c-commercial-assignments-pglite.test.ts`), confirmando lock transacional (`FOR UPDATE`), proteção de leads em contrato (`LEAD_CONTRACT_LOCKED`), idempotência e rollback limpo.

## 4. Arquivos Criados e Alterados
- `supabase/migrations/285_com_commercial_activities.sql` (criado)
- `supabase/migrations/rollbacks/285_com_commercial_activities.rollback.sql` (criado)
- `apps/web/src/lib/commercial/activities-domain.ts` (criado)
- `apps/web/src/lib/commercial/activities-service.ts` (criado)
- `apps/web/src/app/comercial/carteira/carteira-client.tsx` (alterado — integração COM-2C + COM-2D)
- `apps/web/src/lib/commercial/__tests__/com-2d-commercial-activities.test.ts` (criado)
- `apps/web/src/lib/commercial/__tests__/com-2d-commercial-activities-pglite.test.ts` (criado)
- `docs/commercial/com/COM-2D-RELATORIO.md` (criado)

## 5. Migrations e Rollback
- **Migration `285_com_commercial_activities.sql`:**
  - Expande a constraint `commercial_lead_activities_activity_type_check` preservando os tipos legados da migration 229.
  - Adiciona colunas opcionais para D05, qualificação, retorno, evidência, idempotência e correção auditável.
  - Cria índice único parcial `uq_commercial_lead_activities_idempotency (tenant_id, idempotency_key)`.
  - Cria trigger `trg_commercial_lead_activities_no_delete` bloqueando exclusão silenciosa (`ACTIVITY_DELETE_FORBIDDEN`).
  - Expande `commercial_import_rows.historical_visit_status` para aceitar `'validated'` e `'rejected'` + colunas de auditoria da revisão.
- **Rollback `285_com_commercial_activities.rollback.sql`:** Testado em PostgreSQL isolado (PGlite) com ciclo completo `apply -> rollback -> reapply`.

## 6. Fluxo de Registro e Validação de Visitas
1. Usuário autenticado abre a ficha da oportunidade em `/comercial/carteira`.
2. Registra nova atividade (tipo, resultado, contato qualificado, observação, próxima ação e data de retorno) com `idempotencyKey`.
3. Para registro em nome de outro sócio (D05), o servidor exige `isCentralAdmin` ou `can_log_for_other_partner = true` no vínculo territorial ativo, gravando `actor_user_id` (quem registrou) separado de `responsible_user_id` (quem realizou) e `source_origin = 'partner_on_behalf'`.
4. Para visitas históricas importadas em `pending_validation`, o usuário autorizado pode **Validar** (materializando atividade com `source_origin = 'import_validated'` e idempotência `hist_visit:<id>`) ou **Rejeitar**, sem ativar proteção retroativa (reservado ao COM-2E).

## 7. Matriz de Permissões
| Ação | Master / Admin Comercial | Sócio/Gestor c/ `can_log_for_other_partner` | Representante Comum |
| :--- | :---: | :---: | :---: |
| Registrar visita própria no território | Sim | Sim | Sim |
| Registrar visita em nome de outro sócio (D05) | Sim | Sim | Não (`FORBIDDEN_ON_BEHALF`) |
| Validar/rejeitar visita histórica importada | Sim | Sim | Sim (no território) |
| Correção auditada (append-only) | Sim | Sim | Sim |
| Excluir atividade silenciosamente | Não (bloqueado por trigger) | Não | Não |

## 8. Evidências de Segurança
- `actor_user_id` derivado exclusivamente da sessão autenticada (`supabase.auth.getUser()`).
- Isolamento cross-tenant e cross-territory verificado no servidor antes da gravação.
- Bloqueio de exclusão silenciosa no banco (`ACTIVITY_DELETE_FORBIDDEN`).
- Idempotência por `(tenant_id, idempotency_key)` impedindo duplicação em duplo clique/retry.
- Nenhuma regra de reserva (7d), proteção (30d), comissão ou ativação de anunciante disparada por visita (limite estrito com COM-2E).
- Feature flags permanecem **OFF** por padrão.

## 9. Testes Automatizados e Homologação
- **Vitest (`COM-1` a `COM-2D`):** `6 passed (6)` arquivos, `19 passed (19)` testes:
  - `com-1-territorial-foundation.test.ts` (5 testes)
  - `com-2a-commercial-import.test.ts` (3 testes)
  - `com-2b-commercial-portfolio.test.ts` (4 testes)
  - `com-2c-commercial-assignments-pglite.test.ts` (1 teste PGlite)
  - `com-2d-commercial-activities.test.ts` (5 testes)
  - `com-2d-commercial-activities-pglite.test.ts` (1 teste PGlite: apply, idempotência, no-delete trigger, validação histórica, rollback e reapply)
- **Web Typecheck (`pnpm --filter web typecheck`):** `0 erros` (`tsc --noEmit` exit code 0).

## 10. Comandos PowerShell para Validação Local
```powershell
pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web exec vitest run `
  src/lib/commercial/__tests__/com-1-territorial-foundation.test.ts `
  src/lib/commercial/__tests__/com-2a-commercial-import.test.ts `
  src/lib/commercial/__tests__/com-2b-commercial-portfolio.test.ts `
  src/lib/commercial/__tests__/com-2c-commercial-assignments-pglite.test.ts `
  src/lib/commercial/__tests__/com-2d-commercial-activities.test.ts `
  src/lib/commercial/__tests__/com-2d-commercial-activities-pglite.test.ts

pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web typecheck
```

## 11. Pendências e Limitações
- Homologação visual interativa em navegador (desktop e mobile) mantida no backlog do primeiro release operacional junto às pendências já registradas dos gates anteriores.
- Janela de proteção comercial (7d/30d), prorrogação, liberação automática e janela de contatos históricos permanecem fora de escopo (reservados ao Gate **COM-2E**).
- Agenda comercial completa e notificações permanecem reservados ao Gate **COM-2F**.

## 12. Parecer Final
- **Checkpoint local COM-2D e avanço para COM-2E:** **GO** (mediante autorização expressa).
- **Produção / Migration remota / Push / Merge:** **NO-GO**.
