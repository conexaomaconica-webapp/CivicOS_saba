# COM-2C — Relatório de Homologação (Atribuições, Distribuição e Transferências Comerciais)

**Data:** 25/12/2026  
**Worktree / Branch:** `F:\projetos\saas-platform-com-2a` • `feature/com-2c-commercial-assignments` (base `8ec83f4`, checkpoints COM-1 `1f5a045`, COM-2A `a5ee9e2` e COM-2B `8ec83f4` preservados)  
**Restrições respeitadas:** Sem push, sem merge, sem deploy, sem migration remota, sem subagentes, produção permanece NO-GO.

---

## 1. Arquitetura e Controle de Concorrência
- **Migration aditiva `284_com_commercial_assignments.sql` + rollback `284_com_commercial_assignments.rollback.sql`:**
  - Colunas aditivas em `commercial_leads`: `assignment_version` (optimistic locking), `previous_representative_id`, `closing_representative_id`, `collaborator_user_ids`.
  - Tabela append-only `commercial_lead_assignment_events` com RLS estrito, `batch_correlation_id` e `UNIQUE (tenant_id, idempotency_key)`.
  - Função SQL atômica `public.execute_commercial_lead_assignment(...)` (`SECURITY DEFINER`, `SET search_path = ''`):
    - Executa `SELECT ... FROM public.commercial_leads ... FOR UPDATE` (lock real de linha).
    - Valida `idempotency_key` (replay idempotente sem duplicação).
    - Valida `p_expected_version` (`ASSIGNMENT_VERSION_CONFLICT` em alteração concorrente).
    - Impede `claim` duplicado (`LEAD_ALREADY_ASSIGNED`).
    - Bloqueia reatribuição em leads com `status IN ('contract_sent', 'awaiting_payment', 'won')` (`LEAD_CONTRACT_LOCKED`).
    - **NUNCA** cria reserva 7d, proteção 30d ou comissão automática (exclusivo COM-2E).
- **Serviço server-side `assignments-service.ts`:** protegido por `isComCrmPortfolioEnvEnabled()` (OFF por padrão), validação de representante destino ativo no mesmo tenant, suporte a atribuição individual, em massa com relatório item a item (`batchCorrelationId`) e devolução à carteira.

## 2. Arquivos Criados
- `supabase/migrations/284_com_commercial_assignments.sql`
- `supabase/migrations/rollbacks/284_com_commercial_assignments.rollback.sql`
- `apps/web/src/lib/commercial/assignments-service.ts`
- `apps/web/src/lib/commercial/__tests__/com-2c-commercial-assignments-pglite.test.ts`
- `docs/commercial/com/COM-2C-RELATORIO.md`

## 3. Comandos PowerShell para Validação Local
```powershell
pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web exec vitest run src/lib/commercial/__tests__/com-2c-commercial-assignments-pglite.test.ts src/lib/commercial/__tests__/com-2b-commercial-portfolio.test.ts src/lib/commercial/__tests__/com-2a-commercial-import.test.ts src/lib/commercial/__tests__/com-1-territorial-foundation.test.ts
pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web typecheck
```

## 4. Pendências Registradas no Backlog do Primeiro Release
- Controles de seleção múltipla e modal de transferência em massa integrados visualmente na tela `/comercial/carteira` (a camada transacional server-side já está pronta e validada).
- Mantidas no backlog: upload simultâneo de múltiplos arquivos (COM-2A), botão de reprocessamento de falhas (COM-2A), homologação visual desktop/mobile e alinhamento de `supabase/.temp/project-ref`.

## 5. Parecer Final
- **Checkpoint local (`feature/com-2c-commercial-assignments`):** **GO**.
- **Iniciar Gate `COM-2D` (Registro operacional de visitas + registro em nome de outro sócio D05):** **GO CONDICIONADO** à autorização expressa de Eduardo.
- **Produção / Migration remota / Política financeira nova:** permanecem **NO-GO**.

