// ============================================================================
// COM-1 — Domínio Comercial e Territorial (Regras Puras)
// ============================================================================

export type CommercialTerritoryLevel =
  | 'country'
  | 'admin_division'
  | 'commercial_region'
  | 'municipality';

export type CommercialTerritoryStatus = 'inactive' | 'active' | 'suspended' | 'archived';

export type CommercialExclusivityMode = 'shared' | 'conditional_exclusive';

export type CommercialTerritoryRole =
  | 'central_admin'
  | 'hq_partner'
  | 'national_manager'
  | 'state_manager'
  | 'regional_manager'
  | 'linked_representative'
  | 'independent_representative'
  | 'indicator'
  | 'operational';

export type CommercialMembershipStatus = 'pending' | 'active' | 'suspended' | 'revoked' | 'expired';

export interface CommercialTerritory {
  id: string;
  tenant_id: string;
  parent_territory_id: string | null;
  expansion_region_id: string | null;
  code: string;
  name: string;
  level: CommercialTerritoryLevel;
  country_code: string;
  admin_division_code: string | null;
  city_code: string | null;
  currency_code: string;
  timezone: string;
  locale: string;
  is_hq_shared: boolean;
  exclusivity_mode: CommercialExclusivityMode;
  exclusivity_goals: Record<string, unknown> | null;
  status: CommercialTerritoryStatus;
}

export interface CommercialTerritoryMembership {
  id: string;
  tenant_id: string;
  territory_id: string;
  user_id: string;
  representative_id: string | null;
  role: CommercialTerritoryRole;
  status: CommercialMembershipStatus;
  starts_at: string;
  ends_at: string | null;
  can_log_for_other_partner: boolean;
  exclusivity_granted: boolean;
  exclusivity_review_at: string | null;
}

const LEVEL_RANK: Record<CommercialTerritoryLevel, number> = {
  country: 1,
  admin_division: 2,
  commercial_region: 3,
  municipality: 4,
};

/**
 * Valida hierarquia flexível (níveis intermediários são opcionais, mas um filho
 * nunca pode ter nível igual ou superior ao pai).
 */
export function isValidTerritoryHierarchy(
  childLevel: CommercialTerritoryLevel,
  parentLevel: CommercialTerritoryLevel | null,
): boolean {
  if (!parentLevel) return true;
  return LEVEL_RANK[childLevel] > LEVEL_RANK[parentLevel];
}

/**
 * Avalia se um vínculo territorial está vigente no instante informado.
 */
export function isMembershipActiveAt(
  membership: Pick<CommercialTerritoryMembership, 'status' | 'starts_at' | 'ends_at'>,
  now: Date = new Date(),
): boolean {
  if (membership.status !== 'active') return false;
  const starts = new Date(membership.starts_at).getTime();
  if (Number.isNaN(starts) || starts > now.getTime()) return false;
  if (membership.ends_at) {
    const ends = new Date(membership.ends_at).getTime();
    if (Number.isNaN(ends) || ends <= now.getTime()) return false;
  }
  return true;
}

/**
 * Verifica isolamento multi-tenant e territorial no servidor.
 * - Master global acessa qualquer tenant/território autorizado.
 * - Admin comercial central acessa apenas o próprio tenant.
 * - Demais papéis acessam exclusivamente territórios com vínculo vigente no mesmo tenant.
 */
export function canAccessTerritory(params: {
  actorTenantId: string;
  targetTenantId: string;
  targetTerritoryId: string;
  isGlobalMaster: boolean;
  isTenantCentralCommercialAdmin: boolean;
  memberships: CommercialTerritoryMembership[];
  now?: Date;
}): boolean {
  if (params.isGlobalMaster) return true;
  if (params.actorTenantId !== params.targetTenantId) return false;
  if (params.isTenantCentralCommercialAdmin) return true;

  const now = params.now ?? new Date();
  return params.memberships.some(
    (m) =>
      m.tenant_id === params.targetTenantId &&
      m.territory_id === params.targetTerritoryId &&
      isMembershipActiveAt(m, now),
  );
}

/**
 * Valida regras de preparação internacional (D07) sem ativar mercados estrangeiros.
 */
export function validateTerritoryInput(input: {
  code: string;
  name: string;
  level: CommercialTerritoryLevel;
  countryCode: string;
  currencyCode: string;
  exclusivityMode?: CommercialExclusivityMode;
  exclusivityGoals?: Record<string, unknown> | null;
  status?: CommercialTerritoryStatus;
  internationalEnabled?: boolean;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.code || !/^[a-z0-9_-]{2,48}$/i.test(input.code.trim())) {
    errors.push('Código territorial inválido (use 2 a 48 caracteres alfanuméricos, hífen ou underscore).');
  }
  if (!input.name || input.name.trim().length < 2) {
    errors.push('Nome do território é obrigatório.');
  }
  const cc = (input.countryCode || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) {
    errors.push('Código de país deve seguir ISO 3166-1 alpha-2 (ex.: BR).');
  }
  const cur = (input.currencyCode || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(cur)) {
    errors.push('Código de moeda deve seguir ISO 4217 (ex.: BRL).');
  }
  if (cc !== 'BR' && input.status === 'active' && !input.internationalEnabled) {
    errors.push('Mercados internacionais não podem ser ativados sem o gate específico de país.');
  }
  if (input.exclusivityMode === 'conditional_exclusive' && (!input.exclusivityGoals || Object.keys(input.exclusivityGoals).length === 0)) {
    errors.push('Exclusividade condicional exige metas objetivas configuradas.');
  }
  return { valid: errors.length === 0, errors };
}

