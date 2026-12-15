# IMPULSO-2 — Algoritmo de Impulsionamento Inteligente

## 1. Fórmula de Pontuação Normalizada

Cada critério ativo é normalizado no intervalo `[0, 1]` antes da ponderação:

$$\text{Score}(b) = \frac{\sum_{k \in \text{ativos}} w_k \cdot n_k(b)}{\sum_{k \in \text{ativos}} w_k} - P_{\text{consecutivo}}(b)$$

### Pesos Iniciais Oficiais (IMPULSO-2.1 — Soma = 100%)
1. **Déficit de impressões reais (`40%`):** Baseado em `analytics_events` (`event_name = 'search_impression'`, peso `1.5` para `origin = 'home'` e `1.0` demais) na janela configurada (`1, 3, 7, 15, 30` dias), dividido pelos dias efetivos de publicação na janela.
2. **Tempo sem exposição na primeira página (`35%`):** Ciclos decorridos desde `last_first_page_cycle_number` em `business_rotation_history`, com proteção contra ausência prolongada.
3. **Empresa recém-publicada (`15%`):** Decaimento linear de `1.0` a `0.0` durante `new_business_priority_days` (padrão `15` dias) a partir de `COALESCE(published_at, created_at)`. Edições cadastrais não reiniciam o benefício.
4. **Aleatoriedade controlada (`10%`):** Hash determinístico (`md5(seed || ':' || business_id)` / FNV-1a) estável durante todo o ciclo.
5. **Prioridade comercial por plano (`0%`):** **Desativada por padrão** (`consider_plan_priority = false`, peso `0%`). Mantida configurável para validação comercial futura (`esquadro: 1.0`, `compasso: 1.5`, `acacia: 2.0`), normalizada em `[0, 1]` para nunca excluir planos inferiores.

> **Regra de Invariância:** `is_pedra_fundamental` e `is_founder` **nunca** integram direta ou indiretamente a pontuação.

### Regras de Proteção
- **Redistribuição proporcional:** Se um critério estiver desativado ou não houver dados confiáveis de impressões no período, seu peso é redistribuído proporcionalmente entre os critérios ativos (sem divisão por zero).
- **Penalidade consecutiva (`avoid_consecutive_first_page`):** Aplica `-0.35` (ou `-500` no modo equilibrado) quando `eligible_count > first_page_size` e a empresa esteve na 1ª página do ciclo imediatamente anterior.
- **Diversificação de segmentos (`diversify_segments`):** Reordenação suave por *buckets* de categoria (`(cat_rank - 1) / 2`) para espalhar segmentos na 1ª página sem excluir nenhuma empresa.
