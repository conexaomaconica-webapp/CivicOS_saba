# PORTAL-10 — Correção Integral do Portal do Anunciante, Identidade, Titularidade e Vínculo Empresarial

- **Branch isolada:** `feature/portal-10-identity-ownership`
- **Worktree:** `F:/projetos/saas-platform-portal-10`
- **Base combinada:** `origin/feature/portal-anunciante-contratacao` (`d6d2f5a`, PORTAL-0..9) + `origin/main` (`9ee3a24`, Smart Import + CI Stabilization)
- **Política:** NO-GO para merge na `main`, alteração de dados reais ou deploy em produção sem autorização final.

---

## 1. Situação Real das Entregas Anteriores
- **PORTAL-9 (`feature/portal-anunciante-contratacao` / `d6d2f5a`):** concluído na worktree `F:/projetos/saas-platform-portal`, porém **não estava mergeado na `main`**.
- **CI-STABILIZATION (`fix/ci-baseline-stabilization` / `2139c01`):** mergeado na `main` via PR #4 (`873d2b1`).
- **`origin/main` atual:** `9ee3a24` (inclui PR #3 Smart Import + PR #4 CI Stabilization + ajustes de expansão).

---

## 2. Causa Raiz dos 10 Problemas Relatados e Correções Aplicadas

| # | Problema Relatado | Causa Raiz Comprovada | Correção Implementada |
|---|---|---|---|
| 1 | Header claro prejudicando logomarca branca | `ContractingPortalShell.tsx` usava `bg-white/95` com logo oficial clara | Header atualizado para bordô oficial (`#4B161B` / `theme.primary`) com contraste branco/dourado (`#F8F5EF` / `#C9A227`) |
| 2 | Vínculo maçônico exibido como pendente | `deriveAdvertiserContractingState` exigia exclusivamente `status === 'verified'`, ignorando `'approved'` / `'active'` de `business_masonic_links` e caindo em `'pending'` | Adicionada `normalizeMasonicLinkStatus()` reconhecendo `'verified'`, `'approved'`, `'active'`, `commercial_status` já verificado e `'none'` sem fallback cego |
| 3–4 | Pagamentos e Planos exibindo "Nenhuma empresa vinculada" / sem Pix | `getAdvertiserPlanBillingDTOAction` fazia query própria só por `owner_id`/`business_members` (sem pré-visualização admin e sem `payments` diretos sem `invoice_id`) | Migrado para `resolveAdvertiserPortalContext()` + leitura direta de `payments`, `invoices`, `business_commercial_terms` e `commercial_status` (reconhecendo Pix e baixa administrativa) |
| 5 | Revisão da página de Avisos | `advertiser-notifications-service.ts` lia sempre pelo `user.id` da sessão (mostrando avisos do admin na pré-visualização) | Migrado para `resolveAdvertiserPortalContext()`, lendo avisos do titular da empresa e bloqueando `markAsRead` em pré-visualização admin |
| 6–8 | Dados e suporte, Dados pessoais e Foto exibindo dados do Admin | `/anunciante/conta` lia `getOwnProfileDTO(user.id)` diretamente da sessão admin e `advertiser-account-service.ts` tinha mock `'Carlos Eduardo Silva'` | Removido mock; em pré-visualização admin exibe dados do anunciante (`owner_id` / `business_responsibles`) em modo somente leitura + bloco oficial de suporte |
| 9–10 | Empresa associada ao admin / acesso individual por login e senha | Cadastro admin não registrava `business_responsibles` nem possuía painel para convite/vínculo/recuperação no Prontuário 360 | Persistência de `business_responsibles` no cadastro admin + seção **Acesso do Anunciante** no Prontuário 360 com convite 72h, vínculo validado, cancelamento e recuperação via Supabase Auth |

---

## 3. Arquitetura de Identidade e Titularidade (`resolveAdvertiserPortalContext`)
- Centralizada em `apps/web/src/lib/advertiser/advertiser-access.ts`.
- Separa explicitamente:
  - `sessionActor` (quem está autenticado na sessão)
  - `advertiserAccount` (titular/responsável real da empresa: `profiles` do `owner_id` ou `business_responsibles`)
  - `isAdminPreview` (`true` quando administrador visualiza empresa de terceiro)
- Bloqueia acesso cruzado entre anunciantes ou tenants distintos sem fallback arbitrário.

---

## 4. Prontuário 360 — "Acesso do Anunciante"
- Implementado em `apps/web/src/lib/admin/admin-advertiser-access-service.ts` e `apps/web/src/components/admin/AdminAdvertiserAccessPanel.tsx`, integrado em `/admin/empresas/[id]`.
- Exibe titular, foto, e-mail, telefone, situação da conta (`linked`, `unlinked`, `admin_conflict`), situação do convite, ativação, vínculo maçônico, plano, contrato, financeiro, elegibilidade, criador administrativo e histórico.
- Ações autorizadas e auditadas em `admin_audit_logs`: vincular conta existente (rejeitando contas admin), enviar/reenviar convite (expiração 72h), cancelar convite pendente, enviar recuperação de acesso e abrir pré-visualização administrativa (`/anunciante?businessId=...`).

---

## 5. Auditoria Somente Leitura (PORTAL-10I)
- Script somente leitura criado em `scripts/audit-portal-10-readonly.mjs` (sem mutações no banco e sem exposição de PII).
- Consultas SQL de auditoria registradas em `docs/portal/sql/`.
- **Resultado factual executado sobre o banco oficial (somente leitura):**
  - `total_businesses`: **29**
  - `without_owner_id`: **0**
  - `owner_is_platform_admin`: **0**
  - `masonic_approved_non_verified_string`: **29** (todos os vínculos aprovados no banco utilizam `'approved'`, comprovando a causa raiz do bug "Vínculo pendente")
  - `paid_with_inconsistent_commercial_status`: **1** (empresa paga com `commercial_status` divergente, sem necessidade de mutação destrutiva graças à leitura canônica em `payments`/`invoices`)
  - `without_recognized_plan`: **0** | `multiple_active_members`: **0** | `owner_tenant_mismatch`: **0**

