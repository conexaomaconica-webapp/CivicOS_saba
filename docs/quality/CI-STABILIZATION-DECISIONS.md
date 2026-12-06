# Decisões Técnicas — Estabilização do CI (CI-2)

**Branch:** `fix/ci-baseline-stabilization`  
**Worktree:** `F:/projetos/saas-platform-ci-stabilization`  
**Baseline:** `origin/main` (`e4aaa9a`)

---

## 1. Preservação Estrita dos Gates de Qualidade
- **Decisão:** Manter intactos `.github/workflows/ci.yml`, regras de ESLint, `scripts/lint-incremental.mjs`, configurações de TypeScript, políticas de segurança/RLS e todas as asserções de negócio dos testes.
- **Justificativa:** Desabilitar ou pular testes ou relaxar gates mascararia regressões reais.

## 2. Correção de 12 Escritas Silenciosas em Banco (`no-silent-db-writes.test.ts`)
- **Decisão:** Tratar explicitamente os retornos `{ error }` (ou usar `.throwOnError()`) nos 12 pontos identificados em `admin-businesses-service.ts` (9), `commercial-onboarding-webhook-service.ts` (2) e `onboarding-server-state.ts` (1), preservando o comportamento esperado em falhas parciais não bloqueantes (ex.: logs/telemetria auxiliar com `console.warn` controlado e retorno estruturado nas operações principais).
- **Alternativa rejeitada:** Alterar o scanner estático `no-silent-db-writes.test.ts` para ignorar esses arquivos.

## 3. Polyfill de `localStorage` no Setup do Vitest (`vitest-setup.ts`)
- **Decisão:** Criar `apps/web/test/helpers/vitest-setup.ts` com armazenamento em memória somente quando `globalThis.localStorage?.getItem` não for função, registrado em `apps/web/vitest.config.ts`.
- **Justificativa:** No Node 22 com Vitest 2.1.9 sem `--localstorage-file`, `localStorage` existe como objeto incompleto sem métodos padrão. O polyfill mantém isolamento total entre suítes sem alterar código de produção.

## 4. Atualização Fiel de Mocks e Expectativas Obsoletas
- **Decisão:** Atualizar apenas os mocks que ficaram incompletos frente às evoluções legítimas da plataforma (`guardActivePortalMutation`, `createServiceRoleClient`, `next/cache`, campos obrigatórios `owner_id`/`is_active` em `businesses`, `.in()` em `chain`, UUID v4 válido, `'GOB'` em `canonicalPotencyCode`, `'acacia'` em `plan_code`, `bg-[#4B161B]` no shell e `/admin/campanhas` implementada).
- **Garantia:** Nenhuma asserção de segurança, autorização ou regra comercial foi relaxada.

## 5. Passivo Preexistente de ESLint Detectado por `lint-incremental.mjs`
- **Constatação Factual:** Ao executar `pnpm lint` (`node scripts/lint-incremental.mjs`), os 3 arquivos modificados no commit `fccebcf` (para corrigir as 12 escritas silenciosas no banco) disparam **4.618 erros preexistentes na `origin/main`** porque `lint-incremental.mjs` executa `eslint --max-warnings=0` no arquivo inteiro sempre que qualquer linha do arquivo é alterada:
  - `apps/web/src/lib/admin/admin-businesses-service.ts`: ~4.345 erros preexistentes (`@typescript-eslint/no-explicit-any`, `no-unsafe-*`, `no-empty`) em um arquivo legado de 5.825 linhas.
  - `apps/web/src/lib/onboarding/onboarding-server-state.ts`: 270 erros preexistentes (`no-explicit-any`, `no-unsafe-*`, `no-empty`).
  - `apps/web/src/lib/payment/commercial-onboarding-webhook-service.ts`: 3 erros preexistentes (`@typescript-eslint/no-base-to-string`, `prefer-const`).
- **Decisão:** Não suprimir regras com `/* eslint-disable */` nem alterar `scripts/lint-incremental.mjs` sem autorização explícita. Documentar o bloqueio para decisão do responsável entre:
  1. Evoluir `scripts/lint-incremental.mjs` para filtrar exclusivamente linhas alteradas/adicionadas no diff (mantendo ESLint estrito sobre código novo/modificado sem herdar passivo de arquivos legados); ou
  2. Abrir frente dedicada de tipagem estrita para eliminar `as any` em `admin-businesses-service.ts` e `onboarding-server-state.ts`.

## 6. Isolamento de Branches e Worktrees
- `main` local e remoto não foram modificados.
- `feature/advertiser-smart-import` (`F:/projetos/saas-platform-smart-import`) foi preservada intacta.
- Migrations `271`, `272` e `273` não foram modificadas nem reaplicadas.

