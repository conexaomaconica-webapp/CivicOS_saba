-- ============================================================================
-- Migration 289: COM-MVP-04 — Hardening Final RLS e Grants (Gestão Comercial)
-- Corrige P0:
--   1. Revoga EXECUTE direto de PUBLIC, anon e authenticated nas 3 RPCs
--      SECURITY DEFINER de mutação (284 e 286), mantendo apenas service_role.
--   2. Corrige tautologia (b.tenant_id = b.tenant_id) na policy RLS de
--      public.commercial_import_rows qualificando commercial_import_rows.tenant_id.
-- Corrige P1:
--   3. Revoga EXECUTE de PUBLIC e anon nas 2 funções auxiliares territoriais
--      (mantendo authenticated e service_role para policies RLS legítimas).
--   4. Preserva default-deny (RLS ativo sem policies permissivas) nas 5 tabelas
--      exclusivamente server-side de 286/287.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. P0 — Revogar EXECUTE de PUBLIC, anon e authenticated nas 3 RPCs de mutação
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.execute_commercial_lead_assignment(
  UUID, UUID, UUID, TEXT, UUID, UUID[], INTEGER, TEXT, UUID, TEXT
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.execute_commercial_lead_protection(
  UUID, UUID, UUID, TEXT, UUID, UUID, UUID, INTEGER, INTEGER, TEXT, TEXT, TIMESTAMPTZ
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.expire_commercial_lead_protections(
  UUID, TIMESTAMPTZ
) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.execute_commercial_lead_assignment(
      UUID, UUID, UUID, TEXT, UUID, UUID[], INTEGER, TEXT, UUID, TEXT
    ) FROM anon;
    REVOKE ALL ON FUNCTION public.execute_commercial_lead_protection(
      UUID, UUID, UUID, TEXT, UUID, UUID, UUID, INTEGER, INTEGER, TEXT, TEXT, TIMESTAMPTZ
    ) FROM anon;
    REVOKE ALL ON FUNCTION public.expire_commercial_lead_protections(
      UUID, TIMESTAMPTZ
    ) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.execute_commercial_lead_assignment(
      UUID, UUID, UUID, TEXT, UUID, UUID[], INTEGER, TEXT, UUID, TEXT
    ) FROM authenticated;
    REVOKE ALL ON FUNCTION public.execute_commercial_lead_protection(
      UUID, UUID, UUID, TEXT, UUID, UUID, UUID, INTEGER, INTEGER, TEXT, TEXT, TIMESTAMPTZ
    ) FROM authenticated;
    REVOKE ALL ON FUNCTION public.expire_commercial_lead_protections(
      UUID, TIMESTAMPTZ
    ) FROM authenticated;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.execute_commercial_lead_assignment(
      UUID, UUID, UUID, TEXT, UUID, UUID[], INTEGER, TEXT, UUID, TEXT
    ) TO service_role;
    GRANT EXECUTE ON FUNCTION public.execute_commercial_lead_protection(
      UUID, UUID, UUID, TEXT, UUID, UUID, UUID, INTEGER, INTEGER, TEXT, TEXT, TIMESTAMPTZ
    ) TO service_role;
    GRANT EXECUTE ON FUNCTION public.expire_commercial_lead_protections(
      UUID, TIMESTAMPTZ
    ) TO service_role;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. P0 — Corrigir policy RLS de commercial_import_rows (eliminar tautologia)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Import rows readable by authorized batch viewer" ON public.commercial_import_rows;
CREATE POLICY "Import rows readable by authorized batch viewer"
  ON public.commercial_import_rows FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.commercial_import_batches b
       WHERE b.id = commercial_import_rows.batch_id
         AND b.tenant_id = commercial_import_rows.tenant_id
         AND (
           public.is_commercial_territory_central_admin(b.tenant_id, auth.uid())
           OR b.author_user_id = auth.uid()
           OR (
             b.territory_id IS NOT NULL
             AND public.is_active_commercial_territory_member(b.tenant_id, b.territory_id, auth.uid())
           )
         )
    )
  );

-- ----------------------------------------------------------------------------
-- 3. P1 — Restringir funções auxiliares territoriais (remover anon/PUBLIC)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.is_active_commercial_territory_member(uuid,uuid,uuid)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.is_active_commercial_territory_member(UUID, UUID, UUID) FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON FUNCTION public.is_active_commercial_territory_member(UUID, UUID, UUID) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      GRANT EXECUTE ON FUNCTION public.is_active_commercial_territory_member(UUID, UUID, UUID) TO authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      GRANT EXECUTE ON FUNCTION public.is_active_commercial_territory_member(UUID, UUID, UUID) TO service_role;
    END IF;
  END IF;

  IF to_regprocedure('public.is_commercial_territory_central_admin(uuid,uuid)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.is_commercial_territory_central_admin(UUID, UUID) FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON FUNCTION public.is_commercial_territory_central_admin(UUID, UUID) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      GRANT EXECUTE ON FUNCTION public.is_commercial_territory_central_admin(UUID, UUID) TO authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      GRANT EXECUTE ON FUNCTION public.is_commercial_territory_central_admin(UUID, UUID) TO service_role;
    END IF;
  END IF;
END $$;

COMMIT;

