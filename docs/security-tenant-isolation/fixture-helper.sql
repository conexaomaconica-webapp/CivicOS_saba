CREATE FUNCTION public.has_platform_admin_access() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid()
                 AND lower(coalesce(role,'')) IN ('admin','superadmin','platform_admin','master','socio_admin'))
$$;

-- Definição de has_tenant_admin_access enviada pelo proprietário. Apenas para a fixture.
CREATE OR REPLACE FUNCTION public.has_tenant_admin_access(p_tenant_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_tenant_id IS NULL THEN RETURN false; END IF;
  IF public.has_global_platform_role('master') THEN RETURN true; END IF;
  IF EXISTS (SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id=p_tenant_id AND tm.user_id=auth.uid()
      AND tm.role IN ('admin','tenant_admin','owner','socio_admin')) THEN RETURN true; END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_tables WHERE schemaname='public' AND tablename='user_roles') THEN
    RETURN EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id=ur.role_id
      WHERE ur.user_id=auth.uid() AND ur.tenant_id=p_tenant_id AND ur.status='active'
        AND r.code IN ('tenant_admin','admin','owner','socio_admin'));
  END IF;
  RETURN false;
END;
$$;
