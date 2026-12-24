-- ============================================================================
-- Migration 279: Logo da lotérica parceira e FAQ configurável no Bolão
-- ============================================================================

ALTER TABLE public.bolao_campaigns
  ADD COLUMN IF NOT EXISTS lottery_logo_url TEXT,
  ADD COLUMN IF NOT EXISTS faq_items JSONB NOT NULL DEFAULT '[]'::jsonb;

