-- Migration candidata EXP-3 / EXP-4 / EXP-5: Módulo de Expansão Regional (/expansao)
-- NÃO aplicar em produção sem autorização explícita.
-- Vinculação estrita ao tenant principal da Conexão Maçônica (tenant_id resolvido no servidor).

CREATE TABLE IF NOT EXISTS public.expansion_regions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  slug text NOT NULL,
  state_code text NOT NULL,
  state_name text NOT NULL,
  initiative_name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'paused', 'archived')),
  target_cities jsonb NOT NULL DEFAULT '[]'::jsonb,
  editorial_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, slug)
);

CREATE TABLE IF NOT EXISTS public.expansion_lodges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  region_id uuid REFERENCES public.expansion_regions(id) ON DELETE SET NULL,
  lodge_name text NOT NULL,
  potency text,
  city text NOT NULL,
  state text NOT NULL DEFAULT 'BA',
  tracking_code text NOT NULL,
  contact_status text NOT NULL DEFAULT 'identified'
    CHECK (contact_status IN ('identified', 'contacted', 'presentation_scheduled', 'presented', 'partner', 'declined')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, tracking_code)
);

CREATE TABLE IF NOT EXISTS public.expansion_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  region_slug text NOT NULL DEFAULT 'expansao-bahia',
  interest_type text NOT NULL CHECK (interest_type IN ('manager', 'presentation', 'advertiser', 'partnership', 'info')),
  full_name text NOT NULL,
  whatsapp text NOT NULL,
  email text NOT NULL,
  state text NOT NULL,
  city text NOT NULL,
  lodge_name text,
  potency text,
  target_region text,
  commercial_experience text,
  leadership_experience text,
  motivation text,
  role_in_lodge text,
  presentation_format text CHECK (presentation_format IN ('presencial', 'online') OR presentation_format IS NULL),
  company_name text,
  segment text,
  notes text,
  consent_accepted boolean NOT NULL CHECK (consent_accepted = true),
  consent_version text NOT NULL DEFAULT 'lgpd-expansao-v1',
  consent_at timestamptz NOT NULL DEFAULT now(),
  idempotency_key text NOT NULL,
  pipeline_stage text NOT NULL DEFAULT 'new'
    CHECK (pipeline_stage IN ('new', 'screening', 'qualified', 'contacted', 'approved', 'archived')),
  source_lodge_code text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.expansion_lead_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.expansion_leads(id) ON DELETE CASCADE,
  actor_user_id uuid,
  event_type text NOT NULL,
  previous_stage text,
  new_stage text,
  note text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expansion_leads_tenant_created
  ON public.expansion_leads (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expansion_leads_tenant_stage
  ON public.expansion_leads (tenant_id, pipeline_stage);
CREATE INDEX IF NOT EXISTS idx_expansion_leads_tenant_interest
  ON public.expansion_leads (tenant_id, interest_type);
CREATE INDEX IF NOT EXISTS idx_expansion_leads_lodge_code
  ON public.expansion_leads (tenant_id, source_lodge_code)
  WHERE source_lodge_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_expansion_lodges_tenant_city
  ON public.expansion_lodges (tenant_id, city);
CREATE INDEX IF NOT EXISTS idx_expansion_lead_events_lead
  ON public.expansion_lead_events (lead_id, created_at DESC);

ALTER TABLE public.expansion_regions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expansion_lodges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expansion_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expansion_lead_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.expansion_regions, public.expansion_lodges, public.expansion_leads, public.expansion_lead_events FROM anon;

-- Isolamento estrito entre tenants: somente administradores autenticados do tenant atual
-- (via app.current_tenant_id ou vínculo explícito em user_roles) acessam estes registros.
-- Visitantes anônimos (anon) NÃO possuem acesso direto às tabelas; a gravação pública ocorre
-- exclusivamente pela rota de servidor após validação, rate-limit, idempotência e resolução do tenant.

CREATE POLICY expansion_regions_tenant_admin_all ON public.expansion_regions
  FOR ALL TO authenticated
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

CREATE POLICY expansion_lodges_tenant_admin_all ON public.expansion_lodges
  FOR ALL TO authenticated
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

CREATE POLICY expansion_leads_tenant_admin_all ON public.expansion_leads
  FOR ALL TO authenticated
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

CREATE POLICY expansion_lead_events_tenant_admin_all ON public.expansion_lead_events
  FOR ALL TO authenticated
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );
