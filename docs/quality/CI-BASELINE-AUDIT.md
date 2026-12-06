# Auditoria da Baseline do CI — Conexão Maçônica (CivicOS SABA)

**Branch de estabilização:** `fix/ci-baseline-stabilization`  
**Worktree:** `F:/projetos/saas-platform-ci-stabilization`  
**Baseline auditada:** `origin/main` (`e4aaa9a`)  
**Workflow analisado:** `.github/workflows/ci.yml` (`Lint · Typecheck · Test · Build`, Node 22, pnpm `9.15.4`, `NODE_OPTIONS=--max-old-space-size=4096`)

---

## 1. Resumo Executivo

A investigação comprovou que a falha no CI remoto (`@saas/web#test`) não foi causada pela feature de Importação Inteligente (`feature/advertiser-smart-import`), mas sim por **18 suítes de teste já quebradas na baseline `origin/main` (`e4aaa9a`)**.

### Comprovação na Baseline (`update-password-page.test.tsx`)
- Executado isoladamente em `origin/main` (`e4aaa9a`), `feature/advertiser-smart-import` e `fix/ci-baseline-stabilization`:
  - Erro idêntico nas três branches: `TypeError: Cannot read properties of undefined (reading 'onAuthStateChange')` em `src/app/(auth)/update-password/page.tsx:72:50` (`4/4` testes falhando).
  - Causa raiz: o mock de `@/lib/supabase/client` em `apps/web/test/update-password-page.test.tsx` retornava `createClient: () => ({})` sem `auth.getSession` e `auth.onAuthStateChange`.
  - O componente de produção `src/app/(auth)/update-password/page.tsx` já realizava limpeza correta (`subscription.unsubscribe()`), não necessitando de alteração no fluxo de autenticação.

---

## 2. Diagnóstico de `MaxListenersExceededWarning` (Node 22 + Vitest 2.1.9)

- Nos logs do GitHub Actions constava:
  `MaxListenersExceededWarning: Possible EventEmitter memory leak detected. 11 unhandledRejection listeners added to [process].`
- Varredura de código confirmou que nenhum teste ou módulo de aplicação registra `process.on('unhandledRejection')`.
- O aviso decorria do reuso de workers no Vitest 2.1.9 sob Node 22 diante de múltiplas rejeições não capturadas geradas pelas 18 suítes quebradas na baseline.
- Após a estabilização das 18 suítes, a execução completa (`pnpm test` / `264` arquivos de teste e `1.943` testes em `@saas/web`) concluiu com **0 falhas** e **sem emissão de `MaxListenersExceededWarning`**.

---

## 3. Classificação das 18 Suítes Falhando na Baseline

1. **Bug real de código (1 suíte — 12 escritas silenciosas no banco):**
   - `test/no-silent-db-writes.test.ts` detectou 12 operações `insert`/`update`/`upsert` sem tratamento de erro em:
     - `apps/web/src/lib/admin/admin-businesses-service.ts` (9 pontos)
     - `apps/web/src/lib/payment/commercial-onboarding-webhook-service.ts` (2 pontos)
     - `apps/web/src/lib/onboarding/onboarding-server-state.ts` (1 ponto)
2. **Ambiente de teste Node 22 / Vitest (`localStorage` ausente — 2 suítes):**
   - `test/phase1-security-and-lgpd.test.ts`
   - `test/analytics-sprint3-events.test.tsx`
   - Resolvido via polyfill em memória em `apps/web/test/helpers/vitest-setup.ts` registrado em `apps/web/vitest.config.ts` (`setupFiles`).
3. **Mocks e contratos desatualizados em testes (12 suítes):**
   - `test/update-password-page.test.tsx`
   - `test/benefits-004-redemption-validation.test.ts`
   - `test/admin-lodges-actions.test.ts`
   - `test/business-benefits-services-contract.test.ts`
   - `test/admin-businesses-list-kpis.test.ts`
   - `test/checkpoint-empresas-360-refinement.test.ts`
   - `test/checkpoint-portal-anunciante-etapa2.test.ts`
   - `test/checkpoint-portal-anunciante-etapa3.test.ts`
   - `test/checkpoint-content-events-posts.test.ts`
   - `test/onboarding-golden-path.test.ts`
   - `test/checkpoint6-integrated-e2e.test.ts`
4. **Asserções / fixtures desatualizadas após evolução legítima da plataforma (4 suítes):**
   - `test/checkpoint-billing-etapa1.test.ts` (UUID RFC-4122 v4 válido para schema Zod)
   - `test/lodge-potency.test.ts` (`canonicalPotencyCode('Grande Oriente do Brasil')` → `'GOB'`)
   - `test/checkpoint-definitive-sidebar.test.ts` (rota real `/admin/campanhas` existente)
   - `test/public-shell-architecture.test.ts` (token oficial `bg-[#4B161B]`)

