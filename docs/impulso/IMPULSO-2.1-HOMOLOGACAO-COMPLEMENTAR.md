# IMPULSO-2.1 — Homologação Complementar: Retificação das Regras Comerciais

## 1. Resumo da Retificação
A retificação **IMPULSO-2.1** formaliza que:
1. Não existe classificação comercial de "empresas fundadoras" (`is_founder`) na Conexão Maçônica; o campo legado não participa do algoritmo de rotatividade ou impulsionamento.
2. O selo **Pedra Fundamental** (`is_pedra_fundamental`) concede prioridade exclusivamente nos resultados de busca inteligente (`v_search IS NOT NULL`), sem reserva de posição, prioridade ou vantagem na rotatividade da página principal.
3. Os pesos iniciais do impulsionamento inteligente passam a ser:
   - Déficit de impressões reais: **40%**
   - Tempo sem exposição na primeira página: **35%**
   - Empresa recém-publicada: **15%**
   - Aleatoriedade controlada: **10%**
   - Prioridade comercial por plano: **0%** (desligada por padrão)

## 2. Alterações Aplicadas
- `supabase/migrations/276_business_smart_rotation.sql`: Defaults dos pesos atualizados para `40 / 35 / 0 / 15 / 10`.
- `apps/web/src/lib/directory/smart-rotation-engine.ts` e `smart-rotation-service.ts`: Defaults e fallbacks alinhados para `40 / 35 / 0 / 15 / 10`.
- `apps/web/src/lib/directory/__tests__/smart-rotation-engine.test.ts`: Adicionados Cenários A–F e teste de invariância no modo inteligente.
- `apps/web/src/lib/directory/__tests__/smart-rotation-db.pglite.test.ts`: Adicionado teste de invariância em PostgreSQL real + verificação de preservação de `is_pedra_fundamental` na busca textual.

## 3. Critérios de Aceite Validados
- [x] `is_founder` auditado e isolado fora da rotatividade e do impulsionamento.
- [x] `Pedra Fundamental` sem prioridade na página principal e preservada na busca inteligente.
- [x] Pesos padrão `40 / 35 / 15 / 10 / 0` validados no banco, backend e UI.
- [x] Cenários A–F e invariância validados em TypeScript e PostgreSQL (`PGlite`).
- [x] Operação mantida 100% local, sem commit, push, merge, migration remota ou deploy.

