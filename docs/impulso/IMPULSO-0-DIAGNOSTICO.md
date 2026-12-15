# IMPULSO-0 — Diagnóstico Técnico: Listagem, Ordenação e Métricas de Empresas

## 1. Sumário Executivo

Este documento consolida o diagnóstico técnico da arquitetura atual de listagem, ordenação, paginação, busca, cache e telemetria de empresas na plataforma **Conexão Maçônica (CivicOS SABA)**, cobrindo **Web Desktop**, **Web Mobile**, **Aplicativo Android**, **Aplicativo iOS** e **Banco de Dados (Supabase/PostgreSQL)**.

O diagnóstico confirma que a repetição persistente das mesmas empresas nas primeiras posições decorre da cláusula `ORDER BY` determinística e estática da RPC `public.public_businesses_search` (definida na versão mais recente em `supabase/migrations/259_smart_search_stage2a.sql`), que ordena exclusivamente por reconhecimentos (`is_pedra_fundamental`, `is_founder`), tier do plano (`acacia`/`ouro` > `compasso`/`prata` > `esquadro`/`bronze`) e desempate alfabético (`name ASC, id ASC`). Como resultado, empresas com o mesmo nível permanecem indefinidamente ordenadas de A a Z, impedindo que empresas das páginas seguintes alcancem a primeira página sem busca explícita.

---

## 2. Arquitetura Atual e Fluxo de Carregamento

### 2.1 Web Desktop e Web Mobile (`apps/web`)

Todas as rotas públicas de listagem operam com renderização dinâmica no servidor (`export const dynamic = 'force-dynamic'` e `revalidate = 0`), sem uso de `unstable_cache` ou ISR para listagem de empresas:

| Rota / Módulo | Arquivo | Comportamento Principal |
| :--- | :--- | :--- |
| Home principal (`/`) | `apps/web/src/app/(public)/page.tsx` | Alterna entre `<LandingHome />` e `<GuiaHomePage />` via `isHomeSwitchActive()`. |
| Guia Home (`/guia`) | `apps/web/src/app/(public)/guia/page.tsx` | Redireciona para `/` se `home-switch` ativo; caso contrário renderiza `<GuiaHomePage />`. |
| Implementação da Home do Guia | `apps/web/src/app/(public)/guia/guia-home.tsx` | Carrega `directory_home_settings` (`default_page_size`, padrão `12`, clamp `1..100`) e executa em paralelo `public_directory_home_data` e `public_businesses_search`. Possui fallback JS direto na tabela `businesses` se `public_businesses_search` retornar vazio com query vazia. |
| Guia Empresarial (`/guia/empresas`) | `apps/web/src/app/(public)/guia/empresas/page.tsx` | Suporta filtros avançados (`state`, `city`, `category`, `subcategory`, `relationships`, `recognitions`, `plans`, `verified`, `lat`/`lng`/`distance`, `sort`, `page`, `page_size` com opções `12`, `24`, `48` em `BusinessResultsToolbar.tsx`). Enriquece `views_count` via `resolveCanonicalViewsCountsMap`. |
| Live Search (`/api/directory/live-search`) | `apps/web/src/app/api/directory/live-search/route.ts` | Chama `public_businesses_search` com `p_sort: 'relevance'`, `p_page: 1`, `p_page_size: limit` (padrão `6`, máx `12`). |
| Cards e Lista | `BusinessCard.tsx`, `BusinessListCard.tsx`, `DirectoryAllBusinesses.tsx`, `DirectorySponsored.tsx` | `BusinessCard` e `BusinessListCard` acoplam `useSearchImpression` para telemetria de impressão quando >= 50% do card entra no viewport. |

### 2.2 Aplicativos Móveis — Android e iOS (`apps/mobile`)

- **Carregamento principal:** `loadMobileGuideHomeDataFromDirectSupabase` em `apps/mobile/src/guide-data.ts` (linhas 370–440) executa em paralelo:
  1. `POST /rest/v1/rpc/public_directory_home_data` (`p_host`, `p_city`)
  2. `POST /rest/v1/rpc/public_businesses_search` (`p_host`, `p_query`, `p_city`, `p_category_slug`, `p_verified`, `p_has_benefits`, `p_sort: 'relevance'`, `p_page: 1`, `p_page_size: 100`)
  3. `POST /rest/v1/rpc/public_directory_categories`
  4. `GET https://www.conexaomaconica.com.br/api/mobile/guide?page_size=100&_t=<timestamp>` (`cache: 'no-store'`, BFF em `apps/web/src/app/api/mobile/guide/route.ts`).
- **Ordenação local:** `sortBusinessesBySearchRelevance` (`apps/mobile/src/guide-data.ts`, linhas 1629–1645) **só reordena localmente quando há termo de pesquisa (`normQ` não vazio)**. Sem pesquisa, retorna `[...list]` preservando integralmente a ordem recebida do backend.
- **Paginação e cache:** Os apps solicitam `page_size = 100` em página única (`p_page: 1`) e utilizam `_t=Date.now()` + `cache: 'no-store'` no BFF.
- **Identificação de plataforma:** `apps/mobile/src/mobile-analytics.ts` envia `X-Client-Platform: mobile_app` apenas para `/api/analytics/track`. As chamadas diretas ao Supabase REST (`/rest/v1/rpc/public_businesses_search`) não enviam header customizado de plataforma (o BFF `/api/mobile/guide` sim é exclusivo para mobile, e o CORS atual em `route.ts` aceita `Content-Type, Authorization, X-Client-Version`).

---

## 3. Motivo da Ordenação Repetitiva

Na função `public.public_businesses_search` (`supabase/migrations/259_smart_search_stage2a.sql`, linhas 295–311), quando `v_search IS NULL` e `v_sort = 'relevance'` (cenário padrão da Home e do App):

```sql
ORDER BY
  CASE WHEN v_search IS NOT NULL AND v_sort = 'relevance' THEN relevance_score END ASC,
  CASE WHEN v_sort = 'distance' THEN distance_km END ASC NULLS LAST,
  CASE WHEN v_sort = 'name_asc' OR v_sort = 'name' THEN name END ASC,
  CASE WHEN v_sort = 'name_desc' THEN name END DESC,
  CASE WHEN v_sort = 'recent' THEN created_at END DESC,
  is_pedra_fundamental DESC,
  is_founder DESC,
  CASE lower(plan_code)
    WHEN 'acacia' THEN 3
    WHEN 'ouro' THEN 3
    WHEN 'compasso' THEN 2
    WHEN 'prata' THEN 2
    ELSE 1
  END DESC,
  name ASC, id ASC
LIMIT v_page_size OFFSET v_offset
```

1. **Ausência de rotação temporal/cíclica:** A ordenação é estática.
2. **Desempate alfabético fixo:** Empresas do mesmo grupo ordenam por `name ASC, id ASC`. Empresas iniciadas por letras finais (M–Z) ficam presas nas páginas 2+ permanentemente.
3. **Fallback em `guia-home.tsx`:** O fallback JS (linhas 176–263) também ordena estaticamente por peso de plano + `name`.

---

## 4. Banco de Dados, Planos, Território e Agendamento

### 4.1 Tabelas e Elegibilidade
- **`public.businesses`**: Contém `tenant_id`, `slug`, `name`, `is_active`, `publication_status` (`'published'`), `published_at` (populada na publicação oficial em `092_approval_dossier_360_rpc.sql`), `plan_tier` (default `'esquadro'`, constraint `'esquadro' | 'compasso' | 'acacia'` na Migration 150/267), `views_count` (Migration 258).
- **`public.subscriptions` + `plan_versions` + `plans`**: Resolvem `effective_plan.plan_code` para assinaturas `'active'`, `'trailing'`, `'trialing'`.
- **`public.business_locations`**: Armazena `state`, `city`, `latitude`, `longitude`, `is_headquarters`.
- **`public.business_categories` + `categories`**: Vinculam segmentos/categorias.
- **`public.business_recognitions`**: Armazena `pedra_fundamental` e `coluna_de_honra` (`is_founder`).
- **`public.directory_sponsored_businesses`**: Alimenta a seção de patrocinados em `public_directory_home_data`.
- **`public.expansion_regions`**: Módulo regional (`268_expansion_regional_module.sql`) vinculado a `tenant_id` e `state_code`.

### 4.2 Planos Comerciais e Reconhecimentos
- **Planos oficiais:** `esquadro` (básico), `compasso` (intermediário), `acacia` (topo). Aliases legados tratados na busca: `bronze` -> `esquadro`, `prata` -> `compasso`, `ouro` -> `acacia`.
- **Selos de honra:** `pedra_fundamental`, `fundadora` e `coluna_de_honra` são reconhecimentos institucionais independentes dos planos comerciais (conforme `AGENTS.md`).

### 4.3 Infraestrutura de Agendamento e Configurações
- **Cron:** `vercel.json` não possui crons configurados; `pg_cron` foi usado em caráter *best-effort* na Migration 039 (com fallback quando a extensão não está disponível). Portanto, o motor deve suportar **geração determinística sob demanda com `pg_advisory_xact_lock`** (idempotente e resistente a concorrência), além de permitir acionamento manual ou por cron externo/pg_cron quando disponível.
- **Configurações e Auditoria:** `tenant_settings` (usado na Migration 258 para `analytics_views_policy`) e `admin_audit_logs` (usado nas Server Actions administrativas e RPCs de governança).

---

## 5. Diagnóstico de Cobertura das Métricas (`analytics_events`)

A tabela `public.analytics_events` (`018_analytics_audit.sql`) possui:
`id`, `tenant_id`, `event_name`, `business_id`, `pseudonymous_subject_id`, `metadata (JSONB)`, `created_at`, além da coluna `source` adicionada posteriormente.

### 5.1 Impressões de Cards (`search_impression`) vs Visualizações (`view` / `views_count`)
- **Visualizações de perfil (`view`):** Geridas pela **Migration 258**, que sincroniza `businesses.views_count` via triggers ACID (`fn_prevent_duplicate_view_cycle`, `fn_sync_business_views_count`). **Não devem ser confundidas com impressões de cards.**
- **Impressões de cards (`search_impression`):**
  - Capturadas na Web por `useSearchImpression` (`IntersectionObserver` com `threshold: 0.5`, deduplicação em `sessionStorage` por sessão, envio em lote para `/api/analytics/track` -> `trackSearchImpressionsAction`).
  - Gravam em `analytics_events` com `event_name = 'search_impression'`, `tenant_id`, `business_id`, `pseudonymous_subject_id` (hash IP+UA), `source = 'directory_list'`, `created_at`.

### 5.2 Lacunas Identificadas nas Impressões
| Dado Solicitado | Situação Atual em `search_impression` | Impacto / Tratamento no IMPULSO |
| :--- | :--- | :--- |
| Empresa (`business_id`) | Presente | Uso direto. |
| Data e horário (`created_at`) | Presente | Uso direto para janela de 1/3/7/15/30 dias. |
| Tenant (`tenant_id`) | Presente | Isolamento estrito por tenant. |
| Sessão (`pseudonymous_subject_id`) | Presente (hash IP+UA na Web) | Uso direto quando disponível. |
| Origem / Página principal | Limitado (`source` fixo em `'directory_list'` na Web) | Enriquecer `metadata` na Web com `origin` (`home` vs `guia_empresas`), `page_number`, `card_position`, `platform`, `city`/`state`. |
| Posição do card | Ausente | Passar `cardPosition` opcional no `useSearchImpression` sem alterar assinatura obrigatória. |
| Número da página | Ausente | Passar `pageNumber` opcional no `useSearchImpression`. |
| Plataforma de origem | Ausente em `search_impression` | Web pode enviar `web_desktop` / `web_mobile`; Mobile (`mobile-analytics.ts`) ainda não emite `search_impression`. |
| Região / Cidade | Ausente em `search_impression` | Enriquecer `metadata` quando filtro territorial estiver ativo. |
| Cards patrocinados modo `logos` | `SponsoredMarqueeLogoItem` não usa `useSearchImpression` | Mantido separado (seção patrocinada não entra na fila de rotatividade orgânica). |

> **Conclusão de Métricas:** Reutilizar `public.analytics_events` (`event_name = 'search_impression'`) sem criar uma segunda tabela de métricas comerciais, tratando com fallback seguro (rotação equilibrada + histórico de distribuição) quando impressões da página principal ou de determinada plataforma ainda forem escassas.

---

## 6. Impacto nos Aplicativos e Compatibilidade

- **Necessidade de atualização imediata dos aplicativos:** **Não obrigatória.** Como `apps/mobile/src/guide-data.ts` chama `public_businesses_search` e `/api/mobile/guide` e não reordena os resultados quando não há busca textual (`normQ` vazio), toda a rotatividade e priorização implementadas no backend funcionam imediatamente no Android e iOS sem exigir publicação nas lojas.
- **Compatibilidade de contrato:** A assinatura existente de `public_businesses_search` deve permanecer 100% retrocompatível (novos parâmetros apenas com `DEFAULT NULL` ou retorno adicional opcional não-destrutivo como `rotation_cycle_id` no objeto raiz do JSONB).
- **Limitação observada no Mobile:** O app busca `p_page: 1, p_page_size: 100` em chamada única; portanto, não sofre com troca de ciclo entre páginas 1 e 2 atualmente, mas também não envia header `X-Client-Platform` nas chamadas diretas ao PostgREST (`/rest/v1/rpc/public_businesses_search`). Caso o administrador deseje desativar a rotatividade especificamente para Android/iOS via backend, o endpoint BFF `/api/mobile/guide` pode repassar a plataforma, enquanto chamadas diretas ao RPC sem header de plataforma recebem o comportamento padrão configurado para clientes móveis ou compatíveis.

---

## 7. Estratégia Proposta, Riscos e Rollback

1. **Desligado por padrão:** Todas as chaves (`rotation_enabled`, `smart_boost_enabled`, `plan_priority_enabled`) iniciam como `false`. Com `rotation_enabled = false`, `public_businesses_search` executa exatamente a ordenação original da Migration 259.
2. **Tabelas dedicadas:**
   - `public.business_rotation_settings` (configuração por `tenant_id` com RLS restrito a admins).
   - `public.business_rotation_cycles` (ciclos determinísticos por `tenant_id`, escopo/contexto territorial e versão, com expiração e proteção contra concorrência via `pg_advisory_xact_lock`).
   - `public.business_rotation_items` (posição calculada por ciclo, sem expor scores internos em RPCs públicas).
   - `public.business_rotation_history` (histórico agregado de oportunidades de exposição por empresa/contexto para justiça distributiva, separado das métricas reais de `analytics_events`).
3. **Paginação estável:** O retorno de `public_businesses_search` inclui `rotation_cycle_id` no JSONB raiz; a Web pode enviá-lo na página 2+ (`p_rotation_cycle_id`), garantindo que o usuário não veja duplicidades ou saltos se o ciclo virar durante a navegação. Ciclos anteriores permanecem consultáveis pelo período de graça (retenção configurada) e só são ignorados se o administrador desligar a rotatividade.
4. **Riscos e Mitigações:**
   - *Risco:* Mudança de elegibilidade durante o ciclo (empresa suspensa/desativada). *Mitigação:* `JOIN` em tempo real com os filtros de elegibilidade de `businesses` antes de paginar, removendo imediatamente empresas inelegíveis mesmo dentro de um ciclo ativo.
   - *Risco:* Concorrência na virada do ciclo. *Mitigação:* `pg_advisory_xact_lock` por `(tenant_id, context_hash)` e fallback para o último ciclo válido ou ordenação original.
5. **Rollback:** Script dedicado em `supabase/migrations/rollbacks/` (fora da pasta de migrations executáveis) restaurando a versão exata da `public_businesses_search` (Migration 259) e removendo as tabelas/funções de rotatividade sem tocar em `businesses.views_count` ou `analytics_events`.

