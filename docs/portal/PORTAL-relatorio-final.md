# Novo Portal do Anunciante — Relatório Final Consolidado (PORTAL-0 a PORTAL-7)

- **Branch:** `feature/portal-anunciante-contratacao`
- **Worktree:** `F:/projetos/saas-platform-portal`
- **Commit base (`main`):** `666dc02`
- **Recomendação Técnica:** **GO LOCAL (PORTAL-0..PORTAL-7 concluídos)** | **NO-GO PRODUÇÃO (aguardando autorização final)**

---

## 1. Resumo Executivo & Diagnóstico (PORTAL-0)
Identificou-se que `/anunciante/layout.tsx` validava apenas a existência de `data.business.id`, permitindo que anunciantes recém-cadastrados no onboarding acessassem imediatamente o portal completo, rotas de edição e Server Actions de perfil/mídias/conteúdo antes da aprovação do vínculo maçônico, assinatura do contrato e confirmação do pagamento.

A reestruturação mantém uma única URL (`/anunciante`), derivando o estado comercial diretamente das fontes canônicas existentes (`businesses`, `business_masonic_links`, `contracts`, `contract_acceptances`, `invoices`, `business_recognitions`), sem criar status redundantes no banco.

## 2. Arquitetura, Fluxo Comercial e Matriz de Permissões (PORTAL-1 a PORTAL-5)
- **PORTAL-1 (`advertiser-contracting-state.ts`):**
  - Estados derivados: `pending_review`, `correction_required`, `pending_contract`, `pending_signature`, `pending_payment`, `payment_processing`, `active`, `rejected`, `expired`, `suspended`, `cancelled`.
  - `isPortalActive === true` apenas quando a empresa já está publicada/legada ativa, ou em estágios comerciais pagos (`pagamento_confirmado`..`publicado`), ou quando `masonicStatus === 'verified' && hasSignedContract && (billingStatus === 'paid' || hasAdministrativeException)`.
  - Bloqueio server-side em **13 páginas restritas** (`/anunciante/empresa*`, `/anunciante/conteudo*`, `/anunciante/resultados`, `/anunciante/beneficios/validar`, `/anunciante/conexoes`, `/anunciante/indicacoes`, `/anunciante/qr`) via `requireActiveAdvertiserPortal()` e em **10 Server Actions de mutação** (`advertiser-profile-service.ts`, `advertiser-content-service.ts`) via `guardActivePortalMutation()`.
- **PORTAL-2 (`ContractingPortalShell.tsx`, `ContractingOverviewClient.tsx`, `/anunciar/concluido/page.tsx`):**
  - Onboarding atualizado para `"Proposta enviada com sucesso!"` e CTA `"Acompanhar minha contratação"` -> `/anunciante`.
  - Portal em contratação com fundo claro (`#F8F5EF`/`#FDFBF7`), detalhes em bordô (`#5D1523`/`#4B161B`) e dourado (`#C9A227`), zero emojis e navegação condicional exclusiva das etapas liberadas.
- **PORTAL-3 (`advertiser-contract-service.ts`, `contract-client.tsx`):**
  - Adicionada `signAdvertiserContractFromPortalAction(contractId)` que valida posse da empresa, vínculo maçônico aprovado, idempotência (`contract_acceptances`), atualiza o mesmo registro `contracts` (`status = 'signed'`) do link administrativo externo e avança `commercial_status` para `aguardando_pagamento`.
- **PORTAL-4 (`/anunciante/pagamentos/page.tsx`):**
  - Bloqueia acesso ao checkout antes da assinatura confirmada (`!hasSignedContract`), mantendo a liberação automática após confirmação do pagamento pelo servidor/webhook Asaas.
- **PORTAL-5 (`/admin/contratacoes/page.tsx`, `admin-contracting-funnel-service.ts`):**
  - Central administrativa com funil de contratações (Em análise, Contratos em preparação, Aguardando assinatura, Aguardando pagamento, Concluídas, Pendências), filtros e acesso direto ao Prontuário 360.

## 3. Migrations & Banco
- **Nenhuma nova migration foi necessária**, pois todos os estados são derivados das tabelas existentes (`businesses`, `business_masonic_links`, `contracts`, `contract_acceptances`, `invoices`, `business_recognitions`). Rollback imediato por reversão do commit/branch sem risco de schema.

## 4. Validação (PORTAL-6)
- `pnpm --filter web typecheck`: **0 erros** (`tsc --noEmit`).
- `pnpm --filter web exec vitest run test/portal-contracting-state.test.ts test/portal-contracting-security-and-flow.test.tsx test/portal-server-guards.test.ts`: **3 arquivos / 11 testes aprovados**.

## 5. Pendências que Exigem Autorização
- Merge da branch `feature/portal-anunciante-contratacao` na `main`, push remoto e deploy em Preview/Produção.

