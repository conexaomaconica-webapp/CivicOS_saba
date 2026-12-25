-- ============================================================================
-- Migration 282: COM-1 — Fundação Comercial e Territorial
-- ============================================================================
-- 100% aditiva e retrocompatível com Gates 1A–1E (migrations 228–243) e
-- Expansão Regional (migration 268). Não altera percentuais, não ativa
-- comissões novas e não obriga preenchimento territorial em registros legados.
-- ============================================================================

-- 1. Territórios comerciais (hierarquia flexível e preparo internacional D07)
CREATE TABLE IF NOT EXISTS public.commercial_territories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  parent_territory_id UUID REFERENCES public.commercial_territories(id) ON DELETE RESTRICT,
  expansion_region_id UUID REFERENCES public.expansion_regions(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('country', 'admin_division', 'commercial_region', 'municipality')),
  country_code CHAR(2) NOT NULL DEFAULT 'BR',
  admin_division_code TEXT,
  city_code TEXT,
  currency_code CHAR(3) NOT NULL DEFAULT 'BRL',
  timezone TEXT NOT NULL DEFAULT 'America/Bahia',
  locale TEXT NOT NULL DEFAULT 'pt-BR',
  is_hq_shared BOOLEAN NOT NULL DEFAULT false,
  exclusivity_mode TEXT NOT NULL DEFAULT 'shared' CHECK (exclusivity_mode IN ('shared', 'conditional_exclusive')),
  exclusivity_goals JSONB,
  status TEXT NOT NULL DEFAULT 'inactive' CHECK (status IN ('inactive', 'active', 'suspended', 'archived')),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_commercial_territories_tenant_code UNIQUE (tenant_id, code),
  CONSTRAINT chk_commercial_territories_country_upper CHECK (country_code = upper(country_code)),
  CONSTRAINT chk_commercial_territories_currency_upper CHECK (currency_code = upper(currency_code)),
  CONSTRAINT chk_commercial_territories_no_self_parent CHECK (parent_territory_id IS NULL OR parent_territory_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_commercial_territories_tenant_level
  ON public.commercial_territories (tenant_id, level, status);

CREATE INDEX IF NOT EXISTS idx_commercial_territories_parent
  ON public.commercial_territories (tenant_id, parent_territory_id)
  WHERE parent_territory_id IS NOT NULL;

-- 2. Vínculos comerciais com território, papel, situação e vigência
CREATE TABLE IF NOT EXISTS public.commercial_territory_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  territory_id UUID NOT NULL REFERENCES public.commercial_territories(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  representative_id UUID REFERENCES public.commercial_representatives(id) ON DELETE SET NULL,
  role TEXT NOT NULL CHECK (
    role IN (
      'central_admin',
      'hq_partner',
      'national_manager',
      'state_manager',
      'regional_manager',
      'linked_representative',
      'independent_representative',
      'indicator',
      'operational'
    )
  ),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended', 'revoked', 'expired')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  can_log_for_other_partner BOOLEAN NOT NULL DEFAULT false,
  exclusivity_granted BOOLEAN NOT NULL DEFAULT false,
  exclusivity_review_at TIMESTAMPTZ,
  granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  revoked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_commercial_memberships_period CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_commercial_memberships_tenant_user
  ON public.commercial_territory_memberships (tenant_id, user_id, status);

CREATE INDEX IF NOT EXISTS idx_commercial_memberships_territory_role
  ON public.commercial_territory_memberships (tenant_id, territory_id, role, status);

-- Impede dois vínculos ativos simultâneos com o mesmo papel no mesmo território para o mesmo usuário
CREATE UNIQUE INDEX IF NOT EXISTS uq_commercial_memberships_active_role
  ON public.commercial_territory_memberships (tenant_id, territory_id, user_id, role)
  WHERE status = 'active';

-- 3. Auditoria append-only de territórios e vínculos
CREATE TABLE IF NOT EXISTS public.commercial_territory_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  territory_id UUID REFERENCES public.commercial_territories(id) ON DELETE SET NULL,
  membership_id UUID REFERENCES public.commercial_territory_memberships(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  before_value JSONB,
  after_value JSONB,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commercial_territory_audit_tenant
  ON public.commercial_territory_audit_logs (tenant_id, created_at DESC);

-- 4. Extensão aditiva e opcional em commercial_leads (zero obrigatoriedade para legados)
ALTER TABLE public.commercial_leads
  ADD COLUMN IF NOT EXISTS territory_id UUID REFERENCES public.commercial_territories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS country_code CHAR(2) NOT NULL DEFAULT 'BR',
  ADD COLUMN IF NOT EXISTS tax_id_type TEXT,
  ADD COLUMN IF NOT EXISTS tax_id_normalized TEXT;

CREATE INDEX IF NOT EXISTS idx_commercial_leads_tenant_territory
  ON public.commercial_leads (tenant_id, territory_id)
  WHERE territory_id IS NOT NULL;

-- 5. Funções auxiliares e triggers de integridade hierárquica/cross-tenant
CREATE OR REPLACE FUNCTION public.guard_commercial_territory_hierarchy()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_parent_tenant UUID;
  v_has_cycle BOOLEAN;
BEGIN
  IF NEW.parent_territory_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_territory_id = NEW.id THEN
    RAISE EXCEPTION 'TERRITORY_CYCLE_DETECTED: Um território não pode ser pai de si mesmo.';
  END IF;

  SELECT t.tenant_id INTO v_parent_tenant
  FROM public.commercial_territories t
  WHERE t.id = NEW.parent_territory_id;

  IF v_parent_tenant IS NULL THEN
    RAISE EXCEPTION 'TERRITORY_PARENT_NOT_FOUND: Território pai não encontrado.';
  END IF;

  IF v_parent_tenant <> NEW.tenant_id THEN
    RAISE EXCEPTION 'TERRITORY_CROSS_TENANT_PARENT: Território pai pertence a outro tenant.';
  END IF;

  WITH RECURSIVE ancestors AS (
    SELECT t.id, t.parent_territory_id
    FROM public.commercial_territories t
    WHERE t.id = NEW.parent_territory_id
    UNION ALL
    SELECT p.id, p.parent_territory_id
    FROM public.commercial_territories p
    JOIN ancestors a ON p.id = a.parent_territory_id
  )
  SELECT EXISTS (SELECT 1 FROM ancestors WHERE id = NEW.id) INTO v_has_cycle;

  IF v_has_cycle THEN
    RAISE EXCEPTION 'TERRITORY_CYCLE_DETECTED: Ciclo hierárquico detectado na árvore territorial.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_commercial_territories_hierarchy_guard ON public.commercial_territories;
CREATE TRIGGER trg_commercial_territories_hierarchy_guard
  BEFORE INSERT OR UPDATE OF parent_territory_id, tenant_id ON public.commercial_territories
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_commercial_territory_hierarchy();

CREATE OR REPLACE FUNCTION public.guard_commercial_membership_tenant()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_territory_tenant UUID;
BEGIN
  SELECT t.tenant_id INTO v_territory_tenant
  FROM public.commercial_territories t
  WHERE t.id = NEW.territory_id;

  IF v_territory_tenant IS NULL OR v_territory_tenant <> NEW.tenant_id THEN
    RAISE EXCEPTION 'MEMBERSHIP_CROSS_TENANT: Vínculo territorial exige mesmo tenant do território.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_commercial_memberships_tenant_guard ON public.commercial_territory_memberships;
CREATE TRIGGER trg_commercial_memberships_tenant_guard
  BEFORE INSERT OR UPDATE OF territory_id, tenant_id ON public.commercial_territory_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_commercial_membership_tenant();

-- 6. Funções auxiliares de autorização territorial (SECURITY DEFINER + search_path seguro)
CREATE OR REPLACE FUNCTION public.is_active_commercial_territory_member(
  p_tenant_id UUID,
  p_territory_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.commercial_territory_memberships m
    WHERE m.tenant_id = p_tenant_id
      AND m.territory_id = p_territory_id
      AND m.user_id = p_user_id
      AND m.status = 'active'
      AND m.starts_at <= now()
      AND (m.ends_at IS NULL OR m.ends_at > now())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_commercial_territory_central_admin(
  p_tenant_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_user_id
      AND lower(coalesce(p.role, '')) = 'master'
  )
  OR EXISTS (
    SELECT 1
    FROM public.commercial_access_grants g
    WHERE g.tenant_id = p_tenant_id
      AND g.user_id = p_user_id
      AND g.revoked_at IS NULL
      AND g.permission IN ('commercial_admin', 'commercial_manage')
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_commercial_territory_member(UUID, UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_commercial_territory_member(UUID, UUID, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_commercial_territory_central_admin(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_commercial_territory_central_admin(UUID, UUID) TO authenticated, service_role;

-- 6. RLS estrito (isolamento multi-tenant e territorial)
ALTER TABLE public.commercial_territories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_territory_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_territory_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Territories readable by central admin or active member" ON public.commercial_territories;
CREATE POLICY "Territories readable by central admin or active member"
  ON public.commercial_territories FOR SELECT
  USING (
    public.is_commercial_territory_central_admin(tenant_id, auth.uid())
    OR public.is_active_commercial_territory_member(tenant_id, id, auth.uid())
  );

DROP POLICY IF EXISTS "Territories managed by central admin" ON public.commercial_territories;
CREATE POLICY "Territories managed by central admin"
  ON public.commercial_territories FOR ALL
  USING (public.is_commercial_territory_central_admin(tenant_id, auth.uid()))
  WITH CHECK (public.is_commercial_territory_central_admin(tenant_id, auth.uid()));

DROP POLICY IF EXISTS "Memberships readable by self or central admin" ON public.commercial_territory_memberships;
CREATE POLICY "Memberships readable by self or central admin"
  ON public.commercial_territory_memberships FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.is_commercial_territory_central_admin(tenant_id, auth.uid())
  );

DROP POLICY IF EXISTS "Memberships managed by central admin" ON public.commercial_territory_memberships;
CREATE POLICY "Memberships managed by central admin"
  ON public.commercial_territory_memberships FOR ALL
  USING (public.is_commercial_territory_central_admin(tenant_id, auth.uid()))
  WITH CHECK (public.is_commercial_territory_central_admin(tenant_id, auth.uid()));

DROP POLICY IF EXISTS "Territory audit logs readable by central admin" ON public.commercial_territory_audit_logs;
CREATE POLICY "Territory audit logs readable by central admin"
  ON public.commercial_territory_audit_logs FOR SELECT
  USING (public.is_commercial_territory_central_admin(tenant_id, auth.uid()));

DROP POLICY IF EXISTS "Territory audit logs insertable by central admin" ON public.commercial_territory_audit_logs;
CREATE POLICY "Territory audit logs insertable by central admin"
  ON public.commercial_territory_audit_logs FOR INSERT
  WITH CHECK (public.is_commercial_territory_central_admin(tenant_id, auth.uid()));

