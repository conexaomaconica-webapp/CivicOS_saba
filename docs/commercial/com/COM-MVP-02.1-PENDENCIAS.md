# COM-MVP-02.1 — Pendências Remanescentes

## 1. Bloqueios para Produção (Externos ao Código)
1. **Banco de Homologação Isolado (sem Docker):** definir um projeto Supabase descartável de homologação para executar `282 → 288`, rodar `scripts/com-mvp-02-pg-concurrency.mjs` (concorrência TCP real) e coletar capturas desktop/mobile com dados sintéticos.
2. **Alinhamento de `supabase/.temp/project-ref`:** resolver antes de qualquer aplicação remota autorizada.

## 2. Melhorias Não-Bloqueantes (Backlog Pós-MVP)
1. Upload em fila de múltiplos arquivos simultâneos e botão de reprocessamento de linhas com erro na UI de `/comercial/importacao`.
2. Painel visual dedicado de aprovação/rejeição de prorrogações em `/comercial/painel` (Server Actions `listPendingProtectionExtensionsAction` e `reviewProtectionExtensionAction` já implementadas e auditadas).
3. Ativação do cron de expiração e notificações externas após homologação em Preview.
4. Correção da falha preexistente de `window.matchMedia` em `apps/mobile/src/business-results.test.tsx`.

