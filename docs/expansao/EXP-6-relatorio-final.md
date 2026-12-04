# EXP-6 — Relatório Final Consolidado (Projeto Expansão Regional `/expansao`)

**Data:** 2026-12-03  
**Branch:** `feature/expansao-regional`  
**Worktree:** `F:/projetos/saas-platform-expansao`  
**Commit base (`main`):** `666dc02`  
**Recomendação Técnica:** **GO LOCAL (EXP-1A..EXP-6 concluídos) | NO-GO PRODUÇÃO (aguardando autorização final e materiais externos)**

---

## 1. Resumo Executivo
Implementação completa, em ambiente isolado (`feature/expansao-regional`), do módulo institucional **Conexão Maçônica — Expansão Bahia** (`/expansao`), abrangendo arquitetura Server-First, homologação visual multi-viewport com Playwright, integrações públicas canônicas, persistência segura com isolamento multi-tenant via RLS (validada em PostgreSQL real via PGlite), painel administrativo (`/admin/expansao`) e distribuição rastreada por Loja/QR Code. Nenhuma operação externa (merge na `main`, push remoto, migration em banco remoto ou deploy em produção) foi executada.

## 2. Funcionalidades Implementadas por Gate
- **EXP-1 & EXP-1A:** Página `/expansao` com 12 seções editoriais e interativas, identidade institucional (`#301015`, `#4B161B`, `#5D1523`, `#C9A227`, `#F8F5EF`, `#F0EBE2`), mapa conceitual da Bahia com geometria oficial IBGE (UF 29), layout dedicado fora de `(public)` (sem cabeçalho duplicado), 0px de overflow horizontal em 7 viewports e zero ocorrências do termo proibido.
- **EXP-2:** Integração pública aos planos via fonte canônica (`fetchTenantPlans` / `plan_payment_rules`), parceiros ativos com selo `pedra_fundamental` (`business_recognitions` + `businesses`), overrides configuráveis via variáveis de ambiente para apps (`EXPANSION_ANDROID_APP_URL`, `EXPANSION_IOS_APP_URL`), PDF institucional (`EXPANSION_OFFICIAL_PDF_URL`) e vídeo (`EXPANSION_HERO_VIDEO_URL`).
- **EXP-3:** Rota `POST /api/expansion/interest` e serviço `expansion-leads-service.ts` com validação server-side por modalidade, honeypot anti-bot (`websiteHp`), rate limit por hash SHA-256 de IP (nunca armazenando IP puro), idempotência (`(tenant_id, idempotency_key)`), consentimento LGPD obrigatório (`CHECK (consent_accepted = true)`) e vínculo estrito ao `tenant_id` resolvido no servidor.
- **EXP-4:** Painel administrativo `/admin/expansao` protegido por `resolveCanonicalAdminTenant()` (`assertPlatformAdminAccess` + tenant do domínio), com KPIs, filtros, pipeline de qualificação (`new` -> `screening` -> `qualified` -> `contacted` -> `approved` -> `archived`), gestão de Lojas, visão de regiões e histórico de auditoria (`expansion_lead_events`).
- **EXP-5:** Geração de código normalizado por Loja (`normalizeTrackingCode`), links identificados (`?loja=...&utm_source=loja&utm_medium=qrcode&utm_campaign=expansao_bahia`) e geração de QR Code PNG via `qrcode` diretamente no painel `/admin/expansao`, além de captura automática de origem no envio do formulário.

## 3. Evidências Visuais
- Pasta: `docs/expansao/evidencias/exp-1a/` (7 capturas full-page: 375, 390, 430, 768, 1366, 1440, 1920 + seções desktop/mobile + estados interativos).

## 4. Arquitetura Final
- **Rota pública:** `apps/web/src/app/expansao/page.tsx` (Server Component `force-dynamic`, `noindex` enquanto em homologação).
- **Composição:** `ExpansionPageView.tsx` mantém seções estáticas no servidor e hidrata apenas ilhas interativas (`ExpansionHeader`, `ExpansionHero`, `ExpansionLaunch`, `ExpansionApps`, `ExpansionPlans`, `ExpansionLodgeInvitation`, `ExpansionRegionalMap`, `ExpansionInterestForm`, `ExpansionFinalCTA`).
- **API pública:** `apps/web/src/app/api/expansion/interest/route.ts`.
- **Painel Admin:** `apps/web/src/app/admin/expansao/page.tsx` + `apps/web/src/app/actions/expansion-admin.ts`.

## 5. Migrations Candidatas
- `supabase/migrations/268_expansion_regional_module.sql` (não aplicada em banco remoto): cria `expansion_regions`, `expansion_lodges`, `expansion_leads` e `expansion_lead_events`, com `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL ... FROM anon`, políticas estritas por `tenant_id` e constraints de consentimento/idempotência.

## 6. Testes Executados e Resultados Reais
- `pnpm --filter web typecheck`: **0 erros** (`tsc --noEmit`).
- `pnpm --filter web exec vitest run test/expansion-landing.test.tsx test/expansion-data-server.test.ts test/expansion-persistence-rls.test.ts test/expansion-admin-and-tracking.test.ts`:
  - **4 arquivos aprovados / 18 testes aprovados (100%)**:
    - `test/expansion-landing.test.tsx` (8 testes)
    - `test/expansion-data-server.test.ts` (4 testes)
    - `test/expansion-persistence-rls.test.ts` (3 testes, incluindo execução da migration 268 em PostgreSQL real via **PGlite**)
    - `test/expansion-admin-and-tracking.test.ts` (3 testes)

## 7. Segurança, Isolamento de Tenants & Performance
- **Isolamento de tenants:** Validado em PostgreSQL real (PGlite): `anon` bloqueado em leitura/escrita; `authenticated` do Tenant B recebe 0 registros do Tenant A; cliente nunca define `tenant_id`.
- **Privacidade:** IP de visitante passa por `SHA-256` (`hashClientIp`) apenas para rate-limiting; nenhum IP é exibido ou salvo em texto puro.
- **Analytics:** `trackExpansionEvent` bloqueia envio remoto sem `NEXT_PUBLIC_EXPANSION_ANALYTICS_ACTIVE === 'true'`.
- **Auditoria DOM (1440×900 dev):** 1 `<h1>`, 13 imagens (0 quebradas), 0 `pageErrors`, 0px de overflow horizontal em todos os 7 viewports.

## 8. Pendências de Materiais e Decisões Comerciais
- **Materiais:** Confirmar URL pública definitiva do app Android (`EXPANSION_ANDROID_APP_URL`), link iOS quando publicado (`EXPANSION_IOS_APP_URL`), PDF institucional (`EXPANSION_OFFICIAL_PDF_URL`) e fotos/vídeo oficiais do lançamento.
- **Comerciais:** Definir regras de comissionamento/parceria com gestores regionais fora do código antes da ativação comercial.

## 9. Plano de Publicação & Rollback
- **Publicação (quando autorizada):**
  1. Revisar e aprovar PR/merge de `feature/expansao-regional` para `main`.
  2. Aplicar `supabase/migrations/268_expansion_regional_module.sql` no projeto Supabase oficial após confirmação do Project Ref.
  3. Configurar variáveis de ambiente em produção: `EXPANSION_LANDING_ENABLED=true`, `EXPANSION_FORM_PERSISTENCE_ENABLED=true`, `NEXT_PUBLIC_EXPANSION_ANALYTICS_ACTIVE=true` e URLs oficiais (`EXPANSION_ANDROID_APP_URL`, `EXPANSION_OFFICIAL_PDF_URL`, etc.).
  4. Atualizar `robots` em `app/expansao/page.tsx` para `{ index: true, follow: true }` quando a página estiver liberada para indexação.
- **Rollback imediato:**
  - Definir `EXPANSION_LANDING_ENABLED=false` (retorna `404 notFound()` imediatamente sem redeploy de código) ou `EXPANSION_FORM_PERSISTENCE_ENABLED=false` para pausar gravações preservando a vitrine.

## 10. Checklist de Operações que Exigem Autorização Final
- [ ] Merge da branch `feature/expansao-regional` na `main`
- [ ] Push para repositório remoto
- [ ] Aplicação da migration `268_expansion_regional_module.sql` no Supabase oficial
- [ ] Configuração de variáveis de produção e liberação de indexação (`robots`)
- [ ] Deploy em produção
