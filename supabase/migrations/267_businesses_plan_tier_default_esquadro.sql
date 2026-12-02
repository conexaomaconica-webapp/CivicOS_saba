-- Migration 267: Alinha DEFAULT e trigger guard_legacy_business_plan_tier para 'esquadro'
-- (corrige conflito entre Migration 040 que exigia 'bronze' e Migration 150 que só permite 'esquadro', 'compasso', 'acacia')
BEGIN;

ALTER TABLE public.businesses
  ALTER COLUMN plan_tier SET DEFAULT 'esquadro';

CREATE OR REPLACE FUNCTION public.guard_legacy_business_plan_tier()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    IF TG_OP = 'INSERT' AND NEW.plan_tier <> 'esquadro' THEN
      RAISE EXCEPTION 'BUSINESS_PLAN_TIER_IS_SERVER_MANAGED';
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.plan_tier IS DISTINCT FROM OLD.plan_tier THEN
      RAISE EXCEPTION 'BUSINESS_PLAN_TIER_IS_SERVER_MANAGED';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
