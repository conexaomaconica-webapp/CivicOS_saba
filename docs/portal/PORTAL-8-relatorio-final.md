# PORTAL-8 — Relatório Final de Auditoria, Correções, Homologação e Checkpoint Remoto

- **Branch:** `feature/portal-anunciante-contratacao`
- **Worktree:** `F:/projetos/saas-platform-portal`
- **Commit base (`main`):** `666dc02`
- **Recomendação Técnica:** **GO CHECKPOINT REMOTO / PREVIEW** | **NO-GO PRODUÇÃO (aguardando autorização final)**

---

## 1. Vulnerabilidades Encontradas e Correções Realizadas
1. **Bypass de elegibilidade em `advertiser-contracting-state.ts` (PORTAL-8A):**
   - *Achado:* `pubStatus === 'published'` ou `ACTIVE_COMMERCIAL_STATUSES` podia liberar o portal mesmo quando `billingStatus === 'refunded'` ou `isActive === false`, ou quando `commercial_status` estivesse dessincronizado do pagamento real.
   - *Correção:* Estados impeditivos (`rejected`, `suspended`, `isActive === false` em empresas publicadas/pagas, `canceled`, `refunded`, `overdue`) agora têm precedência absoluta. Novos anunciantes exigem simultaneamente `masonicStatus === 'verified' && hasSignedContract && (billingStatus === 'paid' || hasAdministrativeException)`. Empresas legadas já publicadas e ativas sem bloqueios são preservadas.
2. **Assinatura eletrônica pelo portal sem validação de tenant (PORTAL-8B):**
   - *Correção:* `signAdvertiserContractFromPortalAction` valida posse da empresa, vínculo maçônico aprovado, pertencimento ao `tenant_id`, idempotência via `contract_acceptances`, avança `commercial_status` para `aguardando_pagamento` no mesmo registro `contracts` do link externo e registra notificação idempotente.
3. **Automação de checkout Asaas após assinatura (PORTAL-8C):**
   - *Correção:* Criado `createOrReusePortalCheckoutAction` (`apps/web/src/lib/advertiser/advertiser-portal-checkout.ts`) que exige vínculo aprovado + contrato assinado, reutiliza cobranças pendentes válidas em `invoices` (evitando duplicidade) e delega ao gerador canônico Asaas (`createCommercialOnboardingChargeAction`) sem aceitar valores do cliente.
4. **Superfície adicional de benefício/resgate (PORTAL-8D):**
   - *Correção:* `lookupRedemptionByCodeAction` e `confirmRedemptionUseAction` em `benefit-validation-service.ts` passaram a exigir `guardActivePortalMutation()`, somando-se às 13 rotas restritas e 10 Server Actions de perfil/mídias/conteúdo já protegidas.
5. **Sincronização automática e integração administrativa (PORTAL-8E / PORTAL-8F):**
   - *Correção:* Polling controlado por visibilidade (`20s` + `visibilitychange` + botão manual) em `ContractingOverviewClient.tsx`, e integração do item **Contratações do Portal** (`/admin/contratacoes`) em `AdminSidebar.tsx`.

---

## 2. Resultados dos Testes Ampliados (PORTAL-8G)
- `pnpm --filter web typecheck`: **0 erros** (`tsc --noEmit`).
- `pnpm --filter web build` (produção Next.js): **aprovado (código 0)**.
- Bateria integrada de testes (`7 arquivos / 83 testes aprovados — 100%`):
  - `test/portal-contracting-state.test.ts` (7 testes)
  - `test/portal-server-guards.test.ts` (4 testes)
  - `test/portal-contracting-security-and-flow.test.tsx` (2 testes)
  - `src/lib/payment/commercial-onboarding-charge-service.test.ts` (15 testes)
  - `src/lib/onboarding/commercial-onboarding-e2e-homologation.test.ts` (15 testes)
  - `src/lib/contracts/admin-contracts-service.test.ts` (29 testes)
  - `src/lib/commercial/__tests__/campaign-pedra-closure.test.ts` (11 testes em PostgreSQL PGlite)

---

## 3. Evidências Visuais (PORTAL-8H)
- Pasta: `docs/portal/evidencias/portal-8h/` — **22 capturas** (11 estados em Desktop `1440×900` e Mobile `390×844`) com **0px de overflow horizontal** em todas elas e zero emojis.

---

## 4. Migrations, Rollback e Limites de Produção
- **Migrations:** nenhuma migration nova foi necessária (todos os estados são derivados das tabelas existentes).
- **Rollback:** reversão direta do commit/branch em Git, sem impacto em schema nem em dados de anunciantes ativos.
- **Limites preservados:** sem merge na `main`, sem aplicação em produção e sem geração de cobranças/contratos reais.

