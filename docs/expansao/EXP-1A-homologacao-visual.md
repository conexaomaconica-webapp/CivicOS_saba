# EXP-1A — Homologação Visual e Auditoria Técnica (`/expansao`)

- **Branch:** `feature/expansao-regional`
- **Worktree:** `F:/projetos/saas-platform-expansao`
- **Commit base (`main`):** `666dc02`
- **Status:** **EXP-1A APROVADO LOCAL** | **Produção: NO-GO**

## 1. Resolução das capturas em navegador
- Utilizado Playwright (`@playwright/test`) com Chromium headless isolado (`C:\Program Files\Google\Chrome\Application\chrome.exe`), sem dependência do perfil pessoal do Chrome e sem alteração de configurações do usuário.
- Servidor local compilado com `@saas/ui` e executado em `http://localhost:3099/expansao` com `EXPANSION_LANDING_ENABLED=true`.

## 2. Refatoração Server-First & Correções Visuais Aplicadas
- Extraído `ExpansionPageView.tsx` (Server Component) + `ExpansionClientShell.tsx` + `expansion-interest-events.ts`, mantendo seções editoriais puras (`ExpansionPurpose`, `ExpansionPartners`, `ExpansionFAQ`) no servidor e removendo `ExpansionPageClient.tsx`.
- Contenção estrita de analytics (`trackExpansionEvent` bloqueia `sendBeacon` remoto sem `NEXT_PUBLIC_EXPANSION_ANALYTICS_ACTIVE === 'true'`).
- Movida a rota de `app/(public)/expansao/page.tsx` para `app/expansao/page.tsx`, eliminando a duplicação de cabeçalho (`PublicHeader`) e a barra inferior mobile (`MobileBottomNav`) sobre o layout institucional dedicado da expansão.

## 3. Evidências visuais capturadas (`docs/expansao/evidencias/exp-1a/`)
- **Full-page (0px de overflow horizontal em todos):**
  - `01-expansao-desktop-1440.png` (1440×900 · `scrollWidth=1440` · `scrollHeight=11198`)
  - `02-expansao-mobile-390.png` (390×844 · `scrollWidth=390` · `scrollHeight=18822`)
  - `03-expansao-mobile-375.png` (375×812 · `scrollWidth=375` · `scrollHeight=18950`)
  - `04-expansao-mobile-430.png` (430×932 · `scrollWidth=430` · `scrollHeight=18390`)
  - `05-expansao-tablet-768.png` (768×1024 · `scrollWidth=768` · `scrollHeight=15053`)
  - `06-expansao-notebook-1366.png` (1366×768 · `scrollWidth=1366` · `scrollHeight=11198`)
  - `07-expansao-desktop-1920.png` (1920×1080 · `scrollWidth=1920` · `scrollHeight=11198`)
- **Seções individuais (desktop e mobile) e estados interativos:** `sec-01-hero-*` até `sec-11-faq-*`, `state-header-scrolled-desktop.png`, `state-mobile-drawer-open.png`, `state-form-manager-desktop.png`, `state-form-presentation-desktop.png`, `state-form-advertiser-desktop.png`, `state-form-error-desktop.png`, `state-faq-open-desktop.png`.

## 4. Auditoria DOM & Baseline Vitest
- **DOM (1440×900 em `next dev`):** `h1Count = 1`, `totalImages = 13`, `brokenImages = 0`, `pageErrors = 0`, `totalRequests = 21` (9 JS, 2 imagens, 0 falhas HTTP >= 400).
- **Comparação Vitest:**
  - `main` (`666dc02`): `15 failed | 237 passed (252 files)`, `41 failed | 1853 passed (1894 tests)`.
  - `feature/expansao-regional` (sem `.env.local` do workspace principal): `22 failed | 231 passed (253 files)`, `31 failed | 1805 passed (1836 tests)`.
  - Suíte dedicada `test/expansion-landing.test.tsx`: **8/8 aprovados**.
