# Auditoria de Estabilização do CI — Baseline `origin/main` (`e4aaa9a`)

- **Branch de estabilização:** `fix/ci-baseline-stabilization` (worktree `F:/projetos/saas-platform-ci-stabilization`)
- **Baseline comparada:** `origin/main` (`e4aaa9a`)
- **Branch preservada intacta:** `feature/advertiser-smart-import`

---

## 1. Diagnóstico do Erro Reportado no GitHub Actions

### 1.1 `update-password-page.test.tsx` — `Cannot read properties of undefined (reading 'onAuthStateChange')`
- **Comprovação na baseline (`origin/main` `e4aaa9a`):** 4/4 testes falhavam com `TypeError: Cannot read properties of undefined (reading 'onAuthStateChange')` em `src/app/(auth)/update-password/page.tsx:72:50`.
- **Causa raiz:** **Mock desatualizado** em `apps/web/test/update-password-page.test.tsx` linha 13 (`vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))`), que retornava `{}` sem `auth.onAuthStateChange` nem `auth.exchangeCodeForSession`.
- **Preservação de segurança:** `src/app/(auth)/update-password/page.tsx` foi mantido integralmente intacto (validação de sessão via `getSession` + `onAuthStateChange`, botão de envio desabilitado quando `!authenticated`, `signOut` após alteração e `subscription.unsubscribe()` no cleanup).
- **Correção aplicada em `fix/ci-baseline-stabilization`:** atualizado o mock de `@/lib/supabase/client` em `apps/web/test/update-password-page.test.tsx` com o contrato real de `auth` (`onAuthStateChange` retornando `{ data: { subscription: { unsubscribe } } }`, `exchangeCodeForSession`, `getSession`, `getUser`, `updateUser`) e adicionado o 5º teste cobrindo sessão ausente + `unsubscribe()` ao desmontar (**5/5 aprovados**).

### 1.2 `MaxListenersExceededWarning: 11 unhandledRejection listeners added to [process]`
- **Investigação:** Nenhuma suíte em `apps/web/test/` registra `process.on('unhandledRejection', ...)` manualmente. O aviso origina-se do runtime do Vitest `2.1.9` em Node 22 quando múltiplas suítes rodam sequencialmente no mesmo worker de pool. Ao executar `test/update-password-page.test.tsx` após a correção do mock, não há rejeições assíncronas não tratadas nem vazamento de inscrição React (`unsubscribe` chamado 1x por unmount).

---

## 2. Matriz de Classificação das 18 Suítes com Falha na Baseline (`origin/main`)

| # | Suíte | Classificação | Causa Raiz Observada |
| :---: | :--- | :--- | :--- |
| 1 | `test/update-password-page.test.tsx` | **Mock desatualizado** | `createClient: () => ({})` sem `auth.onAuthStateChange`. **Corrigido em `fix/ci-baseline-stabilization` (5/5).** |
| 2 | `test/admin-lodges-actions.test.ts` | **Mock desatualizado** | `updateAdminLodgeAction` dispara `TypeError: fetch failed` por falta de mock de `update` no cliente Supabase. |
| 3 | `test/benefits-004-redemption-validation.test.ts` | **Mock desatualizado** | Consultas retornam `FORBIDDEN` por mock de perfil/empresa desatualizado. |
| 4 | `test/checkpoint-empresas-360-refinement.test.ts` | **Mock / Env ausente** | `Configuração administrativa do Supabase ausente` em `getAdminBusiness360Action`. |
| 5 | `test/checkpoint-portal-anunciante-etapa2.test.ts` | **Mock desatualizado** | `supabase.from(...).select(...).eq is not a function` em `resolveBusinessMedia`. |
| 6 | `test/checkpoint-portal-anunciante-etapa3.test.ts` | **Mock desatualizado** | Falhas em `Services/Benefits CRUD` por mocks incompatíveis com a versão atual do serviço. |
| 7 | `test/checkpoint6-integrated-e2e.test.ts` | **Mock desatualizado** | `FORBIDDEN: Empresa não localizada ou acesso não autorizado` em `assertBusinessAnalyticsAccess`. |
| 8 | `test/admin-businesses-list-kpis.test.ts` | **Mock desatualizado** | Retorno vazio (`0` / `[]`) em filtros/KPIs por schema mockado divergente. |
| 9 | `test/business-benefits-services-contract.test.ts` | **Teste desatualizado** | DTO de serviço passou a incluir `imageUrl: null`; `toEqual` antigo não contemplava a propriedade. |
| 10 | `test/lodge-potency.test.ts` | **Divergência de regra de negócio / Teste desatualizado** | `canonicalPotencyCode('Grande Oriente do Brasil')` passou a retornar `'GOB'`; teste esperava `'Grande Oriente do Brasil'`. |
| 11 | `test/checkpoint-definitive-sidebar.test.ts` | **Teste desatualizado** | Teste afirmava que `/admin/campanhas` não existia na sidebar; rota foi implementada posteriormente na `main`. |
| 12 | `test/public-shell-architecture.test.ts` | **Teste desatualizado** | Asserção de string CSS `bg-[#3b0b14]/98` desatualizada frente ao `DirectoryHeader` atual. |
| 13 | `test/checkpoint-billing-etapa1.test.ts` | **Teste / Mock desatualizado** | `businessId` retornado (`...0001`) diverge do esperado (`...0201`). |
| 14 | `test/checkpoint-content-events-posts.test.ts` | **Mock desatualizado** | Falhas em Server Actions de Eventos/Posts por mocks desatualizados. |
| 15 | `test/onboarding-golden-path.test.ts` | **Mock desatualizado** | Falha em fluxo de onboarding por mock desatualizado na `main`. |
| 16 | `test/phase1-security-and-lgpd.test.ts` | **Problema de infraestrutura (Node 22 + Vitest 2.1.9)** | `window.localStorage` retorna `undefined` em Node 22 sem `--localstorage-file`. |
| 17 | `test/analytics-sprint3-events.test.tsx` | **Problema de infraestrutura (Node 22 + Vitest 2.1.9)** | Mesma indisponibilidade de `localStorage` em Node 22 sem `--localstorage-file`. |
| 18 | `test/no-silent-db-writes.test.ts` | **Regressão funcional / Dívida técnica na `main`** | 12 gravações em `admin-businesses-service.ts` (9), `commercial-onboarding-webhook-service.ts` (2) e `onboarding-server-state.ts` (1) não capturam `{ error }` nem usam `.throwOnError()`. |

