-- Somente após validar o Web com a assinatura de três parâmetros e inventariar consumidores.
BEGIN;
REVOKE ALL ON FUNCTION public.get_admin_approval_dossier_360(uuid),
  public.admin_finalize_business_approval(uuid) FROM PUBLIC, anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
