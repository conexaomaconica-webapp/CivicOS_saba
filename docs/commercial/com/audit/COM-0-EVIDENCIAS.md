# COM-0 — Evidências de Auditoria

**Data:** 25/12/2026  
**Repositório:** `F:/projetos/saas-platform`  
**Branch / HEAD:** `main` @ `a00bfc6a67c6495bf758febbcef6321fc32e81be`  
**Efeito externo:** **NENHUM** (somente comandos Git/PowerShell de leitura e escrita documental nesta pasta).

---

## 1. Comandos Somente Leitura Executados
- `git rev-parse --show-toplevel` → `F:/projetos/saas-platform`
- `git branch --show-current` → `main`
- `git log -1 --oneline` → `a00bfc6 feat(bolao): add sound alert toggle with 30s auto-refresh for new quota sales and receipts in /admin/bolao`
- `git worktree list --porcelain` → 11 worktrees identificados (`main`, `fix/ci-stabilization-advertiser`, `fix/ci-baseline-stabilization`, `feature/expansao-regional`, `release/ios-1.0.1`, `feature/portal-anunciante-contratacao`, `feature/portal-10-identity-ownership`, `feature/security-tenant-isolation`, `feature/service-quota-262`, `feature/advertiser-smart-import`, `feature/business-smart-rotation`).
- `git log --all --oneline -i --grep="GATE-1C" --grep="comercial" --grep="representante"` → comprovados merges `478f41c` (Gates 1A–1C.1) e `6f597e7` (Gates 1C.2–1E) na `main`.
- Listagem de `supabase/migrations/`: comprovadas migrations `228`–`243` (módulo comercial), `268` (expansão regional), `271`–`273` (smart import), `278`–`281` (bolão).
- Inspeção de `apps/web/src/lib/commercial/feature-flag.ts`: comprovada flag `FEATURE_COMMERCIAL_MODULE_ENABLED` (off por padrão).
- Verificação de `RTK.md`: não existe na raiz do repositório.

## 2. Testes Executados no COM-0
- Nenhum teste destrutivo ou contra banco remoto foi executado (em conformidade com os limites do COM-0).
- Baseline conhecido de `apps/web`: `pnpm --filter web typecheck` passando com 0 erros em `a00bfc6`.

