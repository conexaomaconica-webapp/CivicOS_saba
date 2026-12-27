-- ============================================================================
-- Rollback Seguro Migration 289: COM-MVP-04
-- Não apaga tabelas nem dados; apenas restaura a policy anterior de
-- commercial_import_rows (não recomendado em produção após correção P0).
-- ============================================================================

BEGIN;

DROP POLICY IF EXISTS "Import rows readable by authorized batch viewer" ON public.commercial_import_rows;
CREATE POLICY "Import rows readable by authorized batch viewer"
  ON public.commercial_import_rows FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.commercial_import_batches b
      WHERE b.id = batch_id
        AND b.tenant_id = commercial_import_rows.tenant_id
        AND (
          public.is_commercial_territory_central_admin(b.tenant_id, auth.uid())
          OR b.author_user_id = auth.uid()
          OR (b.territory_id IS NOT NULL AND public.is_active_commercial_territory_member(b.tenant_id, b.territory_id, auth.uid()))
        )
    )
  );

COMMIT;

