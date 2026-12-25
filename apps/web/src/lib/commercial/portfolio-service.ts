'use server';

import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { createServerSideClient } from '@/lib/supabase/server';
import { getRequestHost, resolveStrictDomainTenantId } from '@/lib/tenant/tenant-policy';
import { getProfileAuthorization } from '@/lib/member/profile-access-service';
import { isComCrmPortfolioEnvEnabled } from './feature-flag';
import {
  buildPortfolioExportCsv,
  clampPagination,
  deriveAvailabilityState,
  type CommercialFunnelStage,
  type PortfolioLeadItem,
  type PortfolioQueryFilters,
} from './portfolio-domain';

export interface PortfolioDashboardKPIs {
  totalInScope: number;
  unassignedCount: number;
  pendingHistoricalVisitsCount: number;
  existingAdvertisersCount: number;
  pendingDedupReviewCount: number;
}

export interface PortfolioQueryResponse {
  items: PortfolioLeadItem[];
  total: number;
  page: number;
  pageSize: number;
  kpis: PortfolioDashboardKPIs;
}

async function resolvePortfolioScope() {
  if (!isComCrmPortfolioEnvEnabled()) {
    throw new Error('FEATURE_DISABLED: Central de Prospecção Comercial (COM-2B) desativada por feature flag.');
  }

  const supabase = await createServerSideClient();
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authData?.user) {
    throw new Error('UNAUTHORIZED: Sessão expirada ou usuário não autenticado.');
  }

  const host = await getRequestHost();
  const tenantId = await resolveStrictDomainTenantId(supabase, host);
  const profile = await getProfileAuthorization(supabase, authData.user.id);
  const isMaster = String(profile?.role || '').trim().toLowerCase() === 'master';

  const adminDb = createServiceRoleClient();
  if (!adminDb) throw new Error('SERVICE_UNAVAILABLE: Cliente administrativo indisponível.');

  let hasFullTenantCommercialAccess = isMaster;
  if (!hasFullTenantCommercialAccess) {
    const { data: grant } = await adminDb
      .from('commercial_access_grants')
      .select('permission')
      .eq('tenant_id', tenantId)
      .eq('user_id', authData.user.id)
      .is('revoked_at', null)
      .in('permission', ['commercial_admin', 'commercial_manage', 'commercial_viewer'])
      .maybeSingle();
    hasFullTenantCommercialAccess = Boolean(grant);
  }

  let authorizedTerritoryIds: string[] = [];
  if (!hasFullTenantCommercialAccess) {
    const nowIso = new Date().toISOString();
    const { data: memberships } = await adminDb
      .from('commercial_territory_memberships')
      .select('territory_id, ends_at')
      .eq('tenant_id', tenantId)
      .eq('user_id', authData.user.id)
      .eq('status', 'active')
      .lte('starts_at', nowIso);

    authorizedTerritoryIds = (memberships || [])
      .filter((m) => !m.ends_at || String(m.ends_at) > nowIso)
      .map((m) => String(m.territory_id));

    if (authorizedTerritoryIds.length === 0) {
      throw new Error('FORBIDDEN: Usuário sem vínculo comercial ou territorial vigente.');
    }
  }

  return {
    userId: authData.user.id,
    tenantId,
    hasFullTenantCommercialAccess,
    authorizedTerritoryIds,
    adminDb,
  };
}

export async function queryCommercialPortfolioAction(
  filters: PortfolioQueryFilters = {},
): Promise<{ success: boolean; data?: PortfolioQueryResponse; error?: string }> {
  try {
    const scope = await resolvePortfolioScope();
    const { page, pageSize, from, to } = clampPagination(filters.page, filters.pageSize);

    // Se filtrar por lote de importação, restringir aos leads criados/associados por aquele lote
    let batchLeadIds: string[] | null = null;
    if (filters.batchId) {
      const { data: batchRows } = await scope.adminDb
        .from('commercial_import_rows')
        .select('created_lead_id, matched_lead_id')
        .eq('tenant_id', scope.tenantId)
        .eq('batch_id', filters.batchId);
      batchLeadIds = Array.from(
        new Set(
          (batchRows || [])
            .flatMap((r) => [r.created_lead_id, r.matched_lead_id])
            .filter(Boolean)
            .map(String),
        ),
      );
      if (batchLeadIds.length === 0) {
        return {
          success: true,
          data: {
            items: [],
            total: 0,
            page,
            pageSize,
            kpis: {
              totalInScope: 0,
              unassignedCount: 0,
              pendingHistoricalVisitsCount: 0,
              existingAdvertisersCount: 0,
              pendingDedupReviewCount: 0,
            },
          },
        };
      }
    }

    let query = scope.adminDb
      .from('commercial_leads')
      .select(
        'id, tenant_id, territory_id, company_name, contact_name, contact_email, contact_phone, country_code, state, city, tax_id_type, tax_id_normalized, status, representative_id, notes, created_at',
        { count: 'exact' },
      )
      .eq('tenant_id', scope.tenantId);

    if (!scope.hasFullTenantCommercialAccess) {
      query = query.in('territory_id', scope.authorizedTerritoryIds);
    }
    if (filters.territoryId) {
      if (!scope.hasFullTenantCommercialAccess && !scope.authorizedTerritoryIds.includes(filters.territoryId)) {
        return { success: false, error: 'FORBIDDEN: Território fora do escopo autorizado.' };
      }
      query = query.eq('territory_id', filters.territoryId);
    }
    if (filters.countryCode) query = query.eq('country_code', filters.countryCode.toUpperCase());
    if (filters.state) query = query.ilike('state', filters.state.trim());
    if (filters.city) query = query.ilike('city', `%${filters.city.trim()}%`);
    if (filters.funnelStage && filters.funnelStage !== 'all') query = query.eq('status', filters.funnelStage);
    if (filters.assignedFilter === 'unassigned') query = query.is('representative_id', null);
    if (filters.assignedFilter === 'assigned') query = query.not('representative_id', 'is', null);
    if (batchLeadIds) query = query.in('id', batchLeadIds);

    const search = (filters.search || '').trim();
    if (search) {
      const safe = search.replace(/[%_,]/g, '');
      query = query.or(
        `company_name.ilike.%${safe}%,contact_name.ilike.%${safe}%,tax_id_normalized.ilike.%${safe}%,contact_phone.ilike.%${safe}%`,
      );
    }

    const sortCol = filters.sortBy === 'company_name' || filters.sortBy === 'city' ? filters.sortBy : 'created_at';
    const ascending = filters.sortDir === 'asc';
    query = query.order(sortCol, { ascending }).range(from, to);

    const { data: rows, count, error } = await query;
    if (error) return { success: false, error: error.message };

    const leadRows = (rows || []) as Array<Record<string, unknown>>;
    const leadIds = leadRows.map((r) => String(r.id));
    const taxIds = leadRows.map((r) => (r.tax_id_normalized ? String(r.tax_id_normalized) : null)).filter(Boolean) as string[];

    const [importRowsRes, existingBizRes] = await Promise.all([
      leadIds.length > 0
        ? scope.adminDb
            .from('commercial_import_rows')
            .select('created_lead_id, matched_lead_id, decision, historical_visit_status')
            .eq('tenant_id', scope.tenantId)
            .in('created_lead_id', leadIds)
        : Promise.resolve({ data: [] }),
      taxIds.length > 0
        ? scope.adminDb
            .from('businesses')
            .select('id, cnpj')
            .eq('tenant_id', scope.tenantId)
            .eq('is_active', true)
        : Promise.resolve({ data: [] }),
    ]);

    const pendingVisitSet = new Set<string>();
    const pendingDedupSet = new Set<string>();
    for (const ir of (importRowsRes.data || []) as Array<Record<string, unknown>>) {
      const lid = String(ir.created_lead_id || ir.matched_lead_id || '');
      if (!lid) continue;
      if (ir.historical_visit_status === 'pending_validation') pendingVisitSet.add(lid);
      if (ir.decision === 'pending_review') pendingDedupSet.add(lid);
    }

    const activeBizTaxSet = new Set(
      ((existingBizRes.data || []) as Array<Record<string, unknown>>)
        .map((b) => String(b.cnpj || '').replace(/\D/g, ''))
        .filter(Boolean),
    );

    const items: PortfolioLeadItem[] = leadRows.map((r) => {
      const id = String(r.id);
      const taxNorm = r.tax_id_normalized ? String(r.tax_id_normalized) : null;
      const isExistingAdvertiser = Boolean(taxNorm && activeBizTaxSet.has(taxNorm));
      const repId = r.representative_id ? String(r.representative_id) : null;

      return {
        id,
        tenant_id: String(r.tenant_id),
        territory_id: r.territory_id ? String(r.territory_id) : null,
        company_name: String(r.company_name || ''),
        contact_name: r.contact_name ? String(r.contact_name) : null,
        contact_email: r.contact_email ? String(r.contact_email) : null,
        contact_phone: r.contact_phone ? String(r.contact_phone) : null,
        country_code: String(r.country_code || 'BR'),
        state: r.state ? String(r.state) : null,
        city: r.city ? String(r.city) : null,
        tax_id_type: r.tax_id_type ? String(r.tax_id_type) : null,
        tax_id_normalized: taxNorm,
        funnel_stage: (r.status as CommercialFunnelStage) || 'new',
        availability_state: deriveAvailabilityState({
          isExistingAdvertiser,
          assignedRepresentativeId: repId,
        }),
        assigned_representative_id: repId,
        assigned_label: repId ? `Vinculado (${repId.slice(0, 8)})` : 'Não atribuída',
        has_pending_historical_visit: pendingVisitSet.has(id),
        is_existing_advertiser: isExistingAdvertiser,
        has_pending_dedup_review: pendingDedupSet.has(id),
        notes: r.notes ? String(r.notes) : null,
        created_at: String(r.created_at),
      };
    });

    const filteredByAvailability =
      filters.availability && filters.availability !== 'all'
        ? items.filter((i) => i.availability_state === filters.availability)
        : items;

    const kpis: PortfolioDashboardKPIs = {
      totalInScope: Number(count ?? filteredByAvailability.length),
      unassignedCount: filteredByAvailability.filter((i) => !i.assigned_representative_id).length,
      pendingHistoricalVisitsCount: filteredByAvailability.filter((i) => i.has_pending_historical_visit).length,
      existingAdvertisersCount: filteredByAvailability.filter((i) => i.is_existing_advertiser).length,
      pendingDedupReviewCount: filteredByAvailability.filter((i) => i.has_pending_dedup_review).length,
    };

    return {
      success: true,
      data: {
        items: filteredByAvailability,
        total: Number(count ?? filteredByAvailability.length),
        page,
        pageSize,
        kpis,
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao consultar carteira comercial.' };
  }
}

export async function getCommercialLeadDetailAction(leadId: string): Promise<{
  success: boolean;
  data?: {
    lead: Record<string, unknown>;
    activities: Array<Record<string, unknown>>;
    importHistory: Array<Record<string, unknown>>;
  };
  error?: string;
}> {
  try {
    const scope = await resolvePortfolioScope();
    const { data: lead, error } = await scope.adminDb
      .from('commercial_leads')
      .select('*')
      .eq('id', leadId)
      .eq('tenant_id', scope.tenantId)
      .maybeSingle();

    if (error || !lead) {
      return { success: false, error: 'Oportunidade não encontrada no escopo autorizado.' };
    }

    if (
      !scope.hasFullTenantCommercialAccess &&
      (!lead.territory_id || !scope.authorizedTerritoryIds.includes(String(lead.territory_id)))
    ) {
      return { success: false, error: 'Oportunidade não encontrada no escopo autorizado.' };
    }

    const [actRes, impRes] = await Promise.all([
      scope.adminDb
        .from('commercial_lead_activities')
        .select('*')
        .eq('lead_id', lead.id)
        .order('created_at', { ascending: false })
        .limit(30),
      scope.adminDb
        .from('commercial_import_rows')
        .select('id, batch_id, row_number, decision, historical_visit_payload, historical_visit_status, processed_at')
        .eq('tenant_id', scope.tenantId)
        .eq('created_lead_id', lead.id)
        .order('processed_at', { ascending: false })
        .limit(10),
    ]);

    return {
      success: true,
      data: {
        lead: lead as Record<string, unknown>,
        activities: (actRes.data || []) as Array<Record<string, unknown>>,
        importHistory: (impRes.data || []) as Array<Record<string, unknown>>,
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao carregar ficha da oportunidade.' };
  }
}

export async function exportCommercialPortfolioCsvAction(
  filters: PortfolioQueryFilters = {},
): Promise<{ success: boolean; csv?: string; error?: string }> {
  const res = await queryCommercialPortfolioAction({ ...filters, page: 1, pageSize: 100 });
  if (!res.success || !res.data) {
    return { success: false, error: res.error || 'Erro ao exportar carteira.' };
  }
  return { success: true, csv: buildPortfolioExportCsv(res.data.items) };
}

