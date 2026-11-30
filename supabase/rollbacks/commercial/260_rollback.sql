-- Pair with disabling the new application actions. Preserve data and the restricted ACLs.
DROP TRIGGER IF EXISTS trg_audit_pedra_campaign_exception ON public.commercial_campaign_exceptions;
DROP FUNCTION IF EXISTS public.audit_pedra_campaign_exception();
DROP FUNCTION IF EXISTS public.set_pedra_campaign_status(uuid,uuid,uuid,text,text,boolean,text);
DROP FUNCTION IF EXISTS public.finalize_pedra_campaign_signup(uuid,uuid,uuid,text,text);
DROP FUNCTION IF EXISTS public.pedra_campaign_cutover_ready();
NOTIFY pgrst, 'reload schema';
