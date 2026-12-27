# COM-0 — Relatório de Auditoria Técnica

**Data da auditoria:** 25/12/2026  
**Repositório:** `F:/projetos/saas-platform` (Conexão Maçônica / CivicOS SABA)  
**Branch / HEAD auditado:** `main` @ `a00bfc6a67c6495bf758febbcef6321fc32e81be`  
**Efeito externo / funcional:** Nenhum (auditoria 100% somente leitura; nenhuma alteração em código, migrations, RLS, seeds ou produção).

---

## 1. Diagnóstico Executivo
A auditoria comprovou que **o módulo comercial nacional anterior (Gates 1A, 1B, 1C, 1C.1, 1C.2, 1C.3, 1D e 1E) já está integralmente mergeado na `main`** via commits `478f41c` (Gates 1A–1C.1) e `6f597e7` (Gates 1C.2–1E, migrations `228`–`243`), assim como o módulo de **Expansão Regional** (`268_expansion_regional_module.sql`) e o **Smart Import de anunciantes** (`271`–`273`).

**Conclusão central:** **NÃO recriar** representantes, permissões comerciais, atribuições, motor financeiro base, `/comercial/*`, `/representante/*` ou `/admin/expansao`. O projeto **COM** deve **evoluir incrementalmente** sobre a fundação já existente em `main`.

---

## 2. Inventário por Domínio (Com Evidências)

| Domínio | Estado Comprovado | Evidências (`arquivo:linha` / commit) | Recomendação COM |
|---|---|---|---|
| **Representantes & Módulo Comercial (1A–1E)** | **Confirmado na `main`** | Commits `478f41c`, `6f597e7`, `691674b`; migrations `228`–`243`; 22 serviços em `apps/web/src/lib/commercial/`; rotas `/comercial/*` (`acessos`, `atribuicoes`, `comissoes`, `configuracoes`, `leads`, `regras`, `repasses`, `representantes`) e `/representante/*` (`leads`, `material`, `comissoes`, `contract-acceptance`). | **Reaproveitar e adaptar** — já possui `commercial_settings`, `commercial_access_grants`, `commercial_representatives`, `commercial_leads`, `commercial_lead_activities`, `commercial_attributions`, `commercial_commission_rules`, `commercial_financial_events`, `commercial_ledger_entries`, `commercial_payouts`. |
| **Feature Flag Comercial** | **Confirmado na `main`** | `apps/web/src/lib/commercial/feature-flag.ts:6-21` (`FEATURE_COMMERCIAL_MODULE_ENABLED === 'true'`, off por padrão). | **Reaproveitar** e estender com flags segregadas para CRM de Prospecção/Carteira, Expansão CRM e Modo Simulação. |
| **Expansão Regional** | **Confirmado na `main`** (e worktree `feature/expansao-regional` @ `59a1ab8`) | `supabase/migrations/268_expansion_regional_module.sql:5-74` (`expansion_regions`, `expansion_lodges`, `expansion_leads`, `expansion_lead_events`); `apps/web/src/app/admin/expansao/page.tsx`. | **Reaproveitar e evoluir (COM-3)** — adicionar hierarquia territorial internacional opcional (D07), exclusividade com metas (D08) e simulação de remuneração de desenvolvimento de mercado (D09). |
| **Portal do Anunciante & Contratação** | **Confirmado na `main`** + worktrees `feature/portal-anunciante-contratacao` (`d6d2f5a`) e `feature/portal-10-identity-ownership` (`19f54cb`) | Migrations `114`, `126`, `128`, `133`, `137`, `146`, `148`, `150`, `176`, `213`, `223`, `266`; `apps/web/src/lib/commercial/referral-claim-service.ts`. | **Integrar sem duplicar (COM-4)** — usar referência segura/token opaco para vincular oportunidade à jornada oficial de `/anunciar` e checkout Asaas. |
| **Importação (XLSX/CSV)** | **Parcial (Smart Import é para anunciantes)** | `271_business_import_jobs.sql`, `272_smart_import_concurrency_idempotency.sql`; `xlsx@^0.18.5` já instalado em `apps/web/package.json`. | **Criar importador comercial dedicado (COM-2A)** sobre `commercial_leads` sem confundir com `business_import_jobs` (que cria empresas/assets). |
| **Carteira Compartilhada, Reserva 7d, Proteção 30d e Registro por Outro Sócio** | **Lacuna (não implementado)** | `229_commercial_leads_attributions.sql` tem `commercial_leads` e `commercial_lead_activities`, mas sem máquina de disponibilidade separada (`free/assigned/reserved/protected/blocked`), sem janelas 7d/30d, sem `acted_by` vs `credited_to` (D05) e sem janela histórica D06. | **Implementar incrementalmente em COM-1 e COM-2A..F** estendendo `commercial_leads` e `commercial_lead_activities`. |
| **Política Comercial Versionada & Simulação (D10)** | **Parcial (motor 1D/1E existente)** | `230_commercial_commission_rules.sql`, `243_commercial_commission_engine.sql`, `apps/web/src/lib/commercial/rules-service.ts` e `commissions-service.ts`. | **Adaptar em COM-6** com namespace/store de simulação isolado e snapshot imutável por contratação, mantendo regras novas **NO-GO** até aprovação societária. |
| **Segurança / RLS / Auditoria** | **Confirmado na `main`** | `233_commercial_security_audit.sql`, `234_commercial_authorization.sql`, `235_commercial_rls_policies.sql`, `236_commercial_storage_policies.sql`, `237_commercial_authorization_audit.sql`; `apps/web/src/lib/commercial/commercial-auth.ts`. | **Estender em COM-1** com escopo territorial (`territory_id`) e testes negativos reais em PostgreSQL/PGlite. |

---

## 3. Fontes Canônicas Identificadas
- **Identidade de usuário:** `auth.users` + `public.profiles` + `public.user_roles` + `public.commercial_access_grants`.
- **Tenant operacional:** `public.tenants` + `public.tenant_domains` via `_resolve_verified_tenant_domain` (`apps/web/src/lib/tenant/tenant-policy.ts`).
- **Empresa / Anunciante:** `public.businesses` (slug único `/guia/{slug}`, `is_active`, `publication_status`).
- **Prospect / Oportunidade comercial:** `public.commercial_leads` + `public.commercial_lead_activities` (lead ≠ anunciante).
- **Representante / Ator comercial:** `public.commercial_representatives`.
- **Território / Expansão:** `public.expansion_regions` + `public.expansion_leads` + `public.expansion_lead_events`.
- **Contrato / Termo comercial:** `public.business_commercial_terms` (migrations `114`, `128`, `137`, `146`, `176`, `223`).
- **Recebimento / Webhook financeiro:** eventos Asaas conciliados (`133`, `213`) + `public.commercial_financial_events` (`231`, `242`).
- **Comissões / Ledger / Repasses:** `public.commercial_ledger_entries`, `public.commercial_commission_releases`, `public.commercial_payouts` (`232`, `243`).

---

## 4. Riscos de Conflito de Worktrees / Ambiente
- Existem **11 worktrees ativos** no repositório (incluindo `feature/expansao-regional`, `feature/portal-anunciante-contratacao`, `feature/portal-10-identity-ownership`, `feature/business-smart-rotation`).
- Conforme constatado anteriormente em `AGENTS.md` §6, `supabase/.temp/project-ref` (`hvrsegakpwylodbswnzl`) diverge de `.env.local` (`rwvztwsjcjljphqttiws`). Nenhuma operação remota foi executada.

