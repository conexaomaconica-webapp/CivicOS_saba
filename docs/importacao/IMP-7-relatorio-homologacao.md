# Relatório de Homologação Completa — IMP-7

- **Data:** 2026-12-05
- **Branch:** `feature/advertiser-smart-import`
- **Worktree:** `F:/projetos/saas-platform-smart-import`
- **Commit base (`main`):** `e4aaa9a`
- **Status:** Aprovada em ambiente isolado (Produção: **NO-GO**)

## 1. Matriz de Validação Executada

| Verificação | Escopo | Resultado |
| :--- | :--- | :--- |
| `pnpm --filter web typecheck` | `@saas/web` (`tsc --noEmit`) | **0 erros** |
| `eslint` (`NODE_OPTIONS="--max-old-space-size=4096"`) | `src/lib/import`, `src/app/actions/smart-import.ts`, `src/components/admin/import` | **0 erros, 0 avisos** |
| `vitest run` (`imp1`–`imp6` + `business-certifications`) | 7 suítes de teste (Web) | **7 arquivos, 33/33 testes aprovados** |
| `pnpm --filter mobile typecheck` | `@saas/mobile` (`tsc --noEmit`) | **0 erros** |
| `pnpm --filter mobile test` | 18 suítes de teste (Mobile) | **18 arquivos, 83/83 testes aprovados** |
| `pnpm --filter web build` | Workspace packages + `@saas/mobile` + Next.js 15.5.20 | **Compilação concluída (exit 0)** |

## 2. Verificação de Guardrails e Não-Regressão

- **Feature flag (`ADVERTISER_SMART_IMPORT_ENABLED`):** desativada por padrão; quando desativada, o ponto de entrada no Prontuário 360 não é renderizado e as rotas/actions retornam bloqueio controlado.
- **Preservação do cadastro manual:** formulários de edição manual, upload individual, serviços, benefícios, galeria, certificações e SEO em `company-360-client.tsx` permanecem inalterados.
- **Segurança multi-tenant & RLS:** todas as Server Actions verificam `assertPlatformAdminAccess()`, escopo `tenant_id` + `business_id` e cota via `plan_entitlements`. A migration candidata `271_business_import_jobs.sql` possui RLS habilitado restrito a `public.has_platform_admin_access()`.
- **Proteção Excel (IMP-5):** limite de 1 MB, máximo de 50 linhas, `cellFormula: false`, `cellHTML: false`, allowlist estrita no cliente e servidor, bloqueio de campos sensíveis (`plan_tier`, `tenant_id`, `publication_status`, `is_active`) e preservação de campos existentes diante de células vazias.
- **Benefícios (IMP-4):** benefícios sem descrição e sem desconto permanecem automaticamente em rascunho (`is_active: false`).

