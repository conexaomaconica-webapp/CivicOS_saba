-- ============================================================================
-- Migration 280: Imagem do card de compartilhamento (Open Graph / WhatsApp)
-- ============================================================================

ALTER TABLE public.bolao_campaigns
  ADD COLUMN IF NOT EXISTS share_image_url TEXT;

