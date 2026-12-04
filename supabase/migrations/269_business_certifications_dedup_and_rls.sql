-- Etapa 2: Deduplicação por hash SHA-256 e leitura administrativa via RLS em business_certifications.
-- Preserva os dados existentes e os selos institucionais.

ALTER TABLE public.business_certifications
  ADD COLUMN IF NOT EXISTS content_hash TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS uq_business_certifications_tenant_biz_hash
  ON public.business_certifications (tenant_id, business_id, content_hash)
  WHERE content_hash IS NOT NULL;

DROP POLICY IF EXISTS "Platform admins can view all certifications" ON public.business_certifications;
CREATE POLICY "Platform admins can view all certifications"
  ON public.business_certifications
  FOR SELECT
  USING (public.has_platform_admin_access());

