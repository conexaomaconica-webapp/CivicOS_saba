# IMPULSO — Estratégia e Cobertura de Testes

## 1. Suítes Criadas
- **Motor Puro & Simulações (`apps/web/src/lib/directory/__tests__/smart-rotation-engine.test.ts`):**
  - Validação de defaults (tudo desligado por padrão), dependência `rotation_enabled => smart_boost_enabled`, soma de pesos = 100%, normalização de planos.
  - Cobertura de 36 empresas em 3 ciclos (100% na 1ª página), determinismo, conjuntos `< 12`, `= 12` e `> 12`.
  - Priorização de baixa exposição, recém-publicadas com decaimento linear, ausência de métricas sem divisão por zero, diversificação de segmentos.
  - Simulações sintéticas de 5 a 10.000 empresas em janelas de 24h, 7d e 30d.
- **Banco de Dados Real em PGlite (`apps/web/src/lib/directory/__tests__/smart-rotation-db.pglite.test.ts`):**
  - Execução real da `supabase/migrations/276_business_smart_rotation.sql`.
  - Preservação da ordenação original com rotatividade desligada.
  - Cobertura de 36 empresas em 3 ciclos, paginação estável via `p_rotation_cycle_id` durante virada de ciclo, remoção imediata de empresa desativada no meio do ciclo.
  - Preservação de busca textual e ordenação alfabética.
  - Verificação de zero inserções artificiais em `analytics_events`.
  - `EXPLAIN ANALYZE` e validação completa do script de rollback (`276_business_smart_rotation_rollback.sql`).

## 2. Validação do Repositório
- `pnpm --filter web typecheck`
- `pnpm --filter mobile typecheck`
- `pnpm --filter web exec vitest run`
- `pnpm --filter mobile test`
- `pnpm --filter web build`

