CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
$$;
CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text, status text, deleted_at timestamptz, name text);
CREATE TABLE public.tenant_members (tenant_id uuid,user_id uuid,role text,approved_at timestamptz);
CREATE TABLE public.roles (id integer PRIMARY KEY,tenant_id uuid,code text,name text,is_global boolean);
CREATE TABLE public.user_roles (user_id uuid,role_id integer,tenant_id uuid,status text,expires_at timestamptz);
CREATE TABLE public.businesses (id uuid PRIMARY KEY,tenant_id uuid,owner_id uuid,name text,
  publication_status text,commercial_status text,updated_at timestamptz,plan_code text);
CREATE TABLE public.masonic_affiliations (user_id uuid,lodge_name text,spouse_mason_name text,created_at timestamptz);
CREATE TABLE public.business_masonic_links (id uuid DEFAULT gen_random_uuid(),tenant_id uuid,business_id uuid,
  status text,valid_until timestamptz,created_at timestamptz DEFAULT now());
CREATE TABLE public.contracts (id uuid PRIMARY KEY,tenant_id uuid,business_id uuid,status text);
CREATE TABLE public.contract_acceptances (contract_id uuid);
CREATE TABLE public.contract_snapshots (id uuid DEFAULT gen_random_uuid(),contract_id uuid,rendered_text text,
  created_at timestamptz DEFAULT now());
CREATE TABLE public.subscriptions (id uuid DEFAULT gen_random_uuid(),tenant_id uuid,business_id uuid,
  status text,created_at timestamptz DEFAULT now());
CREATE TABLE public.business_recognitions (tenant_id uuid,business_id uuid);
CREATE TABLE public.plan_entitlements (tenant_id uuid,plan_code text);
CREATE TABLE public.admin_audit_logs (id uuid DEFAULT gen_random_uuid(),tenant_id uuid,actor_id uuid,
  entity_type text,entity_id uuid,action text,before_value jsonb,after_value jsonb,created_at timestamptz DEFAULT now(),
  CHECK (action <> 'BUSINESS_PUBLISHED' OR actor_id IS NOT NULL));
-- Na fixture, as assinaturas antigas só servem para verificar a troca dos grants.
CREATE FUNCTION public.get_admin_approval_dossier_360(p_business_id uuid) RETURNS jsonb
  LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT '{}'::jsonb $$;
CREATE FUNCTION public.admin_finalize_business_approval(p_business_id uuid) RETURNS jsonb
  LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT '{}'::jsonb $$;
GRANT EXECUTE ON FUNCTION public.get_admin_approval_dossier_360(uuid),
  public.admin_finalize_business_approval(uuid) TO anon,authenticated,service_role;
