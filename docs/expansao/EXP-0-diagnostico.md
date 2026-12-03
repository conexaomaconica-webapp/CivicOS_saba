# EXP-0 · Diagnóstico e Arquitetura — `/expansao` (Conexão Maçônica — Expansão Bahia)

**Status do Gate EXP-0:** **PENDENTE DE APROVAÇÃO (NO-GO para EXP-1 até resposta das perguntas abertas e validação do design Aristo)**  
**Data:** 02/12/2026  
**Escopo executado:** Somente diagnóstico e arquitetura (nenhum código de aplicação, rota ou migration implementado).

---

## 1. Inventário do Ambiente, Git e Migrations

### 1.1 Branches e Worktrees Ativos
- Branch atual: `main` (`666dc02`, sincronizada com `origin/main`).
- Worktrees existentes:
  - `F:/projetos/saas-platform` → `main`
  - `F:/projetos/saas-platform-ios-101` → `release/ios-1.0.1`
  - `F:/projetos/saas-platform-security` → `feature/security-tenant-isolation` (**atenção:** trabalho paralelo de isolamento de tenants)
  - `F:/projetos/saas-platform-service-quota-262` → `feature/service-quota-262`
- Branches remotas paralelas relevantes: `feature/security-approval-rpcs`, `feature/security-tenant-isolation`, `security/p1-tenant-membership`, `feature/service-quota-262`, `release/ios-1.0.1`.
- **Risco de conflito:** Não interferir em `feature/security-tenant-isolation`, `security/p1-tenant-membership` nem em `feature/security-approval-rpcs`. A execução de EXP-1+ deve ocorrer em branch isolada `feature/expansao-regional` criada a partir de `main`.

### 1.2 Migrations Existentes
- Últimas migrations na `main`:
  - `257_commercial_campaigns_pedra_closure.sql`
  - `258_canonical_business_views_and_configurable_policy.sql`
  - `259_smart_search_stage2a.sql`
  - `260_pedra_campaign_transactional_signup.sql`
  - `261_pedra_campaign_contract_legacy_access.sql`
  - (`262` reservada em `feature/service-quota-262`)
  - `263_general_campaigns_enrollment.sql`
  - `264_business_search_keywords.sql`
  - `265_masonic_affiliation_paramasonic_options.sql`
  - `266_allow_multiple_businesses_same_cpf_cnpj.sql`
  - `267_businesses_plan_tier_default_esquadro.sql`
- **Próxima numeração livre:** **`268+`** (confirmar no momento do EXP-3 se nenhuma outra branch reservou `268`).

---

## 2. Stack, Design System e Reaproveitamento

### 2.1 Framework e Padrões
- **Framework:** Next.js App Router (`apps/web`), React Server Components por padrão, `'use client'` apenas em componentes interativos.
- **Estilização:** Tailwind CSS utility-first (`apps/web/src/styles/directory-home.css`, `public-experience.css`).
- **Ícones:** `lucide-react` (sem emojis na interface).
- **Imagens:** `next/image` com dimensões explícitas e formatos modernos (`.webp` / `.png` / `.svg`).

### 2.2 Tokens e Identidade Visual Encontrados
- **Cores oficiais observadas:**
  - Bordô portal: `#5d1523` (`DEFAULT_PORTAL_PRIMARY` em `apps/web/src/lib/tenant/portal-theme.ts`)
  - Bordô institucional / escuro: `#4B161B` e `#301015` (usados em `AdvertiseLandingClient.tsx` e `LandingSections.tsx`)
  - Dourado institucional: `#C9A227` (`DEFAULT_PORTAL_ACCENT`) e variações `#c59b27` / `#8a6d12` / `#96751E`
  - Fundos claros institucionais: `#F8F5EF`, `#F0EBE2`, `#fbf7ee`, `#FFFFFF`
- **Logomarcas oficiais disponíveis em `apps/web/public/`:**
  - `/logoconexao_red_vert.png` (`DEFAULT_PORTAL_LOGO`, ideal sobre fundo bordô)
  - `/logoconexao_red.png`, `/logo_conexao.svg`, `/logo.svg`
- **Selos oficiais disponíveis em `apps/web/public/selos/`:**
  - Planos: `plano-esquadro.webp`, `plano-compasso.webp`, `plano-acacia.webp`
  - Reconhecimentos: `pedra-fundamental.svg`, `pedra-fundamental-circular.svg`, `selo-pedrafundamental.webp`

### 2.3 Componentes e Infraestrutura Reaproveitáveis
- **Header/Footer institucional:** Estrutura de navegação responsiva e rodapé institucional de `apps/web/src/components/landing/LandingSections.tsx` e `apps/web/src/components/anunciar/AdvertiseLandingClient.tsx`.
- **Feature flags:** Padrão server-side por env var (ex.: `isAdvertiseLandingEnabled()` em `apps/web/src/lib/billing/advertise-landing.ts`, `isCommercialModuleEnvEnabled()` em `apps/web/src/lib/commercial/feature-flag.ts`). Para `/expansao`, criar `isExpansionLandingEnabled()` lendo `EXPANSION_LANDING_ENABLED` (local/preview: `true`; produção: `false` até liberação).
- **Analytics:** Infraestrutura canônica `analytics_events` via `apps/web/src/app/api/analytics/track/route.ts` e `apps/web/src/lib/analytics/analytics-service.ts` (sem alterar a lógica de contagem de visualizações de empresas da migration `258`).
- **SEO & Metadata:** `appUrl()` (`apps/web/src/lib/seo/app-url.ts`), `StructuredData` e `noindex` enquanto não autorizada a indexação.
- **Anti-spam e Rate Limit:** `checkRateLimit` (`apps/web/src/lib/security/rate-limiter.ts`) + campo honeypot invisível (padrão já usado em `signup-invite-service.ts`).

---

## 3. Auditoria das Fontes de Dados e Funcionalidades Existentes

### 3.1 Funcionalidades da Plataforma Validadas no Código (Seção 03)
- **Guia de empresas e profissionais:** **Validado** (`/guia` e `/guia/empresas`).
- **Benefícios / Cupons:** **Validado** (`/guia/beneficios` e `business_benefits`).
- **Mural de Conexões:** **Validado** (`/conexoes` e `register_business_connection`).
- **Lojas Maçônicas:** **Validado** (`/guia/lojas` e `organizations`).
- **Eventos:** **Validado** (`/guia/eventos` e `business_events` / `platform_events`).
- **Networking e oportunidades:** Apresentado como propósito da rede de relacionamentos entre membros e empresas (sem prometer funcionalidade automatizada inexistente de matchmaking).

### 3.2 Fontes Oficiais de Dados
- **Planos, valores e benefícios (Seção 07):** `fetchTenantPlans` em `apps/web/src/lib/billing/plans-service.ts` (`plan_payment_rules` + `CANONICAL_PLANS` — mesma fonte de `/anunciar`).
  - **Observação:** `/anunciar` respeita `isAdvertiseLandingEnabled()` (`ADVERTISE_LANDING_ENABLED`). A disponibilidade em produção deve ser confirmada antes de publicar o CTA de `/expansao`.
- **Parceiros Pedra Fundamental (Seção 06):** Registros em `public.businesses` com `publication_status = 'published'`, `is_active = true` e reconhecimento ativo em `public.business_recognitions` (`recognition_key = 'pedra_fundamental'`, `is_active = true`).
  - **Importante:** A vitrine pública só deve exibir empresas publicadas, ativas e com divulgação autorizada, em ordem alfabética neutra, respeitando proporção da marca e sem lista fixa no código.
- **Links oficiais Android e iOS (Seção 05):** Busca no código (`play.google.com`, `apps.apple.com`) retornou **0 links públicos configurados**. Devem ficar em configuração (env/config), exibindo badge e link **somente quando o link real for confirmado** (ou status configurável `"Em breve"` para iOS).
- **Materiais de Lançamento (Seção 04):** Em `apps/web/public/` há apenas `convite-lancamento-conexao.jpg`, `convite-lancamento-conexao1.jpg` e `splash_conexao1.webm`. **Não há** fotos reais do evento de 24/11/2026, vídeo principal do lançamento, fotos dos palestrantes (Dr. Alfredo Morais e Dr. Luccas Almeida), material da Rádio Nordeste FM, PDF institucional nem imagem OG `1200x630`.

---

## 4. Busca pelo Design Aristo

- Foi executada busca (`git grep -i "aristo"` em `apps/`, `docs/`, `supabase/`) e inspeção das pastas do repositório: **nenhum arquivo, pasta ou link de referência do design "Aristo" foi encontrado no repositório**.
- Conforme regra do Gate EXP-0 (item 6), **o agente parou antes de implementar qualquer layout** para não inventar o design.

---

## 5. Arquitetura Proposta (Configurável e Multi-estado)

- **Configuração desacoplada (`apps/web/src/lib/expansion/expansion-config.ts`):**
  - Estado/região (`BA` / `Expansão Bahia`), cidade-polo (`Feira de Santana — BA`), textos editoriais, visibilidade de seções, links opcionais (Google Play, App Store, PDF oficial, WhatsApp oficial, vídeo, galeria, imprensa).
  - Permite clonar/parametrizar facilmente para outros estados no futuro sem alterar componentes.
- **Rota pública controlada por flag:** `apps/web/src/app/(public)/expansao/page.tsx` protegida por `isExpansionLandingEnabled()`. Quando `false` (produção atual), retorna `notFound()` e `robots: { index: false, follow: false }`.
- **Seções modulares (`apps/web/src/components/expansao/`):**
  - `ExpansionHeader.tsx`, `ExpansionHero.tsx`, `ExpansionPurpose.tsx`, `ExpansionPlatform.tsx`, `ExpansionLaunchMedia.tsx` (com lightbox acessível), `ExpansionApps.tsx`, `ExpansionPartners.tsx`, `ExpansionPlans.tsx`, `ExpansionLodgeInvite.tsx`, `ExpansionBahiaMap.tsx`, `ExpansionInterestForm.tsx`, `ExpansionFaq.tsx`, `ExpansionClosing.tsx`.
- **Titularidade e Segurança dos Leads de Expansão (para EXP-3):**
  - Registros de expansão (`expansion_leads` / `expansion_regions`) devem ter **titularidade de plataforma (global / master)** ou escopo explícito definido por `tenant_id` canônico com **RLS bloqueando leitura pública/anônima/usuário comum**, permitindo leitura/gestão **exclusivamente** por `platform_admin` / `master` autorizado (nunca expondo dados entre tenants distintos). Aprovação de candidato não concede role nem acesso administrativo automático.

---

## 6. Plano de Implementação por Gates

| Gate | Escopo | Status Atual |
| :--- | :--- | :--- |
| **EXP-0** | Diagnóstico e arquitetura (`docs/expansao/EXP-0-diagnostico.md`) | **Implementado (Aguardando aprovação)** |
| **EXP-1** | Branch `feature/expansao-regional`, rota `/expansao` com flag e 12 seções + mapa BA + captura desktop/mobile | Não iniciado |
| **EXP-2** | Integração com planos (`/anunciar`), parceiros Pedra Fundamental elegíveis, links de apps e mídias reais | Não iniciado |
| **EXP-3** | Modelagem aprovada, migration `268+` (homologação), Server Action com validação/anti-spam/idempotência e testes RLS | Não iniciado |
| **EXP-4** | Painel administrativo Expansão Regional (pipeline, Lojas, cidades/regiões, gestão de mídia) | Não iniciado |
| **EXP-5** | Links rastreáveis por Loja (`ref` opaco), QR Codes e indicadores em `analytics_events` | Não iniciado |
| **EXP-6** | Homologação final (Lighthouse, WCAG AA, mobile 375px, SEO) e autorização de publicação | Não iniciado |

---

## 7. Pendências de Conteúdo (Não Inventadas)

1. **Design Aristo:** Arquivo, link (Figma/URL) ou capturas de referência.
2. **Mídias do lançamento (24/11/2026):** Vídeo principal, galeria de fotos, fotos dos palestrantes (Dr. Alfredo Morais e Dr. Luccas Almeida), parceiros, convidados e material da Rádio Nordeste FM.
3. **PDF institucional oficial** (botão oculto até existir arquivo aprovado).
4. **Links oficiais das lojas:** URL Google Play (Android) e URL/status App Store (iOS).
5. **WhatsApp oficial da expansão** e e-mail institucional de contato.
6. **Imagem OG `1200x630`** específica da campanha Expansão Bahia.
7. **Confirmação jurídica/produto:** Elegibilidade de acesso à plataforma (FAQ #2), texto da Política de Privacidade e base legal para coleta opcional de filiação maçônica no formulário de interesse.
8. **Titularidade dos registros de expansão (EXP-3):** Confirmar se os leads de expansão serão globais (visíveis apenas ao `master`/admin da plataforma matriz) ou vinculados ao `tenant_id` principal.

---

## 8. Perguntas Abertas para Aprovação (Antes do EXP-1)

1. **Design Aristo:** Onde está a referência do design Aristo (link do Figma, pasta local ou print) para que possamos segui-la no EXP-1?
2. **Titularidade dos registros de expansão (EXP-3):** Os leads/candidatos a gestor regional serão vinculados ao `tenant_id` principal da Conexão Maçônica ou a uma tabela global administrada apenas pelo perfil `master`?
3. **Apps Android e iOS:** Já existem os links oficiais publicados da Google Play e/ou App Store, ou devemos manter ambos configuráveis com status `"Em breve"` no EXP-1/EXP-2?
4. **Destino de `/anunciar` em produção:** Confirmar se a flag `ADVERTISE_LANDING_ENABLED` estará ativa em produção quando `/expansao` for publicada.

---

**Status Final EXP-0:** **NO-GO para EXP-1 até aprovação deste diagnóstico e envio da referência do design Aristo.**

