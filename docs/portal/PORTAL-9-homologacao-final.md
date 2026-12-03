# PORTAL-9 — Homologação Final e Preparação para Produção

- **Branch isolada:** `feature/portal-anunciante-contratacao`
- **Worktree:** `F:/projetos/saas-platform-portal`
- **Base (`main` / `origin/main`):** `666dc02` (sem conflitos ou divergências posteriores)
- **Parecer Técnico:** **GO PRODUÇÃO (condicionado à autorização final de merge e deploy)**

---

## Matriz Objetiva de Homologação (PORTAL-9)

| Critério | Resultado | Evidência | Pendência |
| :--- | :--- | :--- | :--- |
| Sincronização com `origin/main` | Aprovado | `origin/main` em `666dc02`; zero conflitos | Merge na `main` (aguarda autorização) |
| Cenário A (Assinatura pelo Portal + Checkout automático) | Aprovado | `test/portal-9-e2e-flows.test.ts` + `ensurePostSignatureCheckoutAction` | Nenhuma |
| Cenário B (Assinatura por Link Externo + Checkout automático) | Aprovado | `signPublicContractAction` unificada com `ensurePostSignatureCheckoutAction` e revalidação de `/anunciante*` | Nenhuma |
| Idempotência, Concorrência e Recuperação Asaas | Aprovado | `test/portal-9-e2e-flows.test.ts` (3/3) + `commercial-onboarding-charge-service.test.ts` (15/15) | Nenhuma |
| Segurança Multi-Tenant, Rotas, Actions e Legados | Aprovado | 13 rotas + 12 Server Actions protegidas; `portal-contracting-state.test.ts` (7/7), `portal-server-guards.test.ts` (4/4) | Nenhuma |
| Preservação Pedra Fundamental / Campanhas | Aprovado | `campaign-pedra-closure.test.ts` (11/11 em PGlite) | Nenhuma |
| TypeScript & Build de Produção | Aprovado | `pnpm --filter web typecheck` (0 erros) + `pnpm --filter web build` (código 0) | Nenhuma |
| Homologação Visual Desktop & Mobile | Aprovado | 22 capturas em `docs/portal/evidencias/portal-8h/` (0px overflow, 0 emojis); rota temporária removida | Nenhuma |
| Notificações e Sincronização do Portal | Aprovado | Polling controlado (20s + `visibilitychange`) + registro idempotente em `advertiser_notifications` | Nenhuma |
| Migrations Necessárias | Nenhuma | Estados derivados das tabelas existentes (`businesses`, `contracts`, `invoices`, `business_masonic_links`) | Nenhuma |

---

## Plano de Publicação
1. Autorizar e abrir/aprovar o Pull Request de `feature/portal-anunciante-contratacao` para `main`.
2. Executar merge na `main` e acompanhar o deploy automático em produção.
3. Realizar smoke test somente leitura após deploy em `/anunciante` e `/admin/contratacoes`.

## Plano de Rollback (Código e Efeitos Comerciais)
- **Código:** `git revert` do commit de merge na `main` (nenhuma migration envolvida).
- **Efeitos comerciais persistidos:** cobranças PIX ou contratos gerados durante a operação permanecem íntegros em `contracts` / `invoices` e continuam visíveis no Prontuário 360 (`/admin/empresas/[id]`) sem perda de dados.
