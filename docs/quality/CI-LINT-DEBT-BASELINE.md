# Controle Progressivo da Dívida Técnica de ESLint (Baseline) — CI-3

**Branch:** `fix/ci-baseline-stabilization`  
**Commit base da baseline:** `e4aaa9a1` (`origin/main`)  
**Arquivos do mecanismo:**
- [lint-baseline.mjs](file:///F:/projetos/saas-platform-ci-stabilization/scripts/lint-baseline.mjs)
- [lint-debt-baseline.json](file:///F:/projetos/saas-platform-ci-stabilization/scripts/lint-debt-baseline.json)
- [lint-incremental.mjs](file:///F:/projetos/saas-platform-ci-stabilization/scripts/lint-incremental.mjs)
- [lint-baseline-control.test.ts](file:///F:/projetos/saas-platform-ci-stabilization/apps/web/test/lint-baseline-control.test.ts)

---

## 1. Comprovação Comparativa (`origin/main` `e4aaa9a1` vs `HEAD`)

| Arquivo | `origin/main` | `HEAD` (antes CI-3) | Novas em `fccebcf` | `HEAD` (pós CI-3) | Preexistentes Controladas | Eliminadas |
|---|---:|---:|---:|---:|---:|---:|
| `apps/web/src/lib/admin/admin-businesses-service.ts` | 4.329 | 4.345 | 56 (corrigidas) | 4.245 | 4.245 | **84** |
| `apps/web/src/lib/onboarding/onboarding-server-state.ts` | 268 | 270 | 5 (corrigidas) | 261 | 261 | **7** |
| `apps/web/src/lib/payment/commercial-onboarding-webhook-service.ts` | 3 | 3 | 0 | 3 | 3 | **0** |
| **Total** | **4.600** | **4.618** | **61 → 0** | **4.509** | **4.509** | **91** |

Todas as 61 violações introduzidas em `fccebcf` (causadas por `as any` e acesso inseguro a `.message` nas novas checagens de erro) foram **100% eliminadas** usando clientes tipados (`SupabaseClient<Database>`) e tipos explícitos sem `any`.

---

## 2. Arquitetura da Baseline por Fingerprint

- **Identificação por conteúdo normalizado:** cada violação gera um hash SHA-256 de 16 caracteres hex sobre `ruleId | severity | linhaNormalizada`, armazenado como multiconjunto `{ fingerprint: count }` por arquivo.
- **Imunidade a deslocamento de linhas:** inserir ou remover linhas/comentários acima ou abaixo de código legado não gera falsos positivos.
- **Bloqueio de troca 1-por-1:** remover uma violação antiga e introduzir uma nova (mesmo mantendo a contagem total igual) falha o CI porque o novo fingerprint não existe na baseline.
- **Tolerância zero para arquivos novos:** arquivos ausentes da baseline (e não renomeados de um arquivo da baseline) exigem `0` erros e `0` warnings.
- **Rastreamento de renomeações:** `git diff -z -M --name-status` mapeia `R* oldPath newPath`.
- **Regras críticas nunca suprimidas:** `no-eval`, `no-implied-eval`, `no-new-func`, `@typescript-eslint/no-implied-eval`, `react/no-danger` e `react/no-danger-with-children` bloqueiam o CI mesmo se constarem na baseline.
- **Proteção contra adulteração (fail-closed):** `integritySha256` valida estrutura, schema e contagens da baseline; ausência, JSON inválido ou divergência de hash aborta o CI com código 1.
- **Compatibilidade Windows/Linux:** normalização de caminhos POSIX (`/`) e quebras de linha (`\r\n` → `\n`).

---

## 3. Alternativas Consideradas e Riscos

| Alternativa | Decisão | Motivo |
|---|---|---|
| Refatorar 4.600 violações em arquivos legados | Rejeitada | Alto risco de regressão funcional em serviços críticos de admin/pagamento/onboarding |
| Desabilitar regras ou adicionar `eslint-disable` | Rejeitada | Enfraquece o gate e viola as diretrizes de qualidade |
| Contagem numérica simples por arquivo | Rejeitada | Permitiria trocar uma violação antiga por uma nova |
| **Baseline por fingerprint + ratchet + regras críticas** | **Adotada** | Zero novas violações, auditável via SHA-256, compatível com Linux/CI |

---

## 4. Plano de Redução Progressiva da Dívida
1. Todo PR que tocar arquivos legados passa automaticamente pelo `pnpm lint` com **0 novas violações permitidas**.
2. Quando violações antigas forem corrigidas, `node scripts/lint-incremental.mjs --ratchet` reduz permanentemente a baseline, impedindo reintrodução futura.
3. Frentes futuras dedicadas devem eliminar `as any` em `admin-businesses-service.ts` e `onboarding-server-state.ts` por módulo, removendo-os da baseline progressivamente.

