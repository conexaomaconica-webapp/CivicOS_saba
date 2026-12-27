# COM-1 — Relatório de Homologação (Fundação Comercial e Territorial)

**Data:** 25/12/2026  
**Worktree / Branch:** `F:\projetos\saas-platform-com-1` • `feature/com-1-foundation` (base `main` @ `a00bfc6`)  
**Status:** Implementado e validado localmente. Sem merge, sem push, sem migration remota, sem ativação em produção.

---

## 1. Resumo da Implementação
Fundação comercial e territorial 100% aditiva e retrocompatível sobre os Gates 1A–1E (`228`–`243`) e Expansão Regional (`268`):
- **Hierarquia territorial flexível:** `country` → `admin_division` → `commercial_region` → `municipality` (níveis intermediários opcionais, vínculo opcional com `expansion_regions`).
- **Preparo internacional (D07):** `country_code` (ISO 3166-1), `currency_code` (ISO 4217), `timezone` (IANA), `locale`, `tax_id_type` + `tax_id_normalized` opcionais em `commercial_leads`. Mercados estrangeiros bloqueados para ativação sem gate específico.
- **Vínculos comerciais com vigência:** `commercial_territory_memberships` com papel (`central_admin`, `hq_partner`, `national_manager`, `state_manager`, `regional_manager`, `linked_representative`, `independent_representative`, `indicator`, `operational`), situação, período `[starts_at, ends_at)`, preparo para `can_log_for_other_partner` (D05) e exclusividade condicional com metas objetivas (D08).
- **Auditoria append-only:** `commercial_territory_audit_logs` para criação de territórios, concessão e revogação de vínculos.
- **Feature flags OFF por padrão:** `FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED`, `FEATURE_COM_CRM_PORTFOLIO_ENABLED`, `FEATURE_COM_POLICY_SIMULATOR_ENABLED` e `FEATURE_COM_INTERNATIONAL_ENABLED`.

## 2. Arquivos Criados e Alterados
- `supabase/migrations/282_com_territorial_foundation.sql` (novo)
- `supabase/migrations/rollbacks/282_com_territorial_foundation.rollback.sql` (novo)
- `apps/web/src/lib/commercial/feature-flag.ts` (alterado — adição de 4 flags OFF por padrão)
- `apps/web/src/lib/commercial/territorial-domain.ts` (novo)
- `apps/web/src/lib/commercial/territorial-service.ts` (novo)
- `apps/web/src/lib/commercial/__tests__/com-1-territorial-foundation.test.ts` (novo)

## 3. Segurança e Isolamento
- RLS habilitado nas 3 novas tabelas (`commercial_territories`, `commercial_territory_memberships`, `commercial_territory_audit_logs`).
- Funções `SECURITY DEFINER` com `SET search_path = ''` (`is_active_commercial_territory_member`, `is_commercial_territory_central_admin`).
- Distinção explícita entre `master` global, admin comercial central do tenant (`commercial_access_grants`) e membro territorial vigente.
- Zero alteração em percentuais, comissões, cobranças ou dados reais.

## 4. Comandos PowerShell para Validação Local
```powershell
pnpm --dir "F:\projetos\saas-platform-com-1" --filter web exec vitest run src/lib/commercial/__tests__/com-1-territorial-foundation.test.ts
pnpm --dir "F:\projetos\saas-platform-com-1" --filter web typecheck
pnpm --dir "F:\projetos\saas-platform-com-1" --filter @saas/shared build
pnpm --dir "F:\projetos\saas-platform-com-1" --filter mobile typecheck
pnpm --dir "F:\projetos\saas-platform-com-1" --filter mobile test
```

## 5. Impacto sobre Funcionalidades Existentes
- **Zero regressão:** colunas adicionadas em `commercial_leads` são opcionais/com default `'BR'`; região sede e Gates 1A–1E continuam operando normalmente; todas as flags novas nascem `false`.

## 6. Pendências e Riscos
- Alinhar `supabase/.temp/project-ref` (`hvrsegakpwylodbswnzl` vs `.env.local` `rwvztwsjcjljphqttiws`) antes de qualquer autorização futura de migration remota.
- Política financeira nova (`COM-7`/`COM-8`), produção e ativação internacional (`COM-9`) permanecem **NO-GO**.

## 7. Parecer para iniciar `COM-2A`: **GO CONDICIONADO**
- **GO** para iniciar **COM-2A (Importação XLSX/CSV comercial)** na próxima etapa mediante autorização expressa de Eduardo.
- **Produção:** permanece **NO-GO**.

