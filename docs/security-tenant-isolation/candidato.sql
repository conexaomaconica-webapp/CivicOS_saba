-- Candidato não numerado. Executar somente em fixtures descartáveis.
BEGIN;

CREATE SCHEMA IF NOT EXISTS audit_log_access;
REVOKE ALL ON SCHEMA audit_log_access FROM PUBLIC;
GRANT USAGE ON SCHEMA audit_log_access TO authenticated;

CREATE OR REPLACE FUNCTION audit_log_access.can_read(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.status = 'active' AND p.deleted_at IS NULL
      AND (
        p.role = 'master'
        OR (p_tenant_id IS NOT NULL AND (
          EXISTS (
            SELECT 1 FROM public.user_roles ur
            JOIN public.roles r ON r.id = ur.role_id
            WHERE ur.user_id = p.id AND ur.tenant_id = p_tenant_id
              AND ur.status = 'active'
              AND (ur.expires_at IS NULL OR ur.expires_at > statement_timestamp())
              AND r.tenant_id = p_tenant_id AND r.is_global IS FALSE
              AND r.code IN ('tenant_admin', 'admin', 'owner', 'socio_admin')
              AND r.name IN ('tenant_admin', 'platform_admin')
          )
        ))
      )
  );
$$;
ALTER FUNCTION audit_log_access.can_read(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION audit_log_access.can_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION audit_log_access.can_read(uuid) TO authenticated;

DROP POLICY IF EXISTS "Platform admins can view audit logs" ON public.admin_audit_logs;
DROP POLICY IF EXISTS "Platform admins read audit logs by role" ON public.admin_audit_logs;
DROP POLICY IF EXISTS audit_logs_read_scoped ON public.admin_audit_logs;
DROP POLICY IF EXISTS audit_logs_read_boundary ON public.admin_audit_logs;
CREATE POLICY audit_logs_read_scoped ON public.admin_audit_logs
  FOR SELECT TO authenticated USING (audit_log_access.can_read(tenant_id));
CREATE POLICY audit_logs_read_boundary ON public.admin_audit_logs
  AS RESTRICTIVE FOR SELECT TO authenticated USING (audit_log_access.can_read(tenant_id));
DROP POLICY IF EXISTS audit_logs_anon_boundary ON public.admin_audit_logs;
CREATE POLICY audit_logs_anon_boundary ON public.admin_audit_logs
  AS RESTRICTIVE FOR SELECT TO anon USING (false);

COMMIT;
