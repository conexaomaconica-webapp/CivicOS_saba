-- ============================================================================
-- Migration 291: Bolão — recusa novas solicitações após o prazo, no banco
-- ============================================================================
-- Fecha a janela entre a checagem na Server Action e o INSERT.
-- Não altera solicitações, pagamentos ou comprovantes existentes.

CREATE OR REPLACE FUNCTION public.prevent_bolao_entry_after_closing()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.bolao_campaigns c
    WHERE c.id = NEW.campaign_id
      AND c.closing_at IS NOT NULL
      AND pg_catalog.clock_timestamp() >= c.closing_at
  ) THEN
    RAISE EXCEPTION 'BOLAO_SALES_ENDED: As vendas deste bolão foram encerradas.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bolao_entries_closing_guard ON public.bolao_entries;
CREATE TRIGGER trg_bolao_entries_closing_guard
  BEFORE INSERT ON public.bolao_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_bolao_entry_after_closing();
