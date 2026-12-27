# Matriz de Aderência — Minuta de Política Comercial (Conexão Maçônica)

> **AVISO IMPORTANTE:** Este documento é estritamente um **alinhamento documental preparatório** para os gates financeiros futuros. **Não representa aprovação societária** e **não ativa nenhum motor financeiro, comissão ou remuneração** no sistema atual.

## 1. Parâmetros e Cenários Registrados para Gates Financeiros Futuros

| # | Regra / Cenário (Minuta) | Valor / Regra Proposta | Requisito Técnico Futuro | Status Atual |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Participação nos resultados | Eduardo 20%, Henrique 40%, Douglas 40% | Parâmetro versionado por sócio/entidade (sem hardcode) | Documentado (OFF) |
| 2 | Remuneração operacional de cadastro | 20% (base de cálculo e renovações pendentes de ratificação) | Regra parametrizável c/ flag de incidência em renovações | Pendente ratificação |
| 3 | Fundo financeiro e comercial | 15% | Alocação contábil configurável por versão de política | Documentado (OFF) |
| 4 | Reserva mínima proposta | 5% | Regra de retenção mínima configurável | Documentado (OFF) |
| 5 | Limite ordinário de comissões | 10% | Trava rígida (`max_commission_pct`) na soma dos beneficiários | Documentado (OFF) |
| 6 | Venda direta | 10% | 1 beneficiário (`seller`) | Documentado (OFF) |
| 7 | Venda compartilhada | 5% + 5% | Múltiplos beneficiários (`co_sellers`) | Documentado (OFF) |
| 8 | Indicação e fechamento | 2% + 8% | Beneficiários `referrer` (2%) + `closer` (8%) | Documentado (OFF) |
| 9 | Representante e gestor | 7% + 3% | Hierarquia territorial COM-1 (`rep` 7% + `manager` 3%) | Documentado (OFF) |
| 10 | Representante, gestor e indicador | 5% + 3% + 2% | Split triplo respeitando teto de 10% | Documentado (OFF) |
| 11 | Gestor em venda própria indicada | 8% + 2% | `manager_closer` (8%) + `referrer` (2%) | Documentado (OFF) |
| 12 | Renovação individual | 5% | Evento `subscription_renewal` c/ atuação | Documentado (OFF) |
| 13 | Renovação local compartilhada | 2,5% + 2,5% | Split duplo em renovação | Documentado (OFF) |
| 14 | Renovação regional | 3% + 2% | Split representante/gestor em renovação | Documentado (OFF) |
| 15 | Upgrade | 10% sobre o adicional efetivamente recebido, mediante atuação comercial | Cálculo sobre delta líquido recebido + vínculo de atividade COM-2D | Documentado (OFF) |
| 16 | Contratação ou renovação espontânea | 0% | Sem atribuição comercial ativa = comissão zero | Documentado (OFF) |
| 17 | Apuração | Mensal | Fechamento por competência (`YYYY-MM`) | Documentado (OFF) |
| 18 | Repasse proposto | Até dia 10 | Calendário de repasse configurável | Documentado (OFF) |
| 19 | Revisão da política | Após 90 dias | Campo `review_at` / vigência versionada | Documentado (OFF) |

## 2. Requisitos Arquiteturais Obrigatórios do Futuro Motor Financeiro
- Suporte nativo a **múltiplos beneficiários** por evento financeiro.
- **Políticas parametrizáveis, versionadas e com vigência** (`valid_from`, `valid_until`).
- **Snapshots imutáveis** no momento do fechamento/recebimento (alterações futuras nunca recalculam retroativamente).
- **Modo simulação** obrigatório antes de qualquer ativação real, com trilha completa de auditoria.
- **Estado atual:** novas comissões, remuneração de expansão e transição histórica D06 permanecem **desativadas**.

