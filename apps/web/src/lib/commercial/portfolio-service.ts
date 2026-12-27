'use server';

import { crmRows, crmRecord, crmText, crmNullableText, crmRequiredText, crmProtectionState } from './crm-read-values';
import { requireCrmPilotActor } from './crm-pilot-access';

import {
  buildPortfolioExportCsv,
  clampPagination,
  deriveAvailabilityState,
  mapLegacyLeadStage,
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
  return { ...(await requireCrmPilotActor()), hasFullTenantCommercialAccess: true };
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
      const { data: batchRows, error: batchError } = await scope.adminDb
        .from('commercial_import_rows')
        .select('created_lead_id, matched_lead_id')
        .eq('tenant_id', scope.tenantId)
        .eq('batch_id', filters.batchId);
      if (batchError) throw new Error(batchError.message);
      batchLeadIds = Array.from(
        new Set(
          crmRows(batchRows)
            .flatMap((r) => [crmNullableText(r.created_lead_id), crmNullableText(r.matched_lead_id)])
            .filter((id): id is string => id !== null),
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
        'id, tenant_id, territory_id, company_name, segment, contact_name, contact_email, contact_phone, country_code, state, city, tax_id_type, tax_id_normalized, status, representative_id, protection_state, protection_expires_at, notes, created_at',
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
    if (filters.funnelStage && filters.funnelStage !== 'all') {
      const legacyStageMap: Record<string, string[]> = { new: ['new'], identified: ['new'], first_contact: ['contacted', 'qualified'], proposal_sent: ['proposal'], won: ['won'], lost: ['lost'], suspended: ['expired'] };
      query = query.in('status', legacyStageMap[filters.funnelStage] || ['__no_stage__']);
    }
    if (filters.assignedFilter === 'unassigned') query = query.is('representative_id', null);
    if (filters.assignedFilter === 'assigned') query = query.not('representative_id', 'is', null);
    if (batchLeadIds) query = query.in('id', batchLeadIds);

    const search = (filters.search || '').trim();
    if (search) {
      const safe = search.replace(/[%_,]/g, '');
      query = query.or(
        `company_name.ilike.%${safe}%,segment.ilike.%${safe}%,contact_name.ilike.%${safe}%,tax_id_normalized.ilike.%${safe}%,contact_phone.ilike.%${safe}%`,
      );
    }

    const sortCol = filters.sortBy === 'company_name' || filters.sortBy === 'city' ? filters.sortBy : 'created_at';
    const ascending = filters.sortDir === 'asc';
    query = query.order(sortCol, { ascending }).range(from, to);

    const { data: rows, count, error } = await query;
    if (error) return { success: false, error: error.message };

    const leadRows = crmRows(rows);
    const leadIds = leadRows.map((r) => crmRequiredText(r.id, 'lead_id'));
    const taxIds = leadRows.map((r) => crmNullableText(r.tax_id_normalized)).filter((id): id is string => id !== null);

    const [importRowsRes, existingBizRes] = await Promise.all([
      leadIds.length > 0
        ? scope.adminDb
            .from('commercial_import_rows')
            .select('created_lead_id, matched_lead_id, decision, historical_visit_status')
            .eq('tenant_id', scope.tenantId)
            .or(`created_lead_id.in.(${leadIds.join(',')}),matched_lead_id.in.(${leadIds.join(',')})`)
        : Promise.resolve({ data: [] }),
      taxIds.length > 0
        ? scope.adminDb
            .from('businesses')
            .select('id, cnpj, cnpj_cpf')
            .eq('tenant_id', scope.tenantId)
            .eq('is_active', true)
        : Promise.resolve({ data: [] }),
    ]);

    if ('error' in importRowsRes && importRowsRes.error) throw new Error(importRowsRes.error.message);
    if ('error' in existingBizRes && existingBizRes.error) throw new Error(existingBizRes.error.message);
    const pendingVisitSet = new Set<string>();
    const pendingDedupSet = new Set<string>();
    for (const ir of crmRows(importRowsRes.data)) {
      const lid = crmNullableText(ir.created_lead_id) || crmNullableText(ir.matched_lead_id);
      if (!lid) continue;
      if (ir.historical_visit_status === 'pending_validation') pendingVisitSet.add(lid);
      if (ir.decision === 'pending_review') pendingDedupSet.add(lid);
    }

    const activeBizTaxSet = new Set(
      crmRows(existingBizRes.data)
        .map((b) => (crmText(b.cnpj_cpf) || crmText(b.cnpj)).replace(/\D/g, ''))
        .filter(Boolean),
    );

    const items: PortfolioLeadItem[] = leadRows.map((r) => {
      const id = crmRequiredText(r.id, 'lead_id');
      const taxNorm = crmNullableText(r.tax_id_normalized);
      const isExistingAdvertiser = Boolean(taxNorm && activeBizTaxSet.has(taxNorm));
      const repId = crmNullableText(r.representative_id);

      return {
        id,
        tenant_id: crmRequiredText(r.tenant_id, 'tenant_id'),
        territory_id: crmNullableText(r.territory_id),
        company_name: crmText(r.company_name),
        segment: crmNullableText(r.segment),
        contact_name: crmNullableText(r.contact_name),
        contact_email: crmNullableText(r.contact_email),
        contact_phone: crmNullableText(r.contact_phone),
        country_code: crmText(r.country_code, 'BR'),
        state: crmNullableText(r.state),
        city: crmNullableText(r.city),
        tax_id_type: crmNullableText(r.tax_id_type),
        tax_id_normalized: taxNorm,
        funnel_stage: mapLegacyLeadStage(r.status),
        availability_state: deriveAvailabilityState({
          isExistingAdvertiser,
          assignedRepresentativeId: repId,
          protectionState: crmProtectionState(r.protection_state),
          protectionExpiresAt: crmNullableText(r.protection_expires_at),
        }),
        assigned_representative_id: repId,
        assigned_label: repId ? `Vinculado (${repId.slice(0, 8)})` : 'Não atribuída',
        has_pending_historical_visit: pendingVisitSet.has(id),
        is_existing_advertiser: isExistingAdvertiser,
        has_pending_dedup_review: pendingDedupSet.has(id),
        notes: crmNullableText(r.notes),
        created_at: crmRequiredText(r.created_at, 'created_at'),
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
    const { data: leadRaw, error }: { data: unknown; error: { message: string } | null } = await scope.adminDb
      .from('commercial_leads')
      .select('*')
      .eq('id', leadId)
      .eq('tenant_id', scope.tenantId)
      .maybeSingle();

    if (error || !leadRaw) {
      return { success: false, error: 'Oportunidade não encontrada no escopo autorizado.' };
    }

    const lead = crmRecord(leadRaw);
    const detailLeadId = crmRequiredText(lead.id, 'lead_id');
    if (
      !scope.hasFullTenantCommercialAccess &&
      (!lead.territory_id || !scope.authorizedTerritoryIds.includes(crmRequiredText(lead.territory_id, 'territory_id')))
    ) {
      return { success: false, error: 'Oportunidade não encontrada no escopo autorizado.' };
    }

    const [actRes, impRes] = await Promise.all([
      scope.adminDb
        .from('commercial_lead_activities')
        .select('*')
        .eq('lead_id', detailLeadId)
        .eq('tenant_id', scope.tenantId)
        .order('created_at', { ascending: false })
        .limit(30),
      scope.adminDb
        .from('commercial_import_rows')
        .select('id, batch_id, row_number, decision, historical_visit_payload, historical_visit_status, processed_at')
        .eq('tenant_id', scope.tenantId)
        .or(`created_lead_id.eq.${detailLeadId},matched_lead_id.eq.${detailLeadId}`)
        .order('processed_at', { ascending: false })
        .limit(10),
    ]);

    if (actRes.error) throw new Error(actRes.error.message);
    if (impRes.error) throw new Error(impRes.error.message);
    return {
      success: true,
      data: {
        lead,
        activities: crmRows(actRes.data),
        importHistory: crmRows(impRes.data),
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

