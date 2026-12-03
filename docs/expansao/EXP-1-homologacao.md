# EXP-1 · Relatório de Homologação Local — `/expansao` (Conexão Maçônica — Expansão Bahia)

**Status do Gate EXP-1:** **Implementado e Testado (Pendente de homologação visual com capturas em navegador)**  
**EXP-2 em diante:** **NO-GO (Aguardando aprovação explícita do EXP-1)**  
**Produção:** **NO-GO**  
**Branch / Worktree:** `feature/expansao-regional` em `F:/projetos/saas-platform-expansao`  
**Commit base (`main`):** `666dc02` (`feat(onboarding): 4-step flow with payment method choice in passo-4 and telegram alert`)

---

## 1. Resumo do Implementado
- Criada a rota pública `/expansao` controlada pela feature flag `EXPANSION_LANDING_ENABLED` (ativa apenas em local/preview quando habilitada, **bloqueada em produção** quando `VERCEL_ENV === 'production'`), com `robots: noindex, follow: false` e ausência no sitemap público.
- Implementadas todas as **12 seções institucionais** solicitadas, com alternância entre fundos bordô (`#301015`, `#4B161B`, `#5D1523`) e claros (`#F8F5EF`, `#F0EBE2`, `#FFFFFF`), dourado institucional (`#C9A227`), tipografia editorial, zero ocorrências do termo proibido `"comunidade"`, suporte a `prefers-reduced-motion` (`motion-safe:`) e arquitetura desacoplada para futuros estados.
- Mapa vetorial oficial da Bahia extraído da API de Malhas do **IBGE (UF 29)** com ponto de origem real em **Feira de Santana** e animação conceitual de expansão acompanhada de legenda explícita.
- Formulário de manifestação de interesse implementado exclusivamente no frontend em modo de homologação visual (sem persistência em banco, sem envio ao Supabase/WhatsApp e sem criação de conta).

---

## 2. Arquivos Criados e Alterados
Todos os arquivos abaixo foram criados exclusivamente no worktree `F:/projetos/saas-platform-expansao` (sem alterar a `main`, `apps/mobile` ou migrations):
- `apps/web/src/lib/expansion/bahia-ibge-geometry.ts`
- `apps/web/src/lib/expansion/expansion-config.ts`
- `apps/web/src/lib/expansion/expansion-analytics.ts`
- `apps/web/src/components/expansao/ExpansionHeader.tsx`
- `apps/web/src/components/expansao/ExpansionHero.tsx`
- `apps/web/src/components/expansao/ExpansionPurpose.tsx`
- `apps/web/src/components/expansao/ExpansionFeatures.tsx`
- `apps/web/src/components/expansao/ExpansionLaunch.tsx`
- `apps/web/src/components/expansao/ExpansionApps.tsx`
- `apps/web/src/components/expansao/ExpansionPartners.tsx`
- `apps/web/src/components/expansao/ExpansionPlans.tsx`
- `apps/web/src/components/expansao/ExpansionLodgeInvitation.tsx`
- `apps/web/src/components/expansao/ExpansionRegionalMap.tsx`
- `apps/web/src/components/expansao/ExpansionInterestForm.tsx`
- `apps/web/src/components/expansao/ExpansionFAQ.tsx`
- `apps/web/src/components/expansao/ExpansionFinalCTA.tsx`
- `apps/web/src/components/expansao/ExpansionPageClient.tsx`
- `apps/web/src/app/(public)/expansao/page.tsx`
- `apps/web/test/expansion-landing.test.tsx`
- `docs/expansao/EXP-1-homologacao.md`

---

## 3. Componentes Reaproveitados
- `DirectoryFooter` (`apps/web/src/components/public/directory/DirectoryFooter.tsx`) + estilos em `apps/web/src/styles/directory-home.css`.
- `StructuredData` (`apps/web/src/components/seo/StructuredData.tsx`) e `appUrl()` (`apps/web/src/lib/seo/app-url.ts`).
- `isAdvertiseLandingEnabled()` (`apps/web/src/lib/billing/advertise-landing.ts`) para respeitar a disponibilidade real de `/anunciar`.
- `formatPhone()` (`apps/web/src/lib/onboarding/onboarding-validation.ts`) e `validateName()` / `validateEmail()` (`apps/web/src/lib/auth/validation.ts`).
- Ativos oficiais existentes: `/logoconexao_red_vert.png`, `/convite-lancamento-conexao.jpg`, `/selos/selo-pedrafundamental.webp`, `/selos/plano-esquadro.webp`, `/selos/plano-compasso.webp`, `/selos/plano-acacia.webp`.

---

## 4. Decisões Arquiteturais
- **Multi-estado por configuração (`EXPANSION_BAHIA_CONFIG`):** textos, cidade-polo, coordenadas geográficas, disponibilidade dos apps e visibilidade das seções ficam centralizados em `expansion-config.ts`, permitindo futuras regiões e futuro CMS administrativo (EXP-4).
- **Placeholders restritos a dev/preview:** `isExpansionDemoEnvironment()` controla a exibição de fixtures de mídia de lançamento e parceiros demonstrativos.
- **Zero persistência no EXP-1:** o formulário valida campos condicionais no navegador e exibe um estado explícito de homologação visual sem gravar dados pessoais.

---

## 5. Evidências Visuais (Desktop e Mobile)
- **Status:** **Pendente de captura automática em navegador.**
- **Motivo:** ao acionar o subagente de navegador para inspecionar `http://localhost:3099/expansao` em `1440x900` e `375x812`, o Chrome não estava com a depuração remota habilitada (`Could not find DevToolsActivePort at C:\Users\eduar\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`).
- **Instruções para visualização local:**
  ```powershell
  cd F:\projetos\saas-platform-expansao
  $env:EXPANSION_LANDING_ENABLED='true'
  pnpm --filter web exec next dev -p 3099
  ```
  Em seguida, abrir `http://localhost:3099/expansao` (ou habilitar `chrome://inspect/#remote-debugging` no Chrome caso queira que o agente capture todas as telas automaticamente).

---

## 6. Testes Executados e Resultados Reais
- `pnpm --filter web typecheck` (em `F:/projetos/saas-platform-expansao`): **PASSOU (0 erros, Exit 0)**.
- `pnpm --filter web exec vitest run test/expansion-landing.test.tsx`: **PASSOU (1 arquivo, 3/3 testes aprovados, Exit 0)**.
  - Valida bloqueio da flag em `VERCEL_ENV=production`, presença das 12 seções sem o termo `"comunidade"`, único `<h1>`, e alternância dos campos condicionais do formulário.
- `pnpm --filter web exec vitest run` (suíte completa da `main` no worktree): **231 arquivos aprovados (1.800 testes) e 22 arquivos com falha (31 testes)** — todas as falhas são **preexistentes na `main`** (ex.: `analytics-sprint3-events.test.tsx`, `business-benefits-services-contract.test.ts`, `checkpoint-billing-etapa1.test.ts`, `public-shell-architecture.test.ts`, `update-password-page.test.tsx`); **0 falhas introduzidas pelo EXP-1**.

---

## 7. Pendências de Material Institucional (Não Inventadas)
1. Vídeo oficial do lançamento (24/11/2026) e fotos reais da apresentação, palestrantes (Dr. Alfredo Morais e Dr. Luccas Almeida), parceiros, convidados e participação na Rádio Nordeste FM.
2. URL oficial confirmada na Google Play (`com.conexaomaconica.app`) e URL/status oficial na App Store (iOS).
3. Arquivo PDF oficial da apresentação às Lojas (botão mantido oculto até aprovação).
4. WhatsApp oficial de atendimento da expansão e imagem OG `1200x630`.

---

## 8. Riscos e Limitações
- **Inspeção visual em navegador real (375px / 768px / 1366px / 1440px / 1920px):** não executada automaticamente nesta sessão por ausência do `DevToolsActivePort` do Chrome; recomenda-se validar visualmente antes de aprovar o EXP-2.
- **Compatibilidade Safari iOS / WebView WhatsApp / Lighthouse:** não medida nesta etapa; será validada na homologação visual e no EXP-6.

---

**Status Final EXP-1:** **Implementado e Testado em ambiente isolado (`feature/expansao-regional`) · Aguardando homologação visual e autorização para EXP-2.**

