# Relatório Técnico — Gate COM-2E: Reserva, Proteção e Liberação Automática de Oportunidades

**Projeto:** Conexão Maçônica (CivicOS SABA) — Gestão Comercial  
**Branch:** `feature/com-2e-commercial-protection` (base `e79b3b8` / COM-2D)  
**Worktree:** `F:\projetos\saas-platform-com-2a`  
**Status de Produção:** **NO-GO** (feature flags OFF por padrão; nenhuma migration remota aplicada)

---

## 1. Arquitetura Implementada
- **Parâmetros Versionados (`commercial_protection_policies`):** Regras de prazos (reserva 7d, proteção 30d, renovação 30d, janela histórica 30d, alertas `[5, 1]`, fuso `America/Bahia` e data formal de aprovação `policy_approved_at`) armazenadas em banco de dados versionado, sem hardcode.
- **Máquina de Disponibilidade Atômica (`execute_commercial_lead_protection`):** RPC PostgreSQL com `FOR UPDATE`, controle otimista (`protection_version`), expiração lazy em tempo real, idempotência (`idempotency_key`) e proteção contra sobrescrita de vínculos contratuais ativos.
- **Expiração Automática Idempotente (`expire_commercial_lead_protections`):** Processa vencimentos com `FOR UPDATE SKIP LOCKED`, nunca encerrando proteções recém-renovadas nem leads com impedimento contratual.
- **Domínio Puro (`protection-domain.ts`) & Server Actions (`protection-service.ts`):** Cálculo de estados derivados (`expiring_soon`), validação rigorosa server-side de atividades COM-2D e fluxo D06 de transição histórica com prévia (`dryRun`) e execução idempotente.

## 2. Máquina de Estados Comerciais
- **Estados persistidos (`commercial_leads.protection_state`):** `available`, `assigned_unprotected`, `reserved_visit`, `protected_qualified`, `extension_pending`, `expired`, `released`, `blocked_contract_in_progress`, `unavailable_active_contract`, `blocked_under_review`.
- **Estado derivado em tempo real (`computeEffectiveProtectionStatus`):** `expiring_soon` (calculado coerentemente quando `remainingDays <= alertBeforeDays[0]`, disponibilizando `alertLevelDays` para consumo futuro do COM-2F).

## 3. Regras e Parâmetros
- Reserva de visita: `7 dias` corridos (não gera comissão).
- Proteção após contato qualificado COM-2D: `30 dias` corridos.
- Renovação por evolução comercial comprovada: `+30 dias` (uma atividade válida gera no máximo 1 proteção/renovação via `uq_commercial_protection_events_source_activity`).
- Observações administrativas (`admin_note`), tentativas sem resposta (`no_answer`, `wrong_contact`, `info_only`) e atividades retrodatadas acima de 14 dias são rejeitadas no servidor.
- Prorrogação excepcional (`commercial_protection_extensions`): exige justificativa e aprovação de terceiro (`chk_extension_no_self_approval` impede autoaprovação).

## 4. Migrations e Rollback
- [286_com_commercial_protection.sql](file:///F:/projetos/saas-platform-com-2a/supabase/migrations/286_com_commercial_protection.sql)
- [286_com_commercial_protection.rollback.sql](file:///F:/projetos/saas-platform-com-2a/supabase/migrations/rollbacks/286_com_commercial_protection.rollback.sql)
- Ciclo completo `apply -> rollback -> reapply` validado em PostgreSQL local descartável (PGlite).

## 5. Estratégia de Concorrência
- `SELECT ... FOR UPDATE` no lead + `protection_version` + índice único `idempotency_key` + índice único `source_activity_id`.
- `expire_commercial_lead_protections` usa `FOR UPDATE SKIP LOCKED` e verifica `protection_expires_at <= p_now` dentro do lock, impedindo encerramento de proteção recém-renovada.
- Teste concorrente (`Promise.allSettled` em PGlite) comprovando exatamente 1 vencedor em reservas simultâneas.

## 6. Integração COM-2C e COM-2D
- Reutiliza `commercial_leads`, `commercial_representatives` e `commercial_lead_activities` (COM-2D) como fonte canônica.
- Integrado na ficha individual de `/comercial/carteira` ([carteira-client.tsx](file:///F:/projetos/saas-platform-com-2a/apps/web/src/app/comercial/carteira/carteira-client.tsx)) com botões de **Reservar visita (7d)**, **Solicitar prorrogação**, **Liberar manualmente** e badge de disponibilidade/prazo restante.

## 7. Tratamento da Carteira Histórica (D06)
- `commercial_protection_policies.policy_approved_at` nasce `NULL` por padrão e nunca é presumida.
- `runHistoricalTransitionAction` bloqueia execução enquanto `policy_approved_at IS NULL` (`D06_POLICY_APPROVAL_REQUIRED`), oferece prévia (`dryRun: true`) e aplica janela inicial de 30 dias com idempotência (`d06_hist_transition:<import_row_id>`).

## 8. Evidências de Segurança
- Derivação estrita de `actor_user_id` via `supabase.auth.getUser()` e isolamento por `tenant_id`.
- Bloqueio de autoaprovação de prorrogação no banco (`chk_extension_no_self_approval`).
- Proteção absoluta de leads com contrato ativo (`LEAD_CONTRACT_PROTECTED`).
- Feature flags permanecem **OFF** por padrão; nenhuma regra financeira/comissão ativada.

## 9. Resultados de Testes
- **Vitest (`COM-1` a `COM-2E`):** **8/8 arquivos, 23/23 testes aprovados**, incluindo:
  - `com-2e-commercial-protection.test.ts` (3 testes: estados derivados, qualificação/evolução vs observações/retrodatados, D06).
  - `com-2e-commercial-protection-pglite.test.ts` (1 teste PGlite completo: reserva 7d, concorrência 1 vencedor, proteção 30d, bloqueio de reuso de atividade, bloqueio de contrato ativo, bloqueio de autoaprovação, expiração idempotente, rollback e reaplicação).
- **Web Typecheck (`pnpm --filter web typecheck`):** validado sem erros.

## 10. Capturas Desktop e Mobile
- Homologação visual interativa em navegador (desktop e mobile) mantida no backlog do primeiro release operacional junto aos gates anteriores.

## 11. Comandos PowerShell de Homologação
```powershell
pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web exec vitest run `
  src/lib/commercial/__tests__/com-1-territorial-foundation.test.ts `
  src/lib/commercial/__tests__/com-2a-commercial-import.test.ts `
  src/lib/commercial/__tests__/com-2b-commercial-portfolio.test.ts `
  src/lib/commercial/__tests__/com-2c-commercial-assignments-pglite.test.ts `
  src/lib/commercial/__tests__/com-2d-commercial-activities.test.ts `
  src/lib/commercial/__tests__/com-2d-commercial-activities-pglite.test.ts `
  src/lib/commercial/__tests__/com-2e-commercial-protection.test.ts `
  src/lib/commercial/__tests__/com-2e-commercial-protection-pglite.test.ts

pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web typecheck
```

## 12. Pendências e Limitações
- Notificações ativas de vencimento (5d e 1d) e agenda comercial pertencem ao Gate **COM-2F** (os dados/limiares já estão expostos pelo domínio COM-2E).
- Concorrência validada via PGlite in-process (`Promise.allSettled`); teste de estresse multi-conexão TCP em PostgreSQL externo fica registrado para homologação pré-produção.

## 13. Parecer Final
- **Checkpoint local COM-2E e avanço para COM-2F:** **GO** (mediante autorização expressa).
- **Produção / Migration remota / Push / Merge:** **NO-GO**.
