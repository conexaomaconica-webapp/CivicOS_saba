# COM-MVP-01 — Registro de Pendências Classificadas

## 1. Críticas (Bloqueios para Produção)
1. **Alinhamento de `supabase/.temp/project-ref`:** Divergência histórica entre `.temp/project-ref` (`hvrsegakpwylodbswnzl`) e `.env.local` (`rwvztwsjcjljphqttiws`). Obrigatório alinhar antes de qualquer migration remota.
2. **Teste de Concorrência Multi-Sessão TCP em PostgreSQL Real:** Docker Desktop estava com o daemon desligado nesta máquina (`npipe:////./pipe/dockerDesktopLinuxEngine` indisponível). As provas de concorrência executadas até aqui usaram PGlite in-process; antes da liberação em produção, executar o teste de concorrência com 2 sessões TCP independentes em PostgreSQL/Supabase descartável.
3. **Homologação Visual Interativa (Desktop e Mobile):** Validar visualmente em navegador real (Preview) as rotas `/comercial/painel`, `/comercial/carteira`, `/comercial/importacao` e `/comercial/agenda` com dados sintéticos e feature flags ativadas.

## 2. Importantes (Recomendadas antes do Rollout Amplo)
1. **COM-2A Upload Simultâneo de Múltiplos Arquivos e Reprocessamento de Falhas na UI:** O backend e a UI já suportam seleção de abas, mapeamento manual, prévia, idempotência e histórico; adicionar fila multi-arquivo e botão dedicado de reprocessamento de linhas com erro na UI.
2. **UI de Aprovação/Rejeição de Prorrogações:** A solicitação e a constraint anti-autoaprovação já existem; adicionar painel dedicado para o gestor aprovar/rejeitar prorrogações pendentes em `/comercial/painel`.

## 3. Evoluções Futuras (Pós-MVP / COM-3+)
1. Ativação do cron periódico oficial para `expire_commercial_lead_protections` após homologação em Preview.
2. Integração de notificações externas (e-mail/push/WhatsApp) mantendo idempotência.
3. CRM de Expansão Territorial (COM-3) e novas políticas financeiras/comissões.
4. Correção da falha preexistente de `window.matchMedia` em `apps/mobile/src/business-results.test.tsx` (fora do escopo COM).
