# COM-MVP-01 — Plano de Publicação Controlada (Preview → Produção)

## 1. Sequência de Integração com a `main`
1. Confirmar `git status` limpo e todas as suítes verdes na branch `feature/com-mvp-01-homologation`.
2. Abrir Pull Request de `feature/com-mvp-01-homologation` para `main` (com todas as feature flags **OFF** por padrão).
3. Validar CI (typecheck, lint, testes, build Web).

## 2. Conferência de Migrations e Backup
1. Confirmar Project Ref oficial do Supabase antes de qualquer operação (`AGENTS.md` §6).
2. Realizar backup/snapshot completo do banco antes de aplicar as migrations sequenciais:
   - `282_com_territorial_foundation.sql`
   - `283_com_commercial_import.sql`
   - `284_com_commercial_assignments.sql`
   - `285_com_commercial_activities.sql`
   - `286_com_commercial_protection.sql`
   - `287_com_agenda_alerts_jobs.sql`
   - `288_com_mvp_01_rls_grants_hardening.sql`
3. Executar dry-run em ambiente descartável/Preview antes de produção.

## 3. Feature Flags e Controle de Acesso
- **Deploy inicial (Dark Launch):**
  - `FEATURE_COMMERCIAL_MODULE_ENABLED=false`
  - `FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED=false`
  - `FEATURE_COM_CRM_PORTFOLIO_ENABLED=false`
- **Ativação em Preview / Primeiro Acesso (3 Sócios):**
  - Cadastrar território sede e vínculos em `commercial_territory_memberships` (`can_log_for_other_partner = true`) + `commercial_access_grants`.
  - Habilitar as flags exclusivamente no ambiente validado.
  - Manter `policy_approved_at = NULL` até aprovação formal da política (D06).

## 4. Smoke Tests Pós-Deploy
1. Acessar `/comercial/painel`, `/comercial/carteira`, `/comercial/importacao`, `/comercial/agenda` com usuário autorizado e confirmar bloqueio (`404`/negado) para usuário comum.
2. Importar planilha sintética de 3 linhas (prévia sem gravação → confirmação idempotente).
3. Reservar 1 oportunidade (7d), registrar atividade qualificada e confirmar proteção (30d).

## 5. Plano de Rollback Seguro (Sem Perda de Dados)
- **Rollback Operacional Imediato (Recomendado em Produção):** Desligar as feature flags (`false`) — remove instantaneamente o acesso às novas rotas preservando 100% das tabelas, atividades e histórico já registrados.
- **Aviso Crítico:** **NÃO** executar os scripts `*.rollback.sql` (`DROP TABLE` / `DROP COLUMN`) em produção após o início da operação real, pois são destrutivos e destinam-se apenas a ambientes descartáveis de homologação.
