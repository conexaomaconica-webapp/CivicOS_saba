-- ============================================================================
-- Rollback da Migration 283: COM-2A — Importação Comercial Inteligente
-- ============================================================================
-- Remove apenas os objetos criados pela migration 283, preservando
-- integralmente commercial_leads, commercial_territories e Gates 1A–1E.
-- ============================================================================

DROP TABLE IF EXISTS public.commercial_import_rows;
DROP TABLE IF EXISTS public.commercial_import_batches;
DROP FUNCTION IF EXISTS public.guard_commercial_import_row_tenant();

