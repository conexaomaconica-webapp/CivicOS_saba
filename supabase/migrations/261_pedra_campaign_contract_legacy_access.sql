-- Apply only after draining legacy promotional requests and routing all writes to the new Web.
BEGIN;
DO $$
BEGIN
  IF pg_catalog.to_regprocedure('public.pedra_campaign_cutover_ready()') IS NULL THEN
    RAISE EXCEPTION 'CAMPAIGN_EXPANSION_REQUIRED';
  END IF;
END;
$$;
-- Access through the authenticated application actions, scoped to the verified host.
REVOKE ALL ON public.commercial_campaign_exceptions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.commercial_campaigns FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.commercial_campaign_exceptions, public.commercial_campaigns TO service_role;
-- A adesao passa exclusivamente pela confirmacao transacional.
REVOKE EXECUTE ON FUNCTION public.consume_commercial_campaign_slot(uuid,text,uuid,text,text,uuid)
FROM PUBLIC, anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
