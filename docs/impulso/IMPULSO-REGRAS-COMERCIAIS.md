# IMPULSO — Regras Comerciais, Auditoria de `is_founder` e Preservação de Métricas

> **Retificação IMPULSO-2.1:** Este documento incorpora a retificação oficial das regras comerciais da plataforma Conexão Maçônica.

## 1. Empresas Fundadoras (`is_founder`) — Auditoria e Política

Não existe classificação comercial de "empresas fundadoras" na Conexão Maçônica.

### Origem e Utilização Atual no Repositório
- **Banco de Dados & Migrations:**
  - Introduzido na `Migration 040` (`040_authority_contracts_and_public_source_containment.sql`, linha 493) via tabela `public.founder_allocations` e função `public._business_is_founder(p_tenant_id, p_business_id)`.
  - Projetado como `is_founder` em RPCs subsequentes (`041`, `042`, `047`, `048`, `055`, `056`, etc.).
  - Na `Migration 259` (`259_smart_search_stage2a.sql`, linhas 109 e 169), `is_founder` passou a ser projetado como alias booleano de `br.recognition_key = 'coluna_de_honra'` e utilizado no `ORDER BY` legado da busca (`is_pedra_fundamental DESC, is_founder DESC`).
- **Serviços e Admin (`apps/web`):** `admin-audit.ts` (`allocateFounderStatusAction`), `admin-approval-service.ts`, `admin-businesses-service.ts`, `company-360-client.tsx`.
- **Web Pública & Busca:** `BusinessCard.tsx`, `DirectoryAllBusinesses.tsx`, `DirectoryLiveSearchBox.tsx`, `DirectoryFavoritesModal.tsx`, `BenefitsDirectoryCards.tsx`, `guia-home.tsx` (inclusive fallback JS), `api/directory/live-search/route.ts`, `public-business-presentation.ts`, `geofencing-service.ts`, `masonic-member-search.ts`.
- **Android & iOS (`apps/mobile`):** `apps/mobile/src/guide-data.ts` (tipagem do DTO recebido das RPCs; não realiza ordenação local por `is_founder`).

### Diretiva no IMPULSO e Recomendação Futura
- `is_founder` **não participa** em nenhuma hipótese do motor de rotatividade (`IMPULSO-1`) nem do impulsionamento inteligente (`IMPULSO-2`).
- Nenhuma coluna, migration histórica ou dado existente foi removido nesta entrega.
- **Recomendação para tarefa separada:** Planejar depreciação gradual do campo `is_founder` nos DTOs públicos e no fallback JS de `guia-home.tsx`, mantendo apenas o selo institucional `coluna_de_honra` onde aplicável.

---

## 2. Pedra Fundamental (`is_pedra_fundamental`)

- **Classificação oficial existente:** Possui benefício de prioridade **exclusivamente nos resultados de busca inteligente** quando houver concorrência entre empresas pertinentes à pesquisa realizada (`v_search IS NOT NULL`).
- **Na rotatividade da página principal (sem pesquisa):**
  - `Pedra Fundamental` **não** concede prioridade na página principal, posição fixa na primeira página, reserva de posições, maior frequência de rotatividade, pontuação adicional no impulsionamento automático, maior probabilidade de sorteio ou isenção de penalidade por repetição consecutiva.
- O selo visual **Pedra Fundamental** e os demais benefícios contratuais da campanha permanecem 100% preservados.

---

## 3. Planos Comerciais e Igualdade na Rotatividade

- **Planos oficiais:** `esquadro` (alias `bronze`), `compasso` (alias `prata`), `acacia` (alias `ouro`).
- **Prioridade comercial por plano:** Desativada por padrão (`consider_plan_priority = false`, peso inicial `0%`).
- Enquanto a prioridade por plano estiver desativada, todas as empresas elegíveis participam da rotatividade em condições comerciais equivalentes, independentemente de `Pedra Fundamental`, data de adesão, `is_founder`, letra inicial ou plano.

---

## 4. Preservação de Busca, Métricas e Campanhas

- **Busca textual (`v_search IS NOT NULL`) e `live_search`:** Preservam integralmente o algoritmo de relevância da Migration 259 (incluindo prioridade de busca da Pedra Fundamental).
- **Ordenação explícita do usuário (`name`, `recent`, `distance`):** Sempre preservada.
- **Rotatividade desativada (`rotation_enabled = false`):** Preserva integralmente o comportamento legado como mecanismo de rollback operacional.
- **Métricas reais:** O sistema nunca insere eventos em `analytics_events` nem altera `businesses.views_count` (Migration 258).
- **Campanhas patrocinadas:** `directory_sponsored_businesses` e `public_directory_home_data` permanecem inalterados.
