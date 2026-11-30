CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text, status text, deleted_at timestamptz);
CREATE TABLE public.tenant_members (tenant_id uuid,user_id uuid,role text, approved_at timestamptz);
CREATE TABLE public.roles (id int PRIMARY KEY,tenant_id uuid,name text,code text,is_global boolean);
CREATE TABLE public.user_roles (user_id uuid,role_id int,tenant_id uuid,status text,expires_at timestamptz);
CREATE TABLE public.admin_audit_logs (tenant_id uuid,actor_id uuid NOT NULL);
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.admin_audit_logs TO anon,authenticated,service_role;
GRANT SELECT ON public.roles,public.user_roles TO anon,authenticated;
CREATE POLICY "Platform admins can view audit logs" ON public.admin_audit_logs FOR SELECT TO PUBLIC USING (
  EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON ur.role_id=r.id
          WHERE ur.user_id=auth.uid() AND r.name IN ('platform_admin','tenant_admin'))
);
CREATE POLICY "Platform admins read audit logs by role" ON public.admin_audit_logs FOR SELECT TO authenticated
  USING (public.has_platform_admin_access());
CREATE POLICY "Platform admins insert own audit logs" ON public.admin_audit_logs FOR INSERT TO authenticated
  WITH CHECK (public.has_platform_admin_access() AND actor_id=auth.uid());
INSERT INTO public.roles VALUES
  (1,'00000000-0000-0000-0000-000000000101','tenant_admin','tenant_admin',false),
  (2,'00000000-0000-0000-0000-000000000102','tenant_admin','tenant_admin',false);
INSERT INTO public.admin_audit_logs VALUES
  ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000001'),
  (NULL,'00000000-0000-0000-0000-000000000001');
