# COM-0 — Plano Revisado de Gates (COM-1 a COM-9)

**Premissa:** Nenhum número de migration é reservado neste documento. Toda migration será numerada somente no início da execução autorizada de cada gate, após conferência do `HEAD` e do banco oficial.

---

## 1. Sequência Recomendada e Primeira Entrega Operacional (P0)

| Gate | Escopo | Reaproveitamento da Base Atual | Critério de Aceite Principal |
|---|---|---|---|
| **COM-1** | Fundação territorial, escopos vigentes, internacionalização (D07), flags off, RLS + testes negativos | Estende `commercial_access_grants`, `commercial_representatives` e `expansion_regions` | RLS multi-tenant/regional provado em PostgreSQL/PGlite; 0 regressão em Gates 1A–1E |
| **COM-2A** | Importação XLSX/CSV com prévia, mapeamento, dedup conservador e lote idempotente | Reusa `xlsx` já instalado; grava em `commercial_leads` (sem criar `businesses`) | Prévia não grava; reimportação não duplica; linhas inválidas isoladas |
| **COM-2B** | Carteira compartilhada (D01), busca, paginação, filtros, tabela/Kanban | Evolui `/comercial/leads` | Busca rápida, estados de funil e disponibilidade separados |
| **COM-2C** | Atribuições em massa/individual, assumir, transferir e locks transacionais | Estende `leads-service.ts` | Concorrência de 2 claims simultâneos garante 1 único titular |
| **COM-2D** | Registro de visitas mobile-first + registro em nome de outro sócio (D05) | Estende `commercial_lead_activities` | Trilha `actor_user_id` + `credited_representative_id` + motivo obrigatórios |
| **COM-2E** | Máquina de disponibilidade: reserva 7d (D02), proteção 30d (D03), liberação automática (D04) e transição D06 | Novo serviço transacional + job idempotente | Avaliação em tempo real no claim; bloqueio preservado se contrato/checkout ativo |
| **COM-2F** | Agenda, alertas segmentados e indicadores operacionais | Reusa notificações do projeto | Indicadores reais de visitas/empresas únicas/conversão; zero dados fictícios |
| **COM-3** | CRM de Expansão Territorial + exclusividade opcional com metas (D08) + preparo D09 | Evolui `/admin/expansao` e `268_expansion_regional_module.sql` | Candidatura não ativa gestor; sobreposição de exclusividade bloqueada |
| **COM-4** | Integração segura com Portal do Anunciante (`/anunciar`, contratos, Asaas) | Reusa `referral-claim-service.ts` e webhooks Asaas (`133`/`213`) | Token opaco sem PII na URL; 0 regressão no Portal do Anunciante |
| **COM-5** | Evolução do Portal Comercial responsivo (`/representante/*`) | Reusa `/representante/*` (1C.2/1C.3/1E) | Visão por vínculo/território sem vazamento de equipe |
| **COM-6** | Motor de Política Versionada + Simulador isolado (D10) | Estende `230`/`243` em store de simulação separado | Simulação 100% isolada; zero lançamento real |
| **COM-7/8** | Comissões, repasses e gestão financeira/societária | **NO-GO até aprovação formal dos sócios** | Aprovação societária registrada + conciliação exata |
| **COM-9** | Homologação ampliada e ativação internacional por país | **NO-GO até gate específico por país** | Validação fiscal, legal, moeda e gateway por país |

---

## 2. Estratégia Incremental e Rollback
- Todas as novas telas e rotas nascem protegidas por feature flags **OFF por padrão**.
- Cada gate gera migration estritamente aditiva (`ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`) com script de rollback testado que **não destrói dados preexistentes** de Gates 1A–1E ou `expansion_*`.
- **Primeira entrega operacional (P0):** `COM-1` + `COM-2A..F` + registro inicial de contatos de `COM-3`, liberada inicialmente apenas aos 3 sócios (Eduardo, Henrique e Douglas), sem depender da aprovação financeira.

