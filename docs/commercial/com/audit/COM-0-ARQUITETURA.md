# COM-0 — Arquitetura Alvo e ERD Preliminar

**Base:** `main` @ `a00bfc6` • **Status:** Proposta arquitetural preliminar (sem criação de tabelas ou reserva de números de migration).

---

## 1. Princípios Estruturais
1. **Tenant ≠ Território:** `tenant_id` é a fronteira absoluta de segurança; `territory_id` é o escopo comercial/operacional dentro do tenant.
2. **Lead ≠ Anunciante:** `commercial_leads` nunca cria `businesses` ou `auth.users` automaticamente; a conversão ocorre exclusivamente via referência segura para o onboarding oficial (`/anunciar`).
3. **Disponibilidade separada do Funil:** etapa comercial (`identified` → `won`) e estado de disponibilidade (`free`, `assigned`, `reserved_7d`, `protected_30d`, `contract_locked`, `active_advertiser`) são colunas/máquinas independentes.
4. **Reaproveitamento máximo:** estender `commercial_leads`, `commercial_lead_activities`, `commercial_representatives` e `expansion_regions` em vez de criar estruturas paralelas.
5. **Internacionalização desde a fundação (D07):** `country_code` (ISO 3166-1), `admin_division_code`, `currency_code` (ISO 4217), `timezone` (IANA), `tax_id_type` + `tax_id_normalized` (sem exigir CNPJ fora do Brasil). Mercados estrangeiros desativados por padrão.

---

## 2. Diagrama ERD Preliminar (Evolução sobre a Fundação Existente)

```mermaid
erDiagram
    TENANTS ||--o{ TERRITORIES : "possui"
    TERRITORIES ||--o{ TERRITORIES : "hierarquia opcional"
    TERRITORIES ||--o{ TERRITORY_MEMBERSHIPS : "escopo vigente"
    COMMERCIAL_REPRESENTATIVES ||--o{ TERRITORY_MEMBERSHIPS : "atua em"

    TENANTS ||--o{ COMMERCIAL_IMPORT_BATCHES : "importa"
    COMMERCIAL_IMPORT_BATCHES ||--o{ COMMERCIAL_IMPORT_ROWS : "rastreia"
    COMMERCIAL_IMPORT_ROWS }o--o| COMMERCIAL_LEADS : "cria ou associa"

    TENANTS ||--o{ COMMERCIAL_LEADS : "carteira"
    TERRITORIES ||--o{ COMMERCIAL_LEADS : "territorio"
    COMMERCIAL_LEADS ||--o{ COMMERCIAL_LEAD_ACTIVITIES : "trilha D05"
    COMMERCIAL_LEADS ||--o{ COMMERCIAL_AVAILABILITY_EVENTS : "7d/30d/D06"
    COMMERCIAL_LEADS }o--o| BUSINESSES : "vinculo apos contratacao"

    EXPANSION_REGIONS ||--o{ EXPANSION_LEADS : "CRM territorial"
    EXPANSION_LEADS ||--o{ EXPANSION_LEAD_EVENTS : "historico"

    COMMERCIAL_POLICY_VERSIONS ||--o{ COMMERCIAL_POLICY_SIMULATIONS : "sandbox D10"
    COMMERCIAL_ATTRIBUTIONS }o--o| COMMERCIAL_POLICY_SNAPSHOTS : "imutavel"
    COMMERCIAL_FINANCIAL_EVENTS ||--o{ COMMERCIAL_LEDGER_ENTRIES : "idempotente"
```

---

## 3. Fronteiras de Transação e Concorrência
- **Claim / Reserva (7d) e Proteção (30d):** executados em função SQL transacional com `SELECT ... FOR UPDATE` sobre `commercial_leads` + verificação em tempo real de `availability_expires_at <= now()` (mesmo que o job de expiração atrase, a disponibilidade é avaliada no ato da consulta/claim).
- **Registro de visita de outro sócio (D05):** `commercial_lead_activities` registra obrigatoriamente `actor_user_id` (quem digitou), `credited_representative_id` (sócio creditado), `occurred_at` (data real da visita), `recorded_at` (`now()`) e `reason`.
- **Importação idempotente (COM-2A):** `checksum_sha256` + `idempotency_key` por lote; dedup conservador por `(tenant_id, country_code, tax_id_type, tax_id_normalized)` para match forte; telefone/nome/cidade apenas sinalizam revisão manual sem mesclagem automática.
- **Transição de contatos anteriores (D06):** importados com `historical_review_status = 'pending_approval'`; a janela de 30 dias só inicia após registro formal de `policy_approved_at` e validação individual.
- **Simulação financeira (D10):** armazenada em tabelas/namespace de simulação totalmente isolados de `commercial_financial_events`, `commercial_ledger_entries` e `commercial_payouts`, sem disparo de webhooks ou repasses reais.

---

## 4. Feature Flags (Padrão do Repositório — Todas OFF por Padrão)
- Existente: `FEATURE_COMMERCIAL_MODULE_ENABLED` (`apps/web/src/lib/commercial/feature-flag.ts`)
- Novas propostas (desligadas por padrão até homologação de cada gate):
  - `FEATURE_COM_CRM_PORTFOLIO_ENABLED` (COM-2A..F — importação, carteira compartilhada, visitas e proteção 7/30d)
  - `FEATURE_COM_TERRITORIAL_CRM_ENABLED` (COM-3 — CRM de expansão e exclusividade opcional)
  - `FEATURE_COM_POLICY_SIMULATOR_ENABLED` (COM-6 — motor de simulação isolado)
  - `FEATURE_COM_FINANCIAL_REAL_ENABLED` (COM-7/8 — bloqueada/NO-GO até aprovação societária)

---

## 5. Pontos Não Decididos (Para Alinhamento Antes de COM-1 / COM-2E)
1. **Regra exata de corte dos prazos 7d / 30d:** corridos exatos (`+ 7 days` / `+ 30 days` em UTC) ou fim do dia (`23:59:59`) no fuso do território (`America/Bahia`)?
2. **Eventos elegíveis de "evolução comprovada"** que renovam a proteção por +30 dias e qual autoridade pode conceder prorrogação excepcional.
3. **Data oficial de aprovação (marco D06)** para iniciar a janela de 30 dias dos contatos históricos de Eduardo, Henrique e Douglas.
4. **Percentuais financeiros e remuneração de expansão (D09/D10):** permanecem em minuta/simulação; aprovação societária pendente.

