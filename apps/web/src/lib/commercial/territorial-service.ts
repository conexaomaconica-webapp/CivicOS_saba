'use server';

import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { createServerSideClient } from '@/lib/supabase/server';
import { getRequestHost, resolveStrictDomainTenantId } from '@/lib/tenant/tenant-policy';
import { getProfileAuthorization } from '@/lib/member/profile-access-service';
import { isComInternationalEnabled, isComTerritorialFoundationEnvEnabled } from './feature-flag';
import {
  canAccessTerritory,
  isValidTerritoryHierarchy,
  validateTerritoryInput,
  type CommercialExclusivityMode,
  type CommercialMembershipStatus,
  type CommercialTerritory,
  type CommercialTerritoryLevel,
  type CommercialTerritoryMembership,
  type CommercialTerritoryRole,
  type CommercialTerritoryStatus,
} from './territorial-domain';

async function resolveTerritorialActorContext() {
  const supabase = await createServerSideClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    throw new Error('UNAUTHORIZED: Sessão expirada ou usuário não autenticado.');
  }

  const host = await getRequestHost();
  const tenantId = await resolveStrictDomainTenantId(supabase, host);
  const profile = await getProfileAuthorization(supabase, authData.user.id);
  const role = String(profile?.role || '').trim().toLowerCase();
  const isGlobalMaster = role === 'master';

  const adminDb = createServiceRoleClient();
  if (!adminDb) {
    throw new Error('SERVICE_UNAVAILABLE: Cliente administrativo indisponível.');
  }

  let isTenantCentralCommercialAdmin = isGlobalMaster;
  if (!isTenantCentralCommercialAdmin) {
    const { data: grant } = await adminDb
      .from('commercial_access_grants')
      .select('permission')
      .eq('tenant_id', tenantId)
      .eq('user_id', authData.user.id)
      .is('revoked_at', null)
      .in('permission', ['commercial_admin', 'commercial_manage'])
      .maybeSingle();
    isTenantCentralCommercialAdmin = Boolean(grant);
  }

  return {
    userId: authData.user.id,
    tenantId,
    isGlobalMaster,
    isTenantCentralCommercialAdmin,
    adminDb,
  };
}

export async function listAuthorizedCommercialTerritoriesAction(): Promise<{
  success: boolean;
  data?: CommercialTerritory[];
  error?: string;
}> {
  try {
    if (!isComTerritorialFoundationEnvEnabled()) {
      return { success: false, error: 'Módulo territorial COM-1 desativado por feature flag.' };
    }

    const ctx = await resolveTerritorialActorContext();
    const { data: territories, error } = await ctx.adminDb
      .from('commercial_territories')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('level', { ascending: true })
      .order('name', { ascending: true });

    if (error) return { success: false, error: error.message };

    if (ctx.isGlobalMaster || ctx.isTenantCentralCommercialAdmin) {
      return { success: true, data: (territories || []) as CommercialTerritory[] };
    }

    const { data: memberships } = await ctx.adminDb
      .from('commercial_territory_memberships')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .eq('user_id', ctx.userId);

    const typedMemberships = (memberships || []) as CommercialTerritoryMembership[];
    const allowed = ((territories || []) as CommercialTerritory[]).filter((t) =>
      canAccessTerritory({
        actorTenantId: ctx.tenantId,
        targetTenantId: t.tenant_id,
        targetTerritoryId: t.id,
        isGlobalMaster: false,
        isTenantCentralCommercialAdmin: false,
        memberships: typedMemberships,
      }),
    );

    return { success: true, data: allowed };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao listar territórios.' };
  }
}

export async function createCommercialTerritoryAction(input: {
  code: string;
  name: string;
  level: CommercialTerritoryLevel;
  parentTerritoryId?: string | null;
  expansionRegionId?: string | null;
  countryCode?: string;
  adminDivisionCode?: string | null;
  cityCode?: string | null;
  currencyCode?: string;
  timezone?: string;
  locale?: string;
  isHqShared?: boolean;
  exclusivityMode?: CommercialExclusivityMode;
  exclusivityGoals?: Record<string, unknown> | null;
  status?: CommercialTerritoryStatus;
}): Promise<{ success: boolean; data?: CommercialTerritory; error?: string }> {
  try {
    if (!isComTerritorialFoundationEnvEnabled()) {
      return { success: false, error: 'Módulo territorial COM-1 desativado por feature flag.' };
    }

    const ctx = await resolveTerritorialActorContext();
    if (!ctx.isTenantCentralCommercialAdmin) {
      return { success: false, error: 'FORBIDDEN: Apenas administração comercial central ou master pode criar territórios.' };
    }

    const countryCode = (input.countryCode || 'BR').trim().toUpperCase();
    const currencyCode = (input.currencyCode || 'BRL').trim().toUpperCase();
    const validation = validateTerritoryInput({
      code: input.code,
      name: input.name,
      level: input.level,
      countryCode,
      currencyCode,
      exclusivityMode: input.exclusivityMode,
      exclusivityGoals: input.exclusivityGoals,
      status: input.status ?? 'inactive',
      internationalEnabled: isComInternationalEnabled(),
    });
    if (!validation.valid) {
      return { success: false, error: validation.errors.join(' ') };
    }

    if (input.parentTerritoryId) {
      const { data: parent } = await ctx.adminDb
        .from('commercial_territories')
        .select('id, level')
        .eq('id', input.parentTerritoryId)
        .eq('tenant_id', ctx.tenantId)
        .maybeSingle();
      if (!parent) {
        return { success: false, error: 'Território pai não encontrado neste tenant.' };
      }
      if (!isValidTerritoryHierarchy(input.level, parent.level as CommercialTerritoryLevel)) {
        return { success: false, error: 'Hierarquia territorial inválida: o nível filho deve ser inferior ao pai.' };
      }
    }

    const { data: created, error } = await ctx.adminDb
      .from('commercial_territories')
      .insert({
        tenant_id: ctx.tenantId,
        parent_territory_id: input.parentTerritoryId ?? null,
        expansion_region_id: input.expansionRegionId ?? null,
        code: input.code.trim().toLowerCase(),
        name: input.name.trim(),
        level: input.level,
        country_code: countryCode,
        admin_division_code: input.adminDivisionCode?.trim() || null,
        city_code: input.cityCode?.trim() || null,
        currency_code: currencyCode,
        timezone: input.timezone?.trim() || 'America/Bahia',
        locale: input.locale?.trim() || 'pt-BR',
        is_hq_shared: Boolean(input.isHqShared),
        exclusivity_mode: input.exclusivityMode ?? 'shared',
        exclusivity_goals: input.exclusivityGoals ?? null,
        status: input.status ?? 'inactive',
        created_by: ctx.userId,
      })
      .select('*')
      .single();

    if (error || !created) {
      return { success: false, error: error?.message || 'Erro ao criar território.' };
    }

    await ctx.adminDb.from('commercial_territory_audit_logs').insert({
      tenant_id: ctx.tenantId,
      territory_id: created.id,
      actor_user_id: ctx.userId,
      action: 'TERRITORY_CREATED',
      after_value: { code: created.code, level: created.level, country_code: created.country_code, status: created.status },
      reason: 'Criação de território comercial (COM-1).',
    });

    return { success: true, data: created as CommercialTerritory };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao criar território.' };
  }
}

export async function grantCommercialTerritoryMembershipAction(input: {
  territoryId: string;
  userId: string;
  representativeId?: string | null;
  role: CommercialTerritoryRole;
  status?: CommercialMembershipStatus;
  startsAt?: string;
  endsAt?: string | null;
  canLogForOtherPartner?: boolean;
  reason?: string;
}): Promise<{ success: boolean; data?: CommercialTerritoryMembership; error?: string }> {
  try {
    if (!isComTerritorialFoundationEnvEnabled()) {
      return { success: false, error: 'Módulo territorial COM-1 desativado por feature flag.' };
    }

    const ctx = await resolveTerritorialActorContext();
    if (!ctx.isTenantCentralCommercialAdmin) {
      return { success: false, error: 'FORBIDDEN: Sem permissão para conceder vínculo territorial.' };
    }

    const { data: territory } = await ctx.adminDb
      .from('commercial_territories')
      .select('id')
      .eq('id', input.territoryId)
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle();
    if (!territory) {
      return { success: false, error: 'Território não encontrado neste tenant.' };
    }

    const { data: created, error } = await ctx.adminDb
      .from('commercial_territory_memberships')
      .insert({
        tenant_id: ctx.tenantId,
        territory_id: input.territoryId,
        user_id: input.userId,
        representative_id: input.representativeId ?? null,
        role: input.role,
        status: input.status ?? 'active',
        starts_at: input.startsAt ?? new Date().toISOString(),
        ends_at: input.endsAt ?? null,
        can_log_for_other_partner: Boolean(input.canLogForOtherPartner),
        granted_by: ctx.userId,
      })
      .select('*')
      .single();

    if (error || !created) {
      return { success: false, error: error?.message || 'Erro ao conceder vínculo territorial.' };
    }

    await ctx.adminDb.from('commercial_territory_audit_logs').insert({
      tenant_id: ctx.tenantId,
      territory_id: input.territoryId,
      membership_id: created.id,
      actor_user_id: ctx.userId,
      action: 'MEMBERSHIP_GRANTED',
      after_value: { user_id: input.userId, role: input.role, status: created.status },
      reason: input.reason?.trim() || 'Concessão de vínculo territorial.',
    });

    return { success: true, data: created as CommercialTerritoryMembership };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao conceder vínculo.' };
  }
}

export async function revokeCommercialTerritoryMembershipAction(input: {
  membershipId: string;
  reason: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    if (!isComTerritorialFoundationEnvEnabled()) {
      return { success: false, error: 'Módulo territorial COM-1 desativado por feature flag.' };
    }

    const ctx = await resolveTerritorialActorContext();
    if (!ctx.isTenantCentralCommercialAdmin) {
      return { success: false, error: 'FORBIDDEN: Sem permissão para revogar vínculo territorial.' };
    }

    const { data: current } = await ctx.adminDb
      .from('commercial_territory_memberships')
      .select('*')
      .eq('id', input.membershipId)
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle();

    if (!current) {
      return { success: false, error: 'Vínculo não encontrado neste tenant.' };
    }

    const nowIso = new Date().toISOString();
    const { error } = await ctx.adminDb
      .from('commercial_territory_memberships')
      .update({
        status: 'revoked',
        revoked_by: ctx.userId,
        revoked_at: nowIso,
        revocation_reason: input.reason.trim() || 'Revogação administrativa',
        updated_at: nowIso,
      })
      .eq('id', current.id);

    if (error) return { success: false, error: error.message };

    await ctx.adminDb.from('commercial_territory_audit_logs').insert({
      tenant_id: ctx.tenantId,
      territory_id: current.territory_id,
      membership_id: current.id,
      actor_user_id: ctx.userId,
      action: 'MEMBERSHIP_REVOKED',
      before_value: { status: current.status, role: current.role },
      after_value: { status: 'revoked' },
      reason: input.reason.trim() || 'Revogação administrativa',
    });

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao revogar vínculo.' };
  }
}

