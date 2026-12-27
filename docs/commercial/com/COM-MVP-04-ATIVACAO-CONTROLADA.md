# COM-MVP-04 — Guia de Configuração e Ativação Controlada (Gestão Comercial)

**Base:** `main` (`CivicOS_saba`)  
**Status do Hardening `289` em Produção:** **APLICADO E VALIDADO**  
- `EXECUTE` de `anon` e `authenticated` revogado nas 3 funções de mutação (`execute_commercial_lead_assignment`, `execute_commercial_lead_protection`, `expire_commercial_lead_protections`).
- `EXECUTE` de `service_role` preservado.
- Funções auxiliares territoriais (`is_active_commercial_territory_member`, `is_commercial_territory_central_admin`) autorizadas apenas para `authenticated` e `service_role`.
- Política RLS `commercial_import_rows` corrigida (`b.tenant_id = commercial_import_rows.tenant_id`).

---

## 1. Tabela Exata de Feature Flags (`apps/web/src/lib/commercial/feature-flag.ts`)

| Ordem | Variável (Vercel) | Finalidade | Valor Necessário | Dependências | Ambiente Vercel | Redeploy? |
| :---: | :--- | :--- | :---: | :--- | :---: | :---: |
| 1 | `FEATURE_COMMERCIAL_MODULE_ENABLED` | Ativa a camada de aplicação do Módulo Comercial | `true` | `commercial_settings.module_enabled = true` no banco para o tenant | Production | **Sim** |
| 2 | `FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED` | Ativa a Fundação Territorial (COM-1) | `true` | Variável #1 = `true` | Production | **Sim** |
| 3 | `FEATURE_COM_CRM_PORTFOLIO_ENABLED` | Ativa Painel, Carteira, Importação, Agenda, Atribuições, Visitas e Proteção 7/30d (COM-2A..2F) | `true` | Variáveis #1 e #2 = `true` | Production | **Sim** |
| — | `FEATURE_COM_POLICY_SIMULATOR_ENABLED` | Simulador financeiro (manter **OFF**) | `false` (omitir) | — | — | — |
| — | `FEATURE_COM_INTERNATIONAL_ENABLED` | Mercados internacionais (manter **OFF**) | `false` (omitir) | — | — | — |

> **Segurança com Flags ON:** Mesmo com as 3 flags acima habilitadas na Vercel, usuários comuns da plataforma (e até admins sem permissão comercial) **continuam bloqueados** (`404` / aviso de acesso comercial necessário) por `getStaffContext()` no `CommercialLayout` e pelos guards server-side de todas as Server Actions.

---

## 2. Comandos SQL Parametrizados para Configuração de Acessos (Sem Hardcode)

### Passo A — Identificação Somente Leitura (Tenant, Usuários e Territórios)
Execute no SQL Editor do Supabase oficial para obter os UUIDs reais:
```sql
-- 1. Identificar o tenant oficial da Conexão Maçônica
SELECT id, name, slug FROM public.tenants ORDER BY created_at ASC;

-- 2. Identificar os usuários existentes (Eduardo, Henrique, Douglas)
SELECT id, email, created_at FROM auth.users
WHERE email ILIKE '%eduardo%' OR email ILIKE '%henrique%' OR email ILIKE '%douglas%'
ORDER BY email;

-- 3. Conferir se já existe território sede e permissões comerciais
SELECT id, tenant_id, code, name, level_type, status FROM public.commercial_territories;
SELECT tenant_id, user_id, permission, revoked_at FROM public.commercial_access_grants;
```

### Passo B — Configurar Território Sede (Feira de Santana) e Acesso Inicial de Eduardo
*(Substitua `<TENANT_ID>` e `<EDUARDO_USER_ID>` pelos UUIDs obtidos no Passo A. Preserva integralmente `commercial_settings` e `commercial_access_grants` existentes, sem alterar role global nem ativar D06.)*
```sql
BEGIN;

-- 1. Criar território sede de Feira de Santana (carteira compartilhada dos 3 sócios)
INSERT INTO public.commercial_territories (
  tenant_id, code, name, level, country_code, admin_division_code,
  currency_code, timezone, locale, is_hq_shared, exclusivity_mode, status, created_by
) VALUES (
  '<TENANT_ID>'::uuid,
  'BR-BA-FSA',
  'Feira de Santana (Região Sede)',
  'commercial_region',
  'BR',
  'BA',
  'BRL',
  'America/Bahia',
  'pt-BR',
  true,
  'shared',
  'active',
  '<EDUARDO_USER_ID>'::uuid
)
ON CONFLICT (tenant_id, code) DO NOTHING;

-- 2. Vincular inicialmente APENAS Eduardo como sócio da região sede (hq_partner) com D05
INSERT INTO public.commercial_territory_memberships (
  tenant_id, territory_id, user_id, role, status, can_log_for_other_partner, granted_by
)
SELECT
  '<TENANT_ID>'::uuid,
  t.id,
  '<EDUARDO_USER_ID>'::uuid,
  'hq_partner',
  'active',
  true,
  '<EDUARDO_USER_ID>'::uuid
FROM public.commercial_territories t
WHERE t.tenant_id = '<TENANT_ID>'::uuid
  AND t.code = 'BR-BA-FSA'
  AND NOT EXISTS (
    SELECT 1 FROM public.commercial_territory_memberships m
    WHERE m.tenant_id = '<TENANT_ID>'::uuid
      AND m.territory_id = t.id
      AND m.user_id = '<EDUARDO_USER_ID>'::uuid
      AND m.role = 'hq_partner'
      AND m.status = 'active'
  );

-- 3. Criar política inicial de proteção comercial (7d reserva / 30d proteção / 14d retrodatação / D06 OFF)
INSERT INTO public.commercial_protection_policies (
  tenant_id, version, is_active, reservation_days, protection_days, renewal_days,
  historical_window_days, max_backdate_days, alert_before_days, timezone, policy_approved_at, created_by
)
SELECT
  '<TENANT_ID>'::uuid, 1, true, 7, 30, 30, 30, 14, ARRAY[5, 1], 'America/Bahia', NULL, '<EDUARDO_USER_ID>'::uuid
WHERE NOT EXISTS (
  SELECT 1 FROM public.commercial_protection_policies
  WHERE tenant_id = '<TENANT_ID>'::uuid AND is_active = true
);

COMMIT;
```

*(Para habilitar Henrique e Douglas posteriormente, basta repetir o bloco 2 substituindo `<EDUARDO_USER_ID>` pelo UUID do sócio, mantendo `granted_by = '<EDUARDO_USER_ID>'::uuid`.)*

---

## 3. Rotinas Automáticas (Expiração e Alertas)
- **Disponibilidade em tempo real (sem depender de cron):** tanto `computeEffectiveProtectionStatus` quanto a RPC `execute_commercial_lead_protection` recalculam vencimentos no momento da consulta/operação (`protection_expires_at <= p_now`).
- **Processamento periódico (desativado por padrão):** `expire_commercial_lead_protections` pode ser acionada manualmente pelo gestor em `/comercial/painel` ("Processar expirações pendentes") com registro em `commercial_job_runs`. Cron automático permanece **desativado** até autorização futura.

---

## 4. Smoke Tests Pós-Hardening `289` (`www.conexaomaconica.com.br`)
- `https://www.conexaomaconica.com.br/` → **HTTP 200**
- `https://www.conexaomaconica.com.br/guia` → **HTTP 308** (redirecionamento canônico)
- `https://www.conexaomaconica.com.br/login` → **HTTP 200**
- `https://www.conexaomaconica.com.br/bolao-da-virada` → **HTTP 200**
- **0 regressões** introduzidas pelas alterações de grants/RLS.

---

## 5. Parecer Final para Ativação Inicial de Eduardo
- **Ativação controlada inicial somente para Eduardo (após executar Passo B + habilitar as 3 flags na Vercel + redeploy):** **GO**.
- **Ativação de Henrique/Douglas, D06, cron periódico e novas políticas financeiras:** permanecem **NO-GO** até sua autorização específica após a homologação operacional inicial.

