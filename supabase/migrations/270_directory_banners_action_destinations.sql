-- Migration candidata: Evolução do módulo de Banners (Destinos de divulgação)
-- Preserva integralmente os banners existentes e seus comportamentos atuais.
-- NÃO aplicar remotamente sem autorização expressa.

ALTER TABLE public.directory_banners
  ADD COLUMN IF NOT EXISTS action_type text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS target_image_url text,
  ADD COLUMN IF NOT EXISTS target_pdf_url text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'directory_banners_action_type_check'
  ) THEN
    ALTER TABLE public.directory_banners
      ADD CONSTRAINT directory_banners_action_type_check
      CHECK (action_type IN ('none', 'internal_link', 'external_link', 'image_modal', 'pdf_document'));
  END IF;
END $$;

-- Backfill seguro dos banners já cadastrados para manter comportamento idêntico
UPDATE public.directory_banners
SET action_type = CASE
  WHEN cta_url IS NOT NULL AND btrim(cta_url) ~* '^https?://' THEN 'external_link'
  WHEN cta_url IS NOT NULL AND btrim(cta_url) <> '' THEN 'internal_link'
  ELSE 'none'
END
WHERE action_type = 'none'
  AND cta_url IS NOT NULL
  AND btrim(cta_url) <> '';

