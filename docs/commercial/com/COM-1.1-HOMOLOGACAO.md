# COM-1.1 — Homologação e Estabilização da Fundação Comercial

**Data:** 25/12/2026  
**Worktree:** `F:\projetos\saas-platform-com-1`  
**Branch:** `feature/com-1-foundation` (base `main` @ `a00bfc6`)  
**Restrições respeitadas:** Sem push, sem merge, sem deploy, sem migration remota, sem subagentes, produção permanece NO-GO.

---

## 1. Resultado Consolidado dos Testes
| Validação | Resultado | Classificação |
|---|---|---|
| `pnpm --filter @saas/shared build` | **PASSED (0 erros)** | OK |
| `pnpm --filter @saas/ui build` | **PASSED (0 erros)** | OK |
| `src/lib/commercial/__tests__/com-1-territorial-foundation.test.ts` | **5/5 PASSED** | OK (COM-1) |
| `src/lib/commercial/__tests__/com-1-territorial-pglite.test.ts` (PostgreSQL real via PGlite) | **2/2 PASSED** | OK (COM-1.1) |
| Demais testes comerciais (`src/lib/commercial/__tests__/`) | **8/8 suítes / 43/43 PASSED** | OK (0 regressão Gates 1A–1E) |
| `pnpm --filter web typecheck` | **PASSED (0 erros)** | OK |
| `pnpm --filter mobile typecheck` | **PASSED (0 erros)** | OK |
| `pnpm --filter mobile test` | **23/24 suítes / 101/101 PASSED** (1 falha: `src/business-results.test.tsx`) | **Preexistente na baseline `a00bfc6`** (`TypeError: window.matchMedia is not a function` em `src/App.tsx:92`, não causada pelo COM-1; teste mantido intacto) |

---

## 2. Evidências de Aplicação, Rollback e Reaplicação (`282_com_territorial_foundation.sql`)
Executado em PostgreSQL descartável local via **PGlite** (`com-1-territorial-pglite.test.ts`, zero vínculo com produção):
1. **Aplicação:** `282_com_territorial_foundation.sql` aplicada com sucesso sobre schema compatível com Gates 1A–1E (`commercial_leads`, `commercial_representatives`, `commercial_access_grants`, `expansion_regions`).
2. **Preservação de legados:** registro legado em `commercial_leads` preservado integralmente com `country_code = 'BR'` e `territory_id = NULL`.
3. **Rollback completo:** `supabase/migrations/rollbacks/282_com_territorial_foundation.rollback.sql` removeu todas as tabelas, índices, triggers e funções criadas pela `282` (`0` objetos órfãos), mantendo `commercial_leads` e demais tabelas legadas intactas.
4. **Reaplicação:** `282_com_territorial_foundation.sql` reaplicada com sucesso após rollback (`commercial_territories`, `commercial_territory_memberships`, `commercial_territory_audit_logs` recriadas limpas).
5. **Posicionamento seguro:** rollback isolado em `supabase/migrations/rollbacks/` (fora do diretório raiz de migrations lido pelo Supabase CLI).

---

## 3. Matriz de Testes de Segurança (Comprovada em Unit + PGlite)
| Cenário | Controle | Resultado |
|---|---|---|
| Isolamento entre tenants | `tenant_id` em RLS + `canAccessTerritory` + `trg_commercial_memberships_tenant_guard` | **Aprovado** |
| Isolamento entre regiões | `is_active_commercial_territory_member(tenant, territory, user)` | **Aprovado** |
| Master global vs admin de tenant | `is_commercial_territory_central_admin` (`profiles.role = 'master'` vs `commercial_access_grants` por tenant) | **Aprovado** |
| Pai-filho entre tenants diferentes | `trg_commercial_territories_hierarchy_guard` (`TERRITORY_CROSS_TENANT_PARENT`) | **Rejeitado no banco** |
| Ciclos hierárquicos (`A -> B -> A` / auto-pai) | `WITH RECURSIVE` em `guard_commercial_territory_hierarchy` (`TERRITORY_CYCLE_DETECTED`) | **Rejeitado no banco** |
| Membership cross-tenant | `trg_commercial_memberships_tenant_guard` (`MEMBERSHIP_CROSS_TENANT`) | **Rejeitado no banco** |
| Vínculo revogado ou expirado | `status = 'active' AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())` | **Acesso negado imediatamente** |
| Feature flags OFF por padrão | `isComTerritorialFoundationEnvEnabled`, `isComCrmPortfolioEnvEnabled`, `isComPolicySimulatorEnvEnabled`, `isComInternationalEnabled` | **Todas `false` por padrão** |
| Mercados internacionais (D07) | Bloqueio de `status = 'active'` fora de `BR` quando `internationalEnabled = false` | **Aprovado** |
| Exclusividade condicional (D08) | Exige `exclusivity_goals` objetivos para `conditional_exclusive` | **Aprovado** |

---

## 4. Arquivos Alterados / Criados (Escopo Exclusivo COM-1 + COM-1.1)
- `supabase/migrations/282_com_territorial_foundation.sql`
- `supabase/migrations/rollbacks/282_com_territorial_foundation.rollback.sql`
- `apps/web/src/lib/commercial/feature-flag.ts`
- `apps/web/src/lib/commercial/territorial-domain.ts`
- `apps/web/src/lib/commercial/territorial-service.ts`
- `apps/web/src/lib/commercial/__tests__/com-1-territorial-foundation.test.ts`
- `apps/web/src/lib/commercial/__tests__/com-1-territorial-pglite.test.ts`
- `docs/commercial/com/COM-1-RELATORIO.md`
- `docs/commercial/com/COM-1.1-HOMOLOGACAO.md`

---

## 5. Comandos PowerShell Utilizados
```powershell
pnpm --dir "F:\projetos\saas-platform-com-1" --filter @saas/shared build
pnpm --dir "F:\projetos\saas-platform-com-1" --filter @saas/ui build
pnpm --dir "F:\projetos\saas-platform-com-1" --filter web exec vitest run src/lib/commercial/__tests__/com-1-territorial-foundation.test.ts src/lib/commercial/__tests__/com-1-territorial-pglite.test.ts
pnpm --dir "F:\projetos\saas-platform-com-1" --filter web typecheck
pnpm --dir "F:\projetos\saas-platform-com-1" --filter mobile typecheck
pnpm --dir "F:\projetos\saas-platform-com-1" --filter mobile test
```

---

## 6. Parecer Final
- **Checkpoint local (`feature/com-1-foundation`):** **GO** (commit local realizado após conferência de diff).
- **Iniciar Gate `COM-2A` (Importação XLSX/CSV comercial):** **GO CONDICIONADO** à autorização expressa de Eduardo.
- **Produção / Migration remota / Política financeira nova (`COM-7`/`COM-8`):** permanecem **NO-GO**.
