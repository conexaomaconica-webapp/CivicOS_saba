-- ============================================================================
-- Migration 293: Opção por bolão para exibir ou ocultar cotas disponíveis na
-- página principal (/bolao-da-virada).
-- Incremental e retrocompatível (default true preserva comportamento atual).
-- ============================================================================

ALTER TABLE public.bolao_pools
  ADD COLUMN IF NOT EXISTS show_available_quotas BOOLEAN NOT NULL DEFAULT true;

