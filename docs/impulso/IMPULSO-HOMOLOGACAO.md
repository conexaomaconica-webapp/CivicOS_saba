# IMPULSO — Checklist de Homologação e Ativação Gradual

## Checklist Técnico
- [x] Diagnóstico técnico concluído (`IMPULSO-0-DIAGNOSTICO.md`).
- [x] Todas as funcionalidades novas desligadas por padrão.
- [x] Ordenação original preservada com recurso desligado.
- [x] Painel administrativo `/admin/visibilidade` implementado com auditoria.
- [x] Paginação estável (`p_rotation_cycle_id`) implementada.
- [x] Busca inteligente e filtros preservados.
- [x] Métricas reais (`analytics_events`, Migration 258 `views_count`) preservadas.
- [x] Rollback preparado e validado em ambiente local (`PGlite`).

## Estratégia de Ativação Gradual Recomendada
1. **Fase 1 (Shadow / Prévia):** Aplicar migration em staging/produção mantendo `rotation_enabled = false`. Validar `/admin/visibilidade` usando **Visualizar prévia**.
2. **Fase 2 (Rotatividade Equilibrada na Home):** Ativar `rotation_enabled = true` com `smart_boost_enabled = false`, `apply_on_home = true`, `apply_on_directory_without_search = false`, `renewal_interval_hours = 3`.
3. **Fase 3 (Impulsionamento Inteligente sem Peso de Plano):** Ativar `smart_boost_enabled = true` mantendo `consider_plan_priority = false`.
4. **Fase 4 (Validação Comercial):** Após aprovação comercial, avaliar ativação de `consider_plan_priority = true` com multiplicadores validados.

