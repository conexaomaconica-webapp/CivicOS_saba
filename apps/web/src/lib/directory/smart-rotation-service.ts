'use server';

import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { createServerSideClient } from '@/lib/supabase/server';
import { isPlatformAdminRole } from '@/lib/auth/admin-roles';
import { getCanonicalAdminTenantAction } from '@/app/actions/admin-tenant-context';
import {
  DEFAULT_SMART_ROTATION_SETTINGS,
  computeRotationDistribution,
  validateRotationSettings,
  type PlanMultipliers,
  type RotationCandidateInput,
  type RotationScoredItem,
  type SmartRotationSettings,
} from './smart-rotation-engine';

export interface SmartRotationCycleSummary {
  id: string;
  context_key: string;
  cycle_number: number;
  mode: 'balanced' | 'smart_boost';
  eligible_count: number;
  first_page_size: number;
  status: string;
  starts_at: string;
  expires_at: string;
  generated_by: string;
}

export interface SmartRotationAuditEntry {
  id: string;
  created_at: string;
  action_type: string;
  actor_email: string;
  summary: string;
}

export interface AdminSmartRotationOverview {
  tenantId: string;
  settings: SmartRotationSettings;
  eligibleBusinessesCount: number;
  activeCycle: SmartRotationCycleSummary | null;
  lastCycle: SmartRotationCycleSummary | null;
  nextCycleEstimateAt: string | null;
  auditHistory: SmartRotationAuditEntry[];
}

export interface ActionResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

interface ProfileRow {
  id: string;
  role: string | null;
  status: string | null;
  deleted_at: string | null;
}

interface TenantMemberRow {
  role: string;
  approved_at: string | null;
}

interface RotationSettingsRow {
  tenant_id: string;
  rotation_enabled: boolean;
  smart_boost_enabled: boolean;
  renewal_interval_hours: number;
  impressions_window_days: number;
  prioritize_new_businesses: boolean;
  new_business_priority_days: number;
  prioritize_low_exposure: boolean;
  consider_plan_priority: boolean;
  diversify_segments: boolean;
  avoid_consecutive_first_page: boolean;
  apply_on_home: boolean;
  apply_on_directory_without_search: boolean;
  apply_on_web: boolean;
  apply_on_android: boolean;
  apply_on_ios: boolean;
  weight_impressions_deficit: number;
  weight_time_without_exposure: number;
  weight_plan_priority: number;
  weight_new_business: number;
  weight_controlled_random: number;
  plan_multipliers: PlanMultipliers | null;
  first_page_size: number;
  timezone: string | null;
  updated_by: string | null;
  updated_at: string;
}

interface AuditLogRow {
  id: string;
  created_at: string;
  action: string;
  reason: string | null;
  after_value: { actor_email?: string; summary?: string } | null;
}

interface BusinessPreviewRow {
  id: string;
  name: string;
  plan_tier: string | null;
  published_at: string | null;
  created_at: string;
  business_categories: Array<{ categories: { slug: string } | null }> | null;
}

interface RotationHistoryRow {
  business_id: string;
  first_page_appearances: number | null;
  last_first_page_cycle_number: number | null;
}

interface AnalyticsImpressionRow {
  business_id: string | null;
  metadata: { origin?: string } | null;
}

interface QueryResult<T> {
  data: T | null;
  error: { message: string } | null;
  count?: number | null;
}

interface QueryBuilder<Row> extends PromiseLike<QueryResult<Row[]>> {
  select: (columns: string, opts?: { count?: 'exact'; head?: boolean }) => QueryBuilder<Row>;
  insert: (values: Record<string, unknown>) => PromiseLike<QueryResult<Row[]>>;
  upsert: (values: Record<string, unknown>, opts?: { onConflict?: string }) => PromiseLike<QueryResult<Row[]>>;
  update: (values: Record<string, unknown>) => QueryBuilder<Row>;
  eq: (col: string, val: string | boolean) => QueryBuilder<Row>;
  in: (col: string, vals: string[]) => QueryBuilder<Row>;
  gte: (col: string, val: string) => QueryBuilder<Row>;
  not: (col: string, op: string, val: null) => QueryBuilder<Row>;
  order: (col: string, opts: { ascending: boolean }) => QueryBuilder<Row>;
  limit: (n: number) => QueryBuilder<Row>;
  maybeSingle: () => PromiseLike<QueryResult<Row>>;
}

interface TypedServiceClient {
  from: <Row = Record<string, unknown>>(table: string) => QueryBuilder<Row>;
  rpc: <T = string | null>(fn: string, params: Record<string, unknown>) => PromiseLike<QueryResult<T>>;
}

function getServiceSupabase(): TypedServiceClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || 'sb_secret_key';
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as unknown as TypedServiceClient;
}

async function assertAdminContext(): Promise<
  | {
      ok: true;
      userId: string;
      userEmail: string;
      tenantId: string;
    }
  | { ok: false; error: string }
> {
  const supabase = await createServerSideClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { ok: false, error: 'Sessão administrativa não autenticada.' };
  }

  const user = authData.user;
  const adminDb = getServiceSupabase();

  const { data: profile } = await adminDb
    .from<ProfileRow>('profiles')
    .select('id, role, status, deleted_at')
    .eq('id', user.id)
    .maybeSingle();

  const tenantResult = await getCanonicalAdminTenantAction();
  const tenantId = tenantResult.tenantId;
  if (!tenantResult.success || !tenantId) {
    return { ok: false, error: tenantResult.error || 'Tenant administrativo não resolvido.' };
  }

  const hasProfileAdmin = Boolean(
    profile && profile.status === 'active' && !profile.deleted_at && isPlatformAdminRole(profile.role),
  );

  if (!hasProfileAdmin) {
    const { data: member } = await adminDb
      .from<TenantMemberRow>('tenant_members')
      .select('role, approved_at')
      .eq('tenant_id', tenantId)
      .eq('user_id', user.id)
      .not('approved_at', 'is', null)
      .maybeSingle();

    const allowedMember = Boolean(
      member && ['admin', 'tenant_admin', 'owner', 'socio_admin'].includes(member.role),
    );
    if (!allowedMember) {
      return { ok: false, error: 'Permissão insuficiente para gerenciar visibilidade e impulsionamento.' };
    }
  }

  return {
    ok: true,
    userId: user.id,
    userEmail: user.email || 'admin@conexaomaconica.com.br',
    tenantId,
  };
}

function mapRowToSettings(row: RotationSettingsRow | null | undefined): SmartRotationSettings {
  if (!row) return { ...DEFAULT_SMART_ROTATION_SETTINGS };
  return validateRotationSettings({
    rotation_enabled: Boolean(row.rotation_enabled),
    smart_boost_enabled: Boolean(row.smart_boost_enabled),
    renewal_interval_hours: Number(row.renewal_interval_hours ?? 3) as SmartRotationSettings['renewal_interval_hours'],
    impressions_window_days: Number(row.impressions_window_days ?? 7) as SmartRotationSettings['impressions_window_days'],
    prioritize_new_businesses: row.prioritize_new_businesses !== false,
    new_business_priority_days: Number(row.new_business_priority_days ?? 15),
    prioritize_low_exposure: row.prioritize_low_exposure !== false,
    consider_plan_priority: Boolean(row.consider_plan_priority),
    diversify_segments: row.diversify_segments !== false,
    avoid_consecutive_first_page: row.avoid_consecutive_first_page !== false,
    apply_on_home: row.apply_on_home !== false,
    apply_on_directory_without_search: Boolean(row.apply_on_directory_without_search),
    apply_on_web: row.apply_on_web !== false,
    apply_on_android: row.apply_on_android !== false,
    apply_on_ios: row.apply_on_ios !== false,
    weights: {
      impressions_deficit: Number(row.weight_impressions_deficit ?? 40),
      time_without_exposure: Number(row.weight_time_without_exposure ?? 35),
      plan_priority: Number(row.weight_plan_priority ?? 0),
      new_business: Number(row.weight_new_business ?? 15),
      controlled_random: Number(row.weight_controlled_random ?? 10),
    },
    plan_multipliers: row.plan_multipliers || DEFAULT_SMART_ROTATION_SETTINGS.plan_multipliers,
    first_page_size: Number(row.first_page_size ?? 12),
    timezone: String(row.timezone || 'America/Sao_Paulo'),
  }).normalized;
}

function revalidatePublicDirectoryPaths() {
  try {
    revalidatePath('/');
    revalidatePath('/guia');
    revalidatePath('/guia/empresas');
    revalidatePath('/admin/visibilidade');
  } catch {
    // Em testes unitários sem runtime Next.js, ignorar revalidatePath
  }
}

export async function getAdminSmartRotationOverviewAction(): Promise<ActionResponse<AdminSmartRotationOverview>> {
  try {
    const auth = await assertAdminContext();
    if (!auth.ok) return { success: false, error: auth.error };

    const adminDb = getServiceSupabase();

    const [settingsRes, cyclesRes, eligibleRes, auditRes] = await Promise.all([
      adminDb
        .from<RotationSettingsRow>('business_rotation_settings')
        .select('*')
        .eq('tenant_id', auth.tenantId)
        .maybeSingle(),
      adminDb
        .from<SmartRotationCycleSummary>('business_rotation_cycles')
        .select('id, context_key, cycle_number, mode, eligible_count, first_page_size, status, starts_at, expires_at, generated_by')
        .eq('tenant_id', auth.tenantId)
        .eq('context_key', 'all')
        .order('cycle_number', { ascending: false })
        .limit(5),
      adminDb
        .from<{ id: string }>('businesses')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', auth.tenantId)
        .eq('is_active', true)
        .eq('publication_status', 'published'),
      adminDb
        .from<AuditLogRow>('admin_audit_logs')
        .select('id, created_at, action, reason, before_value, after_value')
        .eq('tenant_id', auth.tenantId)
        .in('action', ['ROTATION_SETTINGS_UPDATED', 'ROTATION_SETTINGS_RESET', 'ROTATION_CYCLE_FORCED'])
        .order('created_at', { ascending: false })
        .limit(15),
    ]);

    const settings = mapRowToSettings(settingsRes.data);
    const cycles = Array.isArray(cyclesRes.data) ? cyclesRes.data : [];
    const activeCycle = cycles.find((c) => c.status === 'active') ?? null;
    const lastCycle = cycles[0] ?? null;
    const nextCycleEstimateAt =
      settings.rotation_enabled && activeCycle
        ? activeCycle.expires_at
        : settings.rotation_enabled
          ? new Date(Date.now() + settings.renewal_interval_hours * 3_600_000).toISOString()
          : null;

    const auditHistory: SmartRotationAuditEntry[] = (Array.isArray(auditRes.data) ? auditRes.data : []).map((row) => ({
      id: String(row.id),
      created_at: String(row.created_at),
      action_type: String(row.action),
      actor_email: String(row.after_value?.actor_email || 'admin'),
      summary: String(row.reason || row.after_value?.summary || row.action),
    }));

    return {
      success: true,
      data: {
        tenantId: auth.tenantId,
        settings,
        eligibleBusinessesCount: Number(eligibleRes.count || 0),
        activeCycle,
        lastCycle,
        nextCycleEstimateAt,
        auditHistory,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao carregar configurações de visibilidade.',
    };
  }
}

export async function saveSmartRotationSettingsAction(
  input: Partial<SmartRotationSettings>,
): Promise<ActionResponse<SmartRotationSettings>> {
  try {
    const auth = await assertAdminContext();
    if (!auth.ok) return { success: false, error: auth.error };

    const sanitizedInput: Partial<SmartRotationSettings> = {
      ...input,
      smart_boost_enabled: input.rotation_enabled ? Boolean(input.smart_boost_enabled) : false,
    };

    const validation = validateRotationSettings(sanitizedInput);
    if (!validation.valid) {
      return { success: false, error: validation.errors.join(' ') };
    }

    const s = validation.normalized;
    const adminDb = getServiceSupabase();

    const { data: beforeRow } = await adminDb
      .from<RotationSettingsRow>('business_rotation_settings')
      .select('*')
      .eq('tenant_id', auth.tenantId)
      .maybeSingle();

    const payload = {
      tenant_id: auth.tenantId,
      rotation_enabled: s.rotation_enabled,
      smart_boost_enabled: s.smart_boost_enabled,
      renewal_interval_hours: s.renewal_interval_hours,
      impressions_window_days: s.impressions_window_days,
      prioritize_new_businesses: s.prioritize_new_businesses,
      new_business_priority_days: s.new_business_priority_days,
      prioritize_low_exposure: s.prioritize_low_exposure,
      consider_plan_priority: s.consider_plan_priority,
      diversify_segments: s.diversify_segments,
      avoid_consecutive_first_page: s.avoid_consecutive_first_page,
      apply_on_home: s.apply_on_home,
      apply_on_directory_without_search: s.apply_on_directory_without_search,
      apply_on_web: s.apply_on_web,
      apply_on_android: s.apply_on_android,
      apply_on_ios: s.apply_on_ios,
      weight_impressions_deficit: s.weights.impressions_deficit,
      weight_time_without_exposure: s.weights.time_without_exposure,
      weight_plan_priority: s.weights.plan_priority,
      weight_new_business: s.weights.new_business,
      weight_controlled_random: s.weights.controlled_random,
      plan_multipliers: s.plan_multipliers,
      first_page_size: s.first_page_size,
      timezone: s.timezone,
      updated_by: auth.userId,
      updated_at: new Date().toISOString(),
    };

    const { error: upsertErr } = await adminDb
      .from<RotationSettingsRow>('business_rotation_settings')
      .upsert(payload, { onConflict: 'tenant_id' });

    if (upsertErr) {
      return { success: false, error: upsertErr.message };
    }

    if (!s.rotation_enabled) {
      await adminDb
        .from<SmartRotationCycleSummary>('business_rotation_cycles')
        .update({ status: 'invalidated' })
        .eq('tenant_id', auth.tenantId)
        .in('status', ['active', 'superseded']);
    }

    const summary = `Rotatividade: ${s.rotation_enabled ? 'Ativa' : 'Inativa'} | Impulsionamento: ${s.smart_boost_enabled ? 'Ativo' : 'Inativo'} | Ciclo: ${s.renewal_interval_hours}h`;
    const { error: auditErr } = await adminDb.from('admin_audit_logs').insert({
      tenant_id: auth.tenantId,
      actor_id: auth.userId,
      action: 'ROTATION_SETTINGS_UPDATED',
      entity_type: 'business_rotation_settings',
      entity_id: auth.tenantId,
      before_value: beforeRow || null,
      after_value: { ...payload, actor_email: auth.userEmail, summary },
      reason: summary,
    });
    if (auditErr) {
      return { success: false, error: auditErr.message };
    }

    revalidatePublicDirectoryPaths();
    return { success: true, data: s };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao salvar configurações de visibilidade.',
    };
  }
}

export async function resetSmartRotationSettingsAction(): Promise<ActionResponse<SmartRotationSettings>> {
  return saveSmartRotationSettingsAction(DEFAULT_SMART_ROTATION_SETTINGS);
}

export async function previewSmartRotationDistributionAction(
  overrideSettings?: Partial<SmartRotationSettings>,
): Promise<ActionResponse<{ items: RotationScoredItem[]; totalEligible: number; mode: string }>> {
  try {
    const auth = await assertAdminContext();
    if (!auth.ok) return { success: false, error: auth.error };

    const validation = validateRotationSettings({
      ...DEFAULT_SMART_ROTATION_SETTINGS,
      ...overrideSettings,
      rotation_enabled: true,
      smart_boost_enabled: Boolean(overrideSettings?.smart_boost_enabled),
    });

    const settings = validation.normalized;
    const adminDb = getServiceSupabase();
    const windowStart = new Date(Date.now() - settings.impressions_window_days * 86_400_000).toISOString();

    const [businessesRes, historyRes, impressionRes] = await Promise.all([
      adminDb
        .from<BusinessPreviewRow>('businesses')
        .select('id, name, plan_tier, published_at, created_at, business_categories(categories(slug))')
        .eq('tenant_id', auth.tenantId)
        .eq('is_active', true)
        .eq('publication_status', 'published')
        .limit(500),
      adminDb
        .from<RotationHistoryRow>('business_rotation_history')
        .select('business_id, first_page_appearances, last_first_page_cycle_number')
        .eq('tenant_id', auth.tenantId)
        .eq('context_key', 'all'),
      adminDb
        .from<AnalyticsImpressionRow>('analytics_events')
        .select('business_id, metadata')
        .eq('tenant_id', auth.tenantId)
        .eq('event_name', 'search_impression')
        .gte('created_at', windowStart)
        .limit(5000),
    ]);

    const historyMap = new Map<string, { fp: number; lastCycle: number | null }>();
    for (const h of Array.isArray(historyRes.data) ? historyRes.data : []) {
      historyMap.set(String(h.business_id), {
        fp: Number(h.first_page_appearances || 0),
        lastCycle: h.last_first_page_cycle_number != null ? Number(h.last_first_page_cycle_number) : null,
      });
    }

    const impMap = new Map<string, number>();
    for (const ev of Array.isArray(impressionRes.data) ? impressionRes.data : []) {
      if (!ev.business_id) continue;
      const weight = ev.metadata?.origin === 'home' ? 1.5 : 1.0;
      impMap.set(String(ev.business_id), (impMap.get(String(ev.business_id)) ?? 0) + weight);
    }

    const candidates: RotationCandidateInput[] = (Array.isArray(businessesRes.data) ? businessesRes.data : []).map((b) => {
      const catSlug = b.business_categories?.[0]?.categories?.slug
        ? String(b.business_categories[0].categories.slug)
        : null;
      const hist = historyMap.get(String(b.id));
      return {
        id: String(b.id),
        name: String(b.name),
        category_slug: catSlug,
        plan_code: b.plan_tier || 'esquadro',
        published_at: b.published_at || b.created_at,
        weighted_impressions: impMap.get(String(b.id)) ?? 0,
        first_page_appearances: hist?.fp ?? 0,
        last_first_page_cycle_number: hist?.lastCycle ?? null,
      };
    });

    const scored = computeRotationDistribution({
      candidates,
      settings,
      cycleNumber: 1,
      seed: `preview:${auth.tenantId}:${new Date().toISOString().slice(0, 13)}`,
    });

    return {
      success: true,
      data: {
        items: scored.slice(0, 36),
        totalEligible: candidates.length,
        mode: settings.smart_boost_enabled ? 'smart_boost' : 'balanced',
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao gerar prévia da distribuição.',
    };
  }
}

export async function forceGenerateRotationCycleAction(): Promise<ActionResponse<{ cycleId: string }>> {
  try {
    const auth = await assertAdminContext();
    if (!auth.ok) return { success: false, error: auth.error };

    const adminDb = getServiceSupabase();

    const { data: settingsRow } = await adminDb
      .from<RotationSettingsRow>('business_rotation_settings')
      .select('rotation_enabled')
      .eq('tenant_id', auth.tenantId)
      .maybeSingle();

    if (!settingsRow?.rotation_enabled) {
      return {
        success: false,
        error: 'Ative e salve a rotatividade automática antes de gerar uma nova distribuição.',
      };
    }

    const { data: cycleId, error: rpcErr } = await adminDb.rpc<string | null>('ensure_business_rotation_cycle', {
      p_tenant_id: auth.tenantId,
      p_state: null,
      p_city: null,
      p_force: true,
      p_generated_by: 'manual',
    });

    if (rpcErr || !cycleId) {
      return { success: false, error: rpcErr?.message || 'Não foi possível gerar o ciclo de distribuição.' };
    }

    const summary = `Nova distribuição gerada manualmente (ciclo ${String(cycleId).slice(0, 8)}).`;
    const { error: auditErr } = await adminDb.from('admin_audit_logs').insert({
      tenant_id: auth.tenantId,
      actor_id: auth.userId,
      action: 'ROTATION_CYCLE_FORCED',
      entity_type: 'business_rotation_cycles',
      entity_id: String(cycleId),
      after_value: { cycle_id: String(cycleId), actor_email: auth.userEmail, summary },
      reason: summary,
    });
    if (auditErr) {
      return { success: false, error: auditErr.message };
    }

    revalidatePublicDirectoryPaths();
    return { success: true, data: { cycleId: String(cycleId) } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao gerar nova distribuição.',
    };
  }
}
