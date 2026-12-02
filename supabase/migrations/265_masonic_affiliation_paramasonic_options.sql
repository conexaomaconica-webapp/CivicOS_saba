-- Migration 265: Adiciona suporte a APJ e outras ordens paramaçônicas em public.masonic_affiliations
BEGIN;

ALTER TABLE public.masonic_affiliations
  DROP CONSTRAINT IF EXISTS masonic_affiliations_status_check;

ALTER TABLE public.masonic_affiliations
  ADD CONSTRAINT masonic_affiliations_status_check
  CHECK (status IN ('mason', 'mason_wife', 'demolay', 'job_daughter', 'apj', 'paramasonic_other', 'none'));

COMMIT;

