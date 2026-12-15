# IMPULSO — Plano de Rollback

## 1. Rollback Instantâneo via Painel Administrativo (Sem Deploy)
1. Acessar `/admin/visibilidade`.
2. Desligar **Ativar rotatividade automática** e clicar em **Salvar configurações**.
3. O sistema desliga automaticamente o impulsionamento inteligente, invalida ciclos ativos/anteriores e restaura imediatamente a ordenação original da Migration 259.

## 2. Rollback de Banco de Dados
Executar o script dedicado fora de `supabase/migrations/`:
- `supabase/rollbacks/impulso/276_business_smart_rotation_rollback.sql`

O script:
- Remove as funções `public_businesses_search` (21 parâmetros), `ensure_business_rotation_cycle`, `_rotation_hash_unit` e `_rotation_context_key`.
- Remove as tabelas `business_rotation_history`, `business_rotation_items`, `business_rotation_cycles` e `business_rotation_settings`.
- Restaura a assinatura original (18 parâmetros) de `public.public_businesses_search`.
- **Preserva integralmente** `businesses.views_count`, `analytics_events`, `subscriptions` e demais tabelas comerciais.

