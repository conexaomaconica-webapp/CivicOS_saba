import { resolveCanonicalAdminTenant } from '@/lib/admin/admin-tenant-context';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import type {
  ExpansionInterestType,
  ExpansionPipelineStage,
} from './expansion-leads-service';

export interface ExpansionLeadRecord {
  id: string;
  tenant_id: string;
  region_slug: string;
  interest_type: ExpansionInterestType;
  full_name: string;
  whatsapp: string;
  email: string;
  state: string;
  city: string;
  lodge_name: string | null;
  potency: string | null;
  target_region: string | null;
  company_name: string | null;
  segment: string | null;
  pipeline_stage: ExpansionPipelineStage;
  source_lodge_code: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  created_at: string;
}

export interface ExpansionLodgeRecord {
  id: string;
  tenant_id: string;
  lodge_name: string;
  potency: string | null;
  city: string;
  state: string;
  tracking_code: string;
  contact_status:
    | 'identified'
    | 'contacted'
    | 'presentation_scheduled'
    | 'presented'
    | 'partner'
    | 'declined';
  notes: string | null;
  created_at: string;
}

export interface ExpansionRegionRecord {
  id: string;
  tenant_id: string;
  slug: string;
  state_code: string;
  state_name: string;
  initiative_name: string;
  status: 'draft' | 'active' | 'paused' | 'archived';
  target_cities: string[];
  editorial_config: Record<string, unknown>;
}

export interface ExpansionLeadEventRecord {
  id: string;
  lead_id: string;
  actor_user_id: string | null;
  event_type: string;
  previous_stage: string | null;
  new_stage: string | null;
  note: string | null;
  created_at: string;
}

export interface ExpansionAdminFilters {
  stage?: string;
  interestType?: string;
  city?: string;
  search?: string;
}

export interface ExpansionAdminOverview {
  tenantId: string;
  leads: ExpansionLeadRecord[];
  lodges: ExpansionLodgeRecord[];
  regions: ExpansionRegionRecord[];
  events: ExpansionLeadEventRecord[];
  kpis: {
    totalLeads: number;
    managers: number;
    presentations: number;
    advertisers: number;
    lodgesCount: number;
    byStage: Record<ExpansionPipelineStage, number>;
  };
}

const VALID_STAGES: ExpansionPipelineStage[] = [
  'new',
  'screening',
  'qualified',
  'contacted',
  'approved',
  'archived',
];

export function normalizeTrackingCode(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function buildLodgeTrackingUrl(baseUrl: string, trackingCode: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const code = normalizeTrackingCode(trackingCode);
  return `${cleanBase}/expansao?loja=${encodeURIComponent(code)}&utm_source=loja&utm_medium=qrcode&utm_campaign=expansao_bahia`;
}

export async function getExpansionAdminOverview(
  filters: ExpansionAdminFilters = {},
): Promise<ExpansionAdminOverview> {
  const { supabase, tenantId } = await resolveCanonicalAdminTenant();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (createServiceRoleClient() ?? supabase) as any;

  let leadsQuery = db
    .from('expansion_leads')
    .select(
      'id, tenant_id, region_slug, interest_type, full_name, whatsapp, email, state, city, lodge_name, potency, target_region, company_name, segment, pipeline_stage, source_lodge_code, utm_source, utm_medium, utm_campaign, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(200);

  if (filters.stage && filters.stage !== 'all') {
    leadsQuery = leadsQuery.eq('pipeline_stage', filters.stage);
  }
  if (filters.interestType && filters.interestType !== 'all') {
    leadsQuery = leadsQuery.eq('interest_type', filters.interestType);
  }
  if (filters.city && filters.city.trim()) {
    leadsQuery = leadsQuery.ilike('city', `%${filters.city.trim()}%`);
  }

  const [leadsRes, lodgesRes, regionsRes, eventsRes] = await Promise.all([
    leadsQuery,
    db
      .from('expansion_lodges')
      .select('id, tenant_id, lodge_name, potency, city, state, tracking_code, contact_status, notes, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(100),
    db
      .from('expansion_regions')
      .select('id, tenant_id, slug, state_code, state_name, initiative_name, status, target_cities, editorial_config')
      .eq('tenant_id', tenantId)
      .order('state_name', { ascending: true }),
    db
      .from('expansion_lead_events')
      .select('id, lead_id, actor_user_id, event_type, previous_stage, new_stage, note, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  let leads = (Array.isArray(leadsRes?.data) ? leadsRes.data : []) as ExpansionLeadRecord[];
  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    leads = leads.filter(
      (l) =>
        l.full_name.toLowerCase().includes(q) ||
        l.city.toLowerCase().includes(q) ||
        (l.lodge_name || '').toLowerCase().includes(q) ||
        (l.company_name || '').toLowerCase().includes(q),
    );
  }

  const lodges = (Array.isArray(lodgesRes?.data) ? lodgesRes.data : []) as ExpansionLodgeRecord[];
  const regions = (Array.isArray(regionsRes?.data) ? regionsRes.data : []) as ExpansionRegionRecord[];
  const events = (Array.isArray(eventsRes?.data) ? eventsRes.data : []) as ExpansionLeadEventRecord[];

  const byStage: Record<ExpansionPipelineStage, number> = {
    new: 0,
    screening: 0,
    qualified: 0,
    contacted: 0,
    approved: 0,
    archived: 0,
  };
  for (const l of leads) {
    if (l.pipeline_stage in byStage) {
      byStage[l.pipeline_stage] += 1;
    }
  }

  return {
    tenantId,
    leads,
    lodges,
    regions,
    events,
    kpis: {
      totalLeads: leads.length,
      managers: leads.filter((l) => l.interest_type === 'manager').length,
      presentations: leads.filter((l) => l.interest_type === 'presentation').length,
      advertisers: leads.filter((l) => l.interest_type === 'advertiser').length,
      lodgesCount: lodges.length,
      byStage,
    },
  };
}

export async function updateExpansionLeadStage(
  leadId: string,
  nextStage: ExpansionPipelineStage,
  note?: string,
) {
  if (!VALID_STAGES.includes(nextStage)) {
    throw new Error('INVALID_STAGE: Estágio de pipeline inválido.');
  }

  const { supabase, user, tenantId } = await resolveCanonicalAdminTenant();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (createServiceRoleClient() ?? supabase) as any;

  const { data: current } = await db
    .from('expansion_leads')
    .select('id, pipeline_stage')
    .eq('id', leadId)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (!current) {
    throw new Error('NOT_FOUND: Registro de interesse não encontrado neste tenant.');
  }

  const { error: updateErr } = await db
    .from('expansion_leads')
    .update({ pipeline_stage: nextStage, updated_at: new Date().toISOString() })
    .eq('id', leadId)
    .eq('tenant_id', tenantId);

  if (updateErr) {
    throw new Error(`UPDATE_FAILED: ${updateErr.message}`);
  }

  await db.from('expansion_lead_events').insert({
    tenant_id: tenantId,
    lead_id: leadId,
    actor_user_id: user.id,
    event_type: 'stage_changed',
    previous_stage: current.pipeline_stage,
    new_stage: nextStage,
    note: note?.trim() || null,
  });

  return { ok: true, leadId, previousStage: current.pipeline_stage, nextStage };
}

export async function upsertExpansionLodge(input: {
  lodgeName: string;
  potency?: string;
  city: string;
  state?: string;
  contactStatus: ExpansionLodgeRecord['contact_status'];
  notes?: string;
}) {
  const { supabase, tenantId } = await resolveCanonicalAdminTenant();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (createServiceRoleClient() ?? supabase) as any;

  const lodgeName = input.lodgeName.trim();
  const city = input.city.trim();
  if (!lodgeName || !city) {
    throw new Error('INVALID_INPUT: Nome da Loja e cidade são obrigatórios.');
  }

  const trackingCode = normalizeTrackingCode(`${lodgeName}-${city}`);
  const { data, error } = await db
    .from('expansion_lodges')
    .upsert(
      {
        tenant_id: tenantId,
        lodge_name: lodgeName,
        potency: input.potency?.trim() || null,
        city,
        state: (input.state || 'BA').trim().toUpperCase().slice(0, 2),
        tracking_code: trackingCode,
        contact_status: input.contactStatus,
        notes: input.notes?.trim() || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id,tracking_code' },
    )
    .select('*')
    .single();

  if (error) {
    throw new Error(`UPSERT_LODGE_FAILED: ${error.message}`);
  }

  return data as ExpansionLodgeRecord;
}

