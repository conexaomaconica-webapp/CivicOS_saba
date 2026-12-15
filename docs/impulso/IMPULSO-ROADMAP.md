# IMPULSO — Roadmap de Etapas Futuras (Fora do Escopo Atual)

> As etapas abaixo **não foram implementadas** nesta entrega; a arquitetura atual foi preparada para suportá-las de forma incremental.

## IMPULSO-3 — Dashboard Avançado de Visibilidade
- Gráficos comparativos de oportunidades de exposição (`business_rotation_history`) vs impressões reais (`analytics_events`) e visualizações (`businesses.views_count`).
- Diagnóstico por segmento, cidade e faixa de horário.
- Enriquecimento de `search_impression` no app móvel (`apps/mobile/src/mobile-analytics.ts`) com `card_position`, `page_number`, `origin` e `platform`.

## IMPULSO-4 — Impulsionamento Manual, Cortesias e Campanhas
- Regras temporárias de impulsionamento manual por empresa/categoria/cidade com data de início e fim.
- Cortesias comerciais auditadas e integração com campanhas patrocinadas (`directory_sponsored_businesses`).

## IMPULSO-5 — Comercialização de Destaques e Portal do Anunciante
- Pacotes e add-ons de visibilidade contratáveis no Portal do Anunciante.
- Relatórios de transparência de exposição no painel do anunciante sem expor scores internos de concorrentes.

