# Matriz de Falhas da Baseline (`origin/main` `e4aaa9a`)

Todas as **18 suítes** abaixo falhavam na baseline `origin/main` (`e4aaa9a`) e foram corrigidas em `fix/ci-baseline-stabilization` sem desabilitar testes, sem enfraquecer segurança/RLS e sem alterar `.github/workflows/ci.yml`.

| # | Arquivo de Teste | Categoria | Causa Raiz | Correção Aplicada | Commit | Status Pós-Correção |
|---|---|---|---|---|---|---|
| 1 | `apps/web/test/update-password-page.test.tsx` | Mock desatualizado | `createClient: () => ({})` sem `auth.getSession` e `auth.onAuthStateChange` | Mock completo de `auth` + 5º teste validando botão desabilitado sem sessão e `unsubscribe()` no unmount | `44e13f1` | ✅ 5/5 passed |
| 2 | `apps/web/test/no-silent-db-writes.test.ts` | Bug real de produção | 12 escritas no Supabase sem checagem de `error` / `.throwOnError()` | Tratamento explícito de erro em 9 pontos de `admin-businesses-service.ts`, 2 de `commercial-onboarding-webhook-service.ts` e 1 de `onboarding-server-state.ts` | `fccebcf` | ✅ 8/8 passed |
| 3 | `apps/web/test/phase1-security-and-lgpd.test.ts` | Setup Node 22 / Vitest | `localStorage` indisponível no ambiente Node 22 quando `--localstorage-file` não é fornecido | Polyfill em memória em `test/helpers/vitest-setup.ts` + `setupFiles` em `vitest.config.ts` | `4922b0d` | ✅ 14/14 passed |
| 4 | `apps/web/test/analytics-sprint3-events.test.tsx` | Setup Node 22 / Vitest | Mesmo erro de `localStorage` no ambiente de teste | Coberto pelo mesmo `vitest-setup.ts` | `4922b0d` | ✅ 43/43 passed |
| 5 | `apps/web/test/benefits-004-redemption-validation.test.ts` | Mock desatualizado | Falta de mock de `guardActivePortalMutation` | Adicionado mock de `@/lib/advertiser/advertiser-contracting-state` | `4922b0d` | ✅ 6/6 passed |
| 6 | `apps/web/test/admin-lodges-actions.test.ts` | Mock desatualizado | Falta de mock de `createClient` de `@supabase/supabase-js` para `updateAdminLodgeAction` | Adicionado mock de `@supabase/supabase-js` | `4922b0d` | ✅ 7/7 passed |
| 7 | `apps/web/test/business-benefits-services-contract.test.ts` | Contrato DTO atualizado | DTO de serviços passou a incluir `imageUrl: null` | Atualizado objeto esperado com `imageUrl: null` | `4922b0d` | ✅ 4/4 passed |
| 8 | `apps/web/test/checkpoint-billing-etapa1.test.ts` | Fixture inválida | UUID de seed `00000000-0000-0000-0000-000000000201` rejeitado pelo Zod RFC-4122 v4 | Atualizado UUID para `00000000-0000-4000-8000-000000000201` | `4922b0d` | ✅ 6/6 passed |
| 9 | `apps/web/test/lodge-potency.test.ts` | Regra canônica atualizada | `canonicalPotencyCode('Grande Oriente do Brasil')` normaliza para `'GOB'` | Atualizada asserção para `'GOB'` | `4922b0d` | ✅ 5/5 passed |
| 10 | `apps/web/test/checkpoint-definitive-sidebar.test.ts` | Rota implementada | `/admin/campanhas` deixou de ser link fantasma e possui rota real | Removido `/admin/campanhas` da lista de links proibidos | `4922b0d` | ✅ 5/5 passed |
| 11 | `apps/web/test/public-shell-architecture.test.ts` | Token visual atualizado | Shell público passou de `bg-[#3b0b14]/98` para `bg-[#4B161B]` | Atualizada asserção para `bg-[#4B161B]` | `4922b0d` | ✅ 4/4 passed |
| 12 | `apps/web/test/admin-businesses-list-kpis.test.ts` | Mock incompleto | `chain` de mock sem método `.in()` e sem tabela `business_commercial_terms` | Adicionado `in: () => chain` e `business_commercial_terms: []` | `67911e9` | ✅ 4/4 passed |
| 13 | `apps/web/test/checkpoint-empresas-360-refinement.test.ts` | Mock + plano canônico | `createServiceRoleClient: () => null`, `business_services` sem `.order()`/`.limit()`, e `plan_code` normalizado para `'acacia'` | `createServiceRoleClient` conectado ao mock, adicionados `.order()`/`.limit()`, e expectativa `'acacia'` | `67911e9` | ✅ 6/6 passed |
| 14 | `apps/web/test/checkpoint-portal-anunciante-etapa2.test.ts` | Mock desatualizado | Falta de mock de `guardActivePortalMutation` | Adicionado mock de `guardActivePortalMutation` | `67911e9` | ✅ 8/8 passed |
| 15 | `apps/web/test/checkpoint-portal-anunciante-etapa3.test.ts` | Mock desatualizado | Falta de mock de `guardActivePortalMutation` | Adicionado mock de `guardActivePortalMutation` | `67911e9` | ✅ 4/4 passed |
| 16 | `apps/web/test/checkpoint-content-events-posts.test.ts` | Mock incompleto | Faltavam `next/cache` (`revalidatePath`, `revalidateTag`), `guardActivePortalMutation`, `businesses.maybeSingle` e `then` para `count` | Mocks completos adicionados | `67911e9` | ✅ 7/7 passed |
| 17 | `apps/web/test/onboarding-golden-path.test.ts` | Mock incompleto | `mockBiz` sem `owner_id` e falta de mock de `@/lib/supabase/service-role` | Adicionado `owner_id` e mock de `createServiceRoleClient` | `67911e9` | ✅ 27/27 passed |
| 18 | `apps/web/test/checkpoint6-integrated-e2e.test.ts` | Mock incompleto | `businesses.maybeSingle` sem `id`, `owner_id` e `is_active: true` exigidos por `assertBusinessAnalyticsAccess` | Adicionados campos obrigatórios no mock de `businesses` | `67911e9` | ✅ 10/10 passed |

