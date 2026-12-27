# COM-MVP-04.1 — Scripts Definitivos de Ativação Controlada (CivicOS_saba)

**Tenant Oficial:** `00000000-0000-0000-0000-000000000000`  
**Sócio Inicial (Master existente):** `f9ba69e5-e417-4b38-80c4-0222ae940ea1` (`eduardopedro.fsa@gmail.com`)  
**Conta de Teste Representante (Intocada):** `04468dfb-5ab9-4c4c-8fde-70f4188c90b0` (`sababrtv@gmail.com`)  
**Escopo:** Preserva integralmente `commercial_settings`, `commercial_access_grants`, papéis globais, dados legados e mantém D06, cron automático, internacionalização e novas políticas financeiras **desativados**.

---

## Script 1 — Ativação de Teste Transacional (Dry-Run com `ROLLBACK`)
*Executa todas as inserções, valida as constraints e desfaz tudo ao final.*

```sql
BEGIN;

-- 1. Território sede: Feira de Santana (carteira compartilhada dos 3 sócios)
INSERT INTO public.commercial_territories (
  tenant_id, code, name, level, country_code, admin_division_code,
  currency_code, timezone, locale, is_hq_shared, exclusivity_mode, status, created_by
) VALUES (
  '00000000-0000-0000-0000-000000000000'::uuid,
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
  'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid
)
ON CONFLICT (tenant_id, code) DO NOTHING;

-- 2. Vínculo exclusivo de Eduardo como hq_partner com D05 (sem alterar role global)
INSERT INTO public.commercial_territory_memberships (
  tenant_id, territory_id, user_id, role, status, can_log_for_other_partner, granted_by
)
SELECT
  '00000000-0000-0000-0000-000000000000'::uuid,
  t.id,
  'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid,
  'hq_partner',
  'active',
  true,
  'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid
FROM public.commercial_territories t
WHERE t.tenant_id = '00000000-0000-0000-0000-000000000000'::uuid
  AND t.code = 'BR-BA-FSA'
  AND NOT EXISTS (
    SELECT 1 FROM public.commercial_territory_memberships m
    WHERE m.tenant_id = '00000000-0000-0000-0000-000000000000'::uuid
      AND m.territory_id = t.id
      AND m.user_id = 'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid
      AND m.role = 'hq_partner'
      AND m.status = 'active'
  );

-- 3. Política inicial (7d reserva / 30d proteção / 14d retrodatação / D06 OFF)
INSERT INTO public.commercial_protection_policies (
  tenant_id, version, is_active, reservation_days, protection_days, renewal_days,
  historical_window_days, max_backdate_days, alert_before_days, timezone, policy_approved_at, created_by
)
SELECT
  '00000000-0000-0000-0000-000000000000'::uuid,
  1, true, 7, 30, 30, 30, 14, ARRAY[5, 1], 'America/Bahia', NULL,
  'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid
WHERE NOT EXISTS (
  SELECT 1 FROM public.commercial_protection_policies
  WHERE tenant_id = '00000000-0000-0000-0000-000000000000'::uuid AND is_active = true
);

-- Conferência dentro da transação antes do ROLLBACK
SELECT code, name, is_hq_shared, exclusivity_mode, status FROM public.commercial_territories;
SELECT user_id, role, status, can_log_for_other_partner FROM public.commercial_territory_memberships;
SELECT version, reservation_days, protection_days, max_backdate_days, policy_approved_at FROM public.commercial_protection_policies;

ROLLBACK;
```

---

## Script 2 — Ativação Definitiva (`COMMIT`)
*Executar somente após o Script 1 concluir sem erros.*

```sql
BEGIN;

INSERT INTO public.commercial_territories (
  tenant_id, code, name, level, country_code, admin_division_code,
  currency_code, timezone, locale, is_hq_shared, exclusivity_mode, status, created_by
) VALUES (
  '00000000-0000-0000-0000-000000000000'::uuid,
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
  'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid
)
ON CONFLICT (tenant_id, code) DO NOTHING;

INSERT INTO public.commercial_territory_memberships (
  tenant_id, territory_id, user_id, role, status, can_log_for_other_partner, granted_by
)
SELECT
  '00000000-0000-0000-0000-000000000000'::uuid,
  t.id,
  'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid,
  'hq_partner',
  'active',
  true,
  'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid
FROM public.commercial_territories t
WHERE t.tenant_id = '00000000-0000-0000-0000-000000000000'::uuid
  AND t.code = 'BR-BA-FSA'
  AND NOT EXISTS (
    SELECT 1 FROM public.commercial_territory_memberships m
    WHERE m.tenant_id = '00000000-0000-0000-0000-000000000000'::uuid
      AND m.territory_id = t.id
      AND m.user_id = 'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid
      AND m.role = 'hq_partner'
      AND m.status = 'active'
  );

INSERT INTO public.commercial_protection_policies (
  tenant_id, version, is_active, reservation_days, protection_days, renewal_days,
  historical_window_days, max_backdate_days, alert_before_days, timezone, policy_approved_at, created_by
)
SELECT
  '00000000-0000-0000-0000-000000000000'::uuid,
  1, true, 7, 30, 30, 30, 14, ARRAY[5, 1], 'America/Bahia', NULL,
  'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid
WHERE NOT EXISTS (
  SELECT 1 FROM public.commercial_protection_policies
  WHERE tenant_id = '00000000-0000-0000-0000-000000000000'::uuid AND is_active = true
);

COMMIT;
```

---

## Script 3 — Conferência Pós-Ativação (Somente Leitura)

```sql
-- 1. Confirmar território sede BR-BA-FSA ativo e compartilhado
SELECT id, tenant_id, code, name, level, is_hq_shared, exclusivity_mode, status, timezone
FROM public.commercial_territories
WHERE tenant_id = '00000000-0000-0000-0000-000000000000'::uuid;

-- 2. Confirmar vínculo exclusivo de Eduardo (deve retornar 1 linha: f9ba69e5-...)
--    e ZERO vínculos para sababrtv@gmail.com (04468dfb-...)
SELECT user_id, role, status, can_log_for_other_partner, created_at
FROM public.commercial_territory_memberships
WHERE tenant_id = '00000000-0000-0000-0000-000000000000'::uuid;

-- 3. Confirmar política ativa (7d / 30d / 14d / D06 policy_approved_at IS NULL)
SELECT version, is_active, reservation_days, protection_days, renewal_days,
       max_backdate_days, alert_before_days, timezone, policy_approved_at
FROM public.commercial_protection_policies
WHERE tenant_id = '00000000-0000-0000-0000-000000000000'::uuid;

-- 4. Confirmar que commercial_access_grants não foi alterado para a conta de teste
SELECT user_id, permission, revoked_at
FROM public.commercial_access_grants
WHERE tenant_id = '00000000-0000-0000-0000-000000000000'::uuid
  AND user_id IN (
    'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid,
    '04468dfb-5ab9-4c4c-8fde-70f4188c90b0'::uuid
  );
```

---

## Script 4 — Procedimento de Reversão Segura (Sem Perda de Dados)
1. **Camada de Aplicação (Imediato):** Na Vercel (Production), alterar `FEATURE_COM_CRM_PORTFOLIO_ENABLED=false` e `FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED=false` + redeploy.
2. **Camada de Dados (Opcional, não destrutivo):**
```sql
BEGIN;

UPDATE public.commercial_territory_memberships
   SET status = 'revoked', revoked_at = now(), revocation_reason = 'Reversão operacional controlada'
 WHERE tenant_id = '00000000-0000-0000-0000-000000000000'::uuid
   AND user_id = 'f9ba69e5-e417-4b38-80c4-0222ae940ea1'::uuid
   AND status = 'active';

UPDATE public.commercial_territories
   SET status = 'inactive', updated_at = now()
 WHERE tenant_id = '00000000-0000-0000-0000-000000000000'::uuid
   AND code = 'BR-BA-FSA';

UPDATE public.commercial_protection_policies
   SET is_active = false
 WHERE tenant_id = '00000000-0000-0000-0000-000000000000'::uuid
   AND is_active = true;

COMMIT;
```

---

## Validação Obrigatória de Isolamento no `COM-MVP-05`
- **Conta Master/Sócio (`eduardopedro.fsa@gmail.com`):** deve acessar `/comercial/painel`, `/comercial/carteira`, `/comercial/importacao`, `/comercial/agenda`.
- **Conta Representante de Teste (`sababrtv@gmail.com` — `04468dfb-5ab9-4c4c-8fde-70f4188c90b0`):** **NÃO** vinculada como sócio; ao acessar `/comercial/painel`, `/comercial/carteira`, `/comercial/importacao` ou `/comercial/agenda`, deve receber **bloqueio/404** (comprovando que habilitar as feature flags na Vercel não concede acesso indevido à carteira dos sócios).

## Parecer Final para Início do `COM-MVP-05`
- **Início do `COM-MVP-05` (Ativação Controlada e Homologação Operacional com Eduardo + teste negativo com `sababrtv@gmail.com`):** **GO** (aguardando sua autorização expressa para executar o Script 1 → Script 2 no Supabase e ligar as 3 flags na Vercel).
