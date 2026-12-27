# COM-MVP-02 — Relatório de Homologação e Preparação de Preview

**Projeto:** Conexão Maçônica (CivicOS SABA) — Gestão Comercial  
**Branch:** `feature/com-mvp-02-preview` (base `caec560`)  
**Worktree:** `F:\projetos\saas-platform-com-2a`  
**Status de Produção:** **NO-GO**

---

## 1. Ambiente e Migrations
- Ancestralidade validada até `caec560` (incluindo COM-1 a COM-MVP-01).
- Conjunto integrado de migrations: `282`, `283`, `284`, `285`, `286`, `287` e `288` (todas com rollback testado em ambiente descartável PGlite).
- `supabase/.temp/project-ref`: ausente na worktree `saas-platform-com-2a`; no repositório raiz `F:\projetos\saas-platform` permanece intacto (`hvrsegakpwylodbswnzl`, não modificado).

## 2. Investigação do `mobile typecheck` (Seção 6)
- No COM-MVP-01, `pnpm --filter mobile typecheck` havia falhado com `TS2307: Cannot find module '@saas/shared'`.
- **Causa raiz confirmada:** falha **ambiental de build de pacote do workspace** (na worktree isolada, `@saas/shared` não havia sido compilado previamente). Não tem relação com a falha preexistente de `window.matchMedia` em `business-results.test.tsx` nem com os módulos COM.
- Ao executar `pnpm --filter @saas/shared build` antes de `pnpm --filter mobile typecheck`, o módulo `@saas/shared` é resolvido normalmente.

## 3. Regras Comerciais Preservadas
- Reserva de visita: 7 dias corridos.
- Proteção comercial: 30 dias corridos após atividade qualificada COM-2D.
- Renovação: +30 dias a partir da última evolução comprovada (sem acumulação indefinida).
- Liberação automática idempotente após vencimento.
- D06 (`policy_approved_at`): mantido `NULL` (transição histórica inativa).
- Políticas financeiras novas: desativadas / em simulação; expansão e internacionalização bloqueadas.
