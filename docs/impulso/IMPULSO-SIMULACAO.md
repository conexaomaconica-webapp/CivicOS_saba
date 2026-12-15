# IMPULSO — Simulação de Distribuição e Cenários de Invariância (Dados Sintéticos)

> **Aviso:** Todas as simulações utilizam dados sintéticos exclusivamente em ambiente de testes (`smart-rotation-engine.test.ts` e `smart-rotation-db.pglite.test.ts`), sem gerar impressões ou visualizações comerciais reais.

## 1. Cenários Multi-Escala (5 a 10.000 empresas)
- Volumes testados: `5`, `12`, `24`, `30`, `36`, `50`, `100`, `1.000` e `10.000` empresas (`page_size = 12`, intervalo `3h`).
- Horizontes: `24h` (8 ciclos), `7 dias` (56 ciclos) e `30 dias` (240 ciclos).
- **Resultado:** `100%` de cobertura da 1ª página em 30 dias para conjuntos `<= 100` empresas; latência estável até `10.000` empresas.

## 2. Cenários Obrigatórios IMPULSO-2.1 (36 empresas / 12 posições / 3 ciclos / Modo Equilibrado)
- **Cenário A:** 36 empresas Pedra Fundamental -> `100%` cobertura, `1` aparição por empresa, `0` repetições consecutivas.
- **Cenário B:** 30 Pedra Fundamental + 6 comuns -> `100%` cobertura, `1` aparição por empresa, ordem idêntica ao Cenário D.
- **Cenário C:** 6 Pedra Fundamental + 30 comuns -> `100%` cobertura, `1` aparição por empresa, ordem idêntica ao Cenário D.
- **Cenário D:** 36 empresas sem Pedra Fundamental -> `100%` cobertura, `1` aparição por empresa.
- **Cenário E:** 36 empresas com combinações variadas de `is_founder` e `is_pedra_fundamental` -> ordem idêntica ao Cenário D.
- **Cenário F:** 36 empresas distribuídas entre `esquadro`, `compasso` e `acacia` com prioridade comercial desligada -> ordem idêntica ao Cenário D.

## 3. Teste de Invariância (TypeScript e PostgreSQL)
- Alterando exclusivamente `is_founder` (`coluna_de_honra`), `is_pedra_fundamental` (`pedra_fundamental`) e planos com prioridade desligada, a ordenação gerada permanece **100% idêntica** tanto no motor TypeScript (`smart-rotation-engine.ts`) quanto no PostgreSQL (`276_business_smart_rotation.sql` via `PGlite`).
