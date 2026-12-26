# COM-MVP-01 — Matriz de Testes e Evidências

| # | Escopo / Teste | Ambiente | Resultado Esperado | Resultado Obtido |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `com-1-territorial-foundation.test.ts` (5 testes) | Vitest | Isolamento territorial e flags OFF por padrão | **APROVADO** |
| 2 | `com-2a-commercial-import.test.ts` (3 testes) | Vitest | Normalização, deduplicação conservadora, limites | **APROVADO** |
| 3 | `com-2b-commercial-portfolio.test.ts` (4 testes) | Vitest | Kanban, CSV injection protection, filtros | **APROVADO** |
| 4 | `com-2c-commercial-assignments-pglite.test.ts` | PGlite + Vitest | Lock `FOR UPDATE`, 1 vencedor, contrato protegido, rollback | **APROVADO** |
| 5 | `com-2d-commercial-activities.test.ts` (5 testes) | Vitest | D05 autorizado vs negado, qualificação, data futura | **APROVADO** |
| 6 | `com-2d-commercial-activities-pglite.test.ts` | PGlite + Vitest | Migration 285, idempotência, trigger no-delete, rollback | **APROVADO** |
| 7 | `com-2e-commercial-protection.test.ts` (3 testes) | Vitest | Estado derivado 5d/1d, qualificação, D06 bloqueado | **APROVADO** |
| 8 | `com-2e-commercial-protection-pglite.test.ts` | PGlite + Vitest | Reserva 7d, proteção 30d, reuso bloqueado, autoaprovação bloqueada, expiração idempotente, rollback | **APROVADO** |
| 9 | `com-2f-agenda-dashboard.test.ts` (3 testes) | Vitest | Carteira vazia, empresas únicas, D05, exclusão de históricas pendentes, atrasados UTC | **APROVADO** |
| 10 | `com-2f-agenda-dashboard-pglite.test.ts` | PGlite + Vitest | Migration 287, `max_backdate_days`, agenda, alertas idempotentes, jobs, rollback | **APROVADO** |
| 11 | `com-mvp-01-e2e-pglite.test.ts` | PGlite + Vitest | Fluxo ponta a ponta 3 sócios + RLS em 6 tabelas de 286/287 (Migration 288) | **EM VALIDAÇÃO / APROVADO** |
| 12 | `pnpm --filter web typecheck` | TypeScript (`tsc --noEmit`) | 0 erros | **APROVADO (0 erros)** |
| 13 | Concorrência multi-sessão TCP (PostgreSQL real via Docker) | Docker Desktop | 2 conexões TCP simultâneas | **BLOQUEADO POR AMBIENTE** (Docker daemon desligado localmente) |
| 14 | `apps/mobile/src/business-results.test.tsx` | Vitest Mobile | Falha preexistente de baseline (`window.matchMedia`) | **PREEXISTENTE** (não relacionada ao COM; mantida intacta) |
