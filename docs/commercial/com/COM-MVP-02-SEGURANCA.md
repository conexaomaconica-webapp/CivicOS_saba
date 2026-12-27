# COM-MVP-02 — Auditoria de Segurança (Migration 288 e Server Actions)

## 1. RLS e Grants (Migrations 282 a 288)
- **RLS Habilitado (`ENABLE ROW LEVEL SECURITY`):** validado em todas as tabelas comerciais criadas de `282` a `288` (`commercial_territories`, `commercial_territory_memberships`, `commercial_import_batches`, `commercial_import_rows`, `commercial_lead_assignments_log`, `commercial_protection_policies`, `commercial_protection_events`, `commercial_protection_extensions`, `commercial_agenda_items`, `commercial_alert_events`, `commercial_job_runs`).
- **Funções `SECURITY DEFINER`:** `REVOKE ALL FROM PUBLIC` aplicado nas RPCs de `284` (`execute_commercial_lead_assignment`) e `286` (`execute_commercial_lead_protection`, `expire_commercial_lead_protections`), com `GRANT EXECUTE` restrito a `service_role`.

## 2. Guards Server-Side e Isolamento
- Todas as Server Actions (`territorial-service.ts`, `commercial-import-service.ts`, `portfolio-service.ts`, `assignments-service.ts`, `activities-service.ts`, `protection-service.ts`, `agenda-dashboard-service.ts`) derivam `actor_user_id` exclusivamente de `supabase.auth.getUser()` e `tenant_id` de `resolveStrictDomainTenantId()`.
- Feature flags (`FEATURE_COMMERCIAL_MODULE_ENABLED`, `FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED`, `FEATURE_COM_CRM_PORTFOLIO_ENABLED`) permanecem **OFF** por padrão (fail-closed).
- `SUPABASE_SERVICE_ROLE_KEY` nunca é exposta ao client-side.
