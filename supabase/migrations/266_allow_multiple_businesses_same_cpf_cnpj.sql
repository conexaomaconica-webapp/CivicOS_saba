-- Migration 266: Permite que um mesmo CPF ou CNPJ seja utilizado em mais de uma empresa (filiais / múltiplos negócios do mesmo titular)
BEGIN;

DROP INDEX IF EXISTS public.uq_businesses_cnpj_tenant;

CREATE INDEX IF NOT EXISTS idx_businesses_tenant_cnpj
  ON public.businesses (tenant_id, cnpj)
  WHERE cnpj IS NOT NULL;

COMMIT;

