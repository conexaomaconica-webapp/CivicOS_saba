-- ============================================================================
-- Rollback da Migration 282: COM-1 — Fundação Comercial e Territorial
-- ============================================================================
-- Remove apenas as estruturas introduzidas pela migration 282, preservando
-- integralmente os registros comerciais dos Gates 1A–1E e expansion_regions.
-- ============================================================================

DROP INDEX IF EXISTS public.idx_commercial_leads_tenant_territory;

ALTER TABLE public.commercial_leads
  DROP COLUMN IF EXISTS tax_id_normalized,
  DROP COLUMN IF EXISTS tax_id_type,
  DROP COLUMN IF EXISTS country_code,
  DROP COLUMN IF EXISTS territory_id;

DROP TABLE IF EXISTS public.commercial_territory_audit_logs;
DROP TABLE IF EXISTS public.commercial_territory_memberships;
DROP TABLE IF EXISTS public.commercial_territories;

DROP FUNCTION IF EXISTS public.guard_commercial_membership_tenant();
DROP FUNCTION IF EXISTS public.guard_commercial_territory_hierarchy();
DROP FUNCTION IF EXISTS public.is_active_commercial_territory_member(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.is_commercial_territory_central_admin(UUID, UUID);

