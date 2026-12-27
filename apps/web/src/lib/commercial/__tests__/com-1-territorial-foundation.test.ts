import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isComCrmPortfolioEnvEnabled,
  isComInternationalEnabled,
  isComPolicySimulatorEnvEnabled,
  isComTerritorialFoundationEnvEnabled,
} from '../feature-flag';
import {
  canAccessTerritory,
  isMembershipActiveAt,
  isValidTerritoryHierarchy,
  validateTerritoryInput,
  type CommercialTerritoryMembership,
} from '../territorial-domain';

const ORIG_ENV = {
  FEATURE_COMMERCIAL_MODULE_ENABLED: process.env.FEATURE_COMMERCIAL_MODULE_ENABLED,
  FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED: process.env.FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED,
  FEATURE_COM_CRM_PORTFOLIO_ENABLED: process.env.FEATURE_COM_CRM_PORTFOLIO_ENABLED,
  FEATURE_COM_POLICY_SIMULATOR_ENABLED: process.env.FEATURE_COM_POLICY_SIMULATOR_ENABLED,
  FEATURE_COM_INTERNATIONAL_ENABLED: process.env.FEATURE_COM_INTERNATIONAL_ENABLED,
};

afterEach(() => {
  for (const [k, v] of Object.entries(ORIG_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe('COM-1 — Feature Flags, Hierarquia Territorial, Segurança e Rollback', () => {
  it('mantém todas as novas feature flags OFF por padrão', () => {
    delete process.env.FEATURE_COMMERCIAL_MODULE_ENABLED;
    delete process.env.FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED;
    delete process.env.FEATURE_COM_CRM_PORTFOLIO_ENABLED;
    delete process.env.FEATURE_COM_POLICY_SIMULATOR_ENABLED;
    delete process.env.FEATURE_COM_INTERNATIONAL_ENABLED;

    expect(isComTerritorialFoundationEnvEnabled()).toBe(false);
    expect(isComCrmPortfolioEnvEnabled()).toBe(false);
    expect(isComPolicySimulatorEnvEnabled()).toBe(false);
    expect(isComInternationalEnabled()).toBe(false);
  });

  it('valida hierarquia territorial flexível com níveis opcionais', () => {
    expect(isValidTerritoryHierarchy('country', null)).toBe(true);
    expect(isValidTerritoryHierarchy('commercial_region', 'country')).toBe(true); // pula admin_division
    expect(isValidTerritoryHierarchy('municipality', 'admin_division')).toBe(true); // pula commercial_region
    expect(isValidTerritoryHierarchy('country', 'admin_division')).toBe(false);
    expect(isValidTerritoryHierarchy('commercial_region', 'commercial_region')).toBe(false);
  });

  it('prepara mercados internacionais (D07) sem permitir ativação sem gate específico e exige metas na exclusividade (D08)', () => {
    const uyInactive = validateTerritoryInput({
      code: 'uy-montevideo',
      name: 'Montevidéu',
      level: 'municipality',
      countryCode: 'UY',
      currencyCode: 'UYU',
      status: 'inactive',
      internationalEnabled: false,
    });
    expect(uyInactive.valid).toBe(true);

    const uyActiveBlocked = validateTerritoryInput({
      code: 'uy-montevideo',
      name: 'Montevidéu',
      level: 'municipality',
      countryCode: 'UY',
      currencyCode: 'UYU',
      status: 'active',
      internationalEnabled: false,
    });
    expect(uyActiveBlocked.valid).toBe(false);

    const exclusiveWithoutGoals = validateTerritoryInput({
      code: 'ba-feiradesantana',
      name: 'Feira de Santana',
      level: 'commercial_region',
      countryCode: 'BR',
      currencyCode: 'BRL',
      exclusivityMode: 'conditional_exclusive',
      exclusivityGoals: null,
    });
    expect(exclusiveWithoutGoals.valid).toBe(false);

    const exclusiveWithGoals = validateTerritoryInput({
      code: 'ba-feiradesantana',
      name: 'Feira de Santana',
      level: 'commercial_region',
      countryCode: 'BR',
      currencyCode: 'BRL',
      exclusivityMode: 'conditional_exclusive',
      exclusivityGoals: { min_monthly_active_businesses: 20 },
    });
    expect(exclusiveWithGoals.valid).toBe(true);
  });

  it('aplica isolamento multi-tenant, isolamento territorial e revogação/expiração de vínculos', () => {
    const now = new Date('2026-12-25T12:00:00.000Z');
    const activeMembership: CommercialTerritoryMembership = {
      id: 'm-1',
      tenant_id: 'tenant-a',
      territory_id: 'terr-ba',
      user_id: 'user-1',
      representative_id: null,
      role: 'regional_manager',
      status: 'active',
      starts_at: '2026-01-01T00:00:00.000Z',
      ends_at: '2027-01-01T00:00:00.000Z',
      can_log_for_other_partner: false,
      exclusivity_granted: false,
      exclusivity_review_at: null,
    };

    // Acesso positivo no território autorizado
    expect(
      canAccessTerritory({
        actorTenantId: 'tenant-a',
        targetTenantId: 'tenant-a',
        targetTerritoryId: 'terr-ba',
        isGlobalMaster: false,
        isTenantCentralCommercialAdmin: false,
        memberships: [activeMembership],
        now,
      }),
    ).toBe(true);

    // Negativo: gestor da Bahia não acessa outro território (SP)
    expect(
      canAccessTerritory({
        actorTenantId: 'tenant-a',
        targetTenantId: 'tenant-a',
        targetTerritoryId: 'terr-sp',
        isGlobalMaster: false,
        isTenantCentralCommercialAdmin: false,
        memberships: [activeMembership],
        now,
      }),
    ).toBe(false);

    // Negativo: admin central do Tenant A não acessa Tenant B
    expect(
      canAccessTerritory({
        actorTenantId: 'tenant-a',
        targetTenantId: 'tenant-b',
        targetTerritoryId: 'terr-b1',
        isGlobalMaster: false,
        isTenantCentralCommercialAdmin: true,
        memberships: [activeMembership],
        now,
      }),
    ).toBe(false);

    // Negativo: vínculo revogado ou expirado perde acesso imediatamente
    expect(isMembershipActiveAt({ ...activeMembership, status: 'revoked' }, now)).toBe(false);
    expect(isMembershipActiveAt({ ...activeMembership, ends_at: '2026-12-24T23:59:59.000Z' }, now)).toBe(false);
  });

  it('valida integridade estrutural, RLS, search_path e rollback não destrutivo da migration 282', () => {
    const migrationSql = fs.readFileSync(
      path.resolve(process.cwd(), '../../supabase/migrations/282_com_territorial_foundation.sql'),
      'utf8',
    );
    const rollbackSql = fs.readFileSync(
      path.resolve(process.cwd(), '../../supabase/migrations/rollbacks/282_com_territorial_foundation.rollback.sql'),
      'utf8',
    );

    expect(migrationSql).toContain('ALTER TABLE public.commercial_territories ENABLE ROW LEVEL SECURITY');
    expect(migrationSql).toContain('ALTER TABLE public.commercial_territory_memberships ENABLE ROW LEVEL SECURITY');
    expect(migrationSql).toContain('ALTER TABLE public.commercial_territory_audit_logs ENABLE ROW LEVEL SECURITY');
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS territory_id');

    // Rollback remove apenas objetos da 282, nunca remove tabelas dos Gates 1A–1E
    expect(rollbackSql).toContain('DROP TABLE IF EXISTS public.commercial_territory_audit_logs');
    expect(rollbackSql).toContain('DROP TABLE IF EXISTS public.commercial_territory_memberships');
    expect(rollbackSql).toContain('DROP TABLE IF EXISTS public.commercial_territories');
    expect(rollbackSql).not.toContain('DROP TABLE IF EXISTS public.commercial_leads');
    expect(rollbackSql).not.toContain('DROP TABLE IF EXISTS public.commercial_representatives');
  });
});

