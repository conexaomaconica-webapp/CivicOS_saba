-- Contingência: limita SELECT a master global ativo, preservando a escrita.
BEGIN;
CREATE OR REPLACE FUNCTION audit_log_access.can_read(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
      AND p.status = 'active' AND p.deleted_at IS NULL AND p.role = 'master'
  );
$$;
COMMIT;
