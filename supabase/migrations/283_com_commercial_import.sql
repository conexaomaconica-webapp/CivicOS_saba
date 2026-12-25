-- ============================================================================
-- Migration 283: COM-2A — Importação Comercial Inteligente (Lotes e Linhas)
-- ============================================================================
-- 100% aditiva e retrocompatível com COM-1 (migration 282) e Gates 1A–1E.
-- Não cria anunciantes ativos, contratos, cobranças ou comissões.
-- ============================================================================

-- 1. Lotes de importação comercial
CREATE TABLE IF NOT EXISTS public.commercial_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  territory_id UUID REFERENCES public.commercial_territories(id) ON DELETE SET NULL,
  author_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  source_origin TEXT NOT NULL DEFAULT 'planilha_comercial',
  file_name TEXT NOT NULL,
  sheet_name TEXT,
  file_checksum_sha256 TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  column_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  default_context JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_rows INTEGER NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  imported_count INTEGER NOT NULL DEFAULT 0 CHECK (imported_count >= 0),
  associated_count INTEGER NOT NULL DEFAULT 0 CHECK (associated_count >= 0),
  duplicate_count INTEGER NOT NULL DEFAULT 0 CHECK (duplicate_count >= 0),
  ignored_count INTEGER NOT NULL DEFAULT 0 CHECK (ignored_count >= 0),
  error_count INTEGER NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  pending_review_count INTEGER NOT NULL DEFAULT 0 CHECK (pending_review_count >= 0),
  status TEXT NOT NULL DEFAULT 'processing' CHECK (
    status IN ('processing', 'completed', 'completed_with_errors', 'failed')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT uq_commercial_import_batches_idempotency UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_commercial_import_batches_tenant_created
  ON public.commercial_import_batches (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_commercial_import_batches_checksum
  ON public.commercial_import_batches (tenant_id, file_checksum_sha256);

-- 2. Linhas rastreáveis de cada lote (com histórico de visitas pendente de validação)
CREATE TABLE IF NOT EXISTS public.commercial_import_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.commercial_import_batches(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL CHECK (row_number >= 1),
  row_checksum_sha256 TEXT NOT NULL,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  normalized_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  decision TEXT NOT NULL CHECK (
    decision IN ('new', 'associated_existing', 'duplicate_strong', 'pending_review', 'ignored', 'error')
  ),
  matched_lead_id UUID REFERENCES public.commercial_leads(id) ON DELETE SET NULL,
  matched_business_id UUID REFERENCES public.businesses(id) ON DELETE SET NULL,
  created_lead_id UUID REFERENCES public.commercial_leads(id) ON DELETE SET NULL,
  historical_visit_payload JSONB,
  historical_visit_status TEXT NOT NULL DEFAULT 'none' CHECK (
    historical_visit_status IN ('none', 'pending_validation')
  ),
  error_message TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_commercial_import_rows_batch_row UNIQUE (batch_id, row_number)
);

CREATE INDEX IF NOT EXISTS idx_commercial_import_rows_batch_decision
  ON public.commercial_import_rows (batch_id, decision);

CREATE INDEX IF NOT EXISTS idx_commercial_import_rows_tenant_checksum
  ON public.commercial_import_rows (tenant_id, row_checksum_sha256);

-- 3. Guarda de tenant entre lote e território / linha e lote
CREATE OR REPLACE FUNCTION public.guard_commercial_import_row_tenant()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_batch_tenant UUID;
BEGIN
  SELECT b.tenant_id INTO v_batch_tenant
  FROM public.commercial_import_batches b
  WHERE b.id = NEW.batch_id;

  IF v_batch_tenant IS NULL OR v_batch_tenant <> NEW.tenant_id THEN
    RAISE EXCEPTION 'IMPORT_ROW_CROSS_TENANT: Linha de importação deve pertencer ao mesmo tenant do lote.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_commercial_import_rows_tenant_guard ON public.commercial_import_rows;
CREATE TRIGGER trg_commercial_import_rows_tenant_guard
  BEFORE INSERT OR UPDATE OF batch_id, tenant_id ON public.commercial_import_rows
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_commercial_import_row_tenant();

-- 4. RLS estrito (isolamento multi-tenant e territorial)
ALTER TABLE public.commercial_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_import_rows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Import batches readable by authorized actor" ON public.commercial_import_batches;
CREATE POLICY "Import batches readable by authorized actor"
  ON public.commercial_import_batches FOR SELECT
  USING (
    public.is_commercial_territory_central_admin(tenant_id, auth.uid())
    OR author_user_id = auth.uid()
    OR (territory_id IS NOT NULL AND public.is_active_commercial_territory_member(tenant_id, territory_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Import batches managed by central admin or territory member" ON public.commercial_import_batches;
CREATE POLICY "Import batches managed by central admin or territory member"
  ON public.commercial_import_batches FOR ALL
  USING (
    public.is_commercial_territory_central_admin(tenant_id, auth.uid())
    OR (territory_id IS NOT NULL AND public.is_active_commercial_territory_member(tenant_id, territory_id, auth.uid()))
  )
  WITH CHECK (
    public.is_commercial_territory_central_admin(tenant_id, auth.uid())
    OR (territory_id IS NOT NULL AND public.is_active_commercial_territory_member(tenant_id, territory_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Import rows readable by authorized batch viewer" ON public.commercial_import_rows;
CREATE POLICY "Import rows readable by authorized batch viewer"
  ON public.commercial_import_rows FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.commercial_import_batches b
      WHERE b.id = batch_id
        AND b.tenant_id = tenant_id
        AND (
          public.is_commercial_territory_central_admin(b.tenant_id, auth.uid())
          OR b.author_user_id = auth.uid()
          OR (b.territory_id IS NOT NULL AND public.is_active_commercial_territory_member(b.tenant_id, b.territory_id, auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "Import rows managed by central admin or territory member" ON public.commercial_import_rows;
CREATE POLICY "Import rows managed by central admin or territory member"
  ON public.commercial_import_rows FOR ALL
  USING (public.is_commercial_territory_central_admin(tenant_id, auth.uid()))
  WITH CHECK (public.is_commercial_territory_central_admin(tenant_id, auth.uid()));

