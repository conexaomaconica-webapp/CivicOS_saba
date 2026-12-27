// ============================================================================
// COM-2B — Domínio da Carteira Compartilhada e Central de Prospecção
// ============================================================================

import { sanitizeCsvCell } from './commercial-import-domain';
import { computeEffectiveProtectionStatus, type CommercialProtectionState } from './protection-domain';

export type CommercialFunnelStage =
  | 'new'
  | 'identified'
  | 'first_contact'
  | 'presentation'
  | 'proposal_sent'
  | 'negotiating'
  | 'contract_sent'
  | 'awaiting_payment'
  | 'won'
  | 'lost'
  | 'suspended'
  | 'no_interest'
  | 'reopened';

export type CommercialAvailabilityState =
  | 'free'
  | 'assigned'
  | 'reserved_7d'
  | 'protected_30d'
  | 'contract_locked'
  | 'active_advertiser';

export const FUNNEL_STAGE_LABELS: Record<CommercialFunnelStage, string> = {
  new: 'Empresa identificada',
  identified: 'Empresa identificada',
  first_contact: 'Primeiro contato',
  presentation: 'Apresentação realizada',
  proposal_sent: 'Proposta enviada',
  negotiating: 'Em negociação',
  contract_sent: 'Contrato enviado',
  awaiting_payment: 'Aguardando pagamento',
  won: 'Venda concluída',
  lost: 'Perdida',
  suspended: 'Suspensa',
  no_interest: 'Sem interesse',
  reopened: 'Reaberta',
};

export const AVAILABILITY_LABELS: Record<CommercialAvailabilityState, string> = {
  free: 'Livre',
  assigned: 'Atribuída (sem proteção)',
  reserved_7d: 'Reservada (7d)',
  protected_30d: 'Protegida (30d)',
  contract_locked: 'Bloqueada por contratação',
  active_advertiser: 'Anunciante ativo',
};

export const KANBAN_STAGES: CommercialFunnelStage[] = [
  'new',
  'first_contact',
  'presentation',
  'proposal_sent',
  'negotiating',
  'contract_sent',
  'awaiting_payment',
  'won',
];

export interface PortfolioLeadItem {
  id: string;
  tenant_id: string;
  territory_id: string | null;
  company_name: string;
  segment?: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  country_code: string;
  state: string | null;
  city: string | null;
  tax_id_type: string | null;
  tax_id_normalized: string | null;
  funnel_stage: CommercialFunnelStage;
  availability_state: CommercialAvailabilityState;
  assigned_representative_id: string | null;
  assigned_label: string;
  has_pending_historical_visit: boolean;
  is_existing_advertiser: boolean;
  has_pending_dedup_review: boolean;
  notes: string | null;
  created_at: string;
}

export interface PortfolioQueryFilters {
  search?: string;
  territoryId?: string;
  countryCode?: string;
  state?: string;
  city?: string;
  funnelStage?: string;
  availability?: string;
  assignedFilter?: 'all' | 'unassigned' | 'assigned';
  batchId?: string;
  sortBy?: 'created_at' | 'company_name' | 'city';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

/** Legacy 229 statuses are preserved; never write invented CRM stages to status. */
export function mapLegacyLeadStage(status: unknown): CommercialFunnelStage {
  switch (status) {
    case 'contacted': return 'first_contact';
    case 'qualified': return 'first_contact';
    case 'proposal': return 'proposal_sent';
    case 'won': return 'won';
    case 'lost': return 'lost';
    case 'expired': return 'suspended';
    default: return 'new';
  }
}

export function clampPagination(page?: number, pageSize?: number): { page: number; pageSize: number; from: number; to: number } {
  const safePage = Number.isInteger(page) && (page as number) >= 1 ? (page as number) : 1;
  const safeSize = Number.isInteger(pageSize) && (pageSize as number) >= 1 ? Math.min(100, pageSize as number) : 25;
  const from = (safePage - 1) * safeSize;
  const to = from + safeSize - 1;
  return { page: safePage, pageSize: safeSize, from, to };
}

/**
 * Deriva o estado de disponibilidade comercial de forma conservadora:
 * - Empresa já cadastrada e ativa -> 'active_advertiser'
 * - Lead apenas importado ou atribuído sem proteção ativa -> 'assigned' ou 'free' (NUNCA protegido automaticamente!)
 */
export function deriveAvailabilityState(params: {
  isExistingAdvertiser: boolean;
  assignedRepresentativeId: string | null;
  protectionState?: CommercialProtectionState;
  protectionExpiresAt?: string | null;
}): CommercialAvailabilityState {
  if (params.isExistingAdvertiser) return 'active_advertiser';
  if (params.protectionState) {
    const effective = computeEffectiveProtectionStatus({ state: params.protectionState, expiresAt: params.protectionExpiresAt || null });
    if (['blocked_contract_in_progress', 'unavailable_active_contract', 'blocked_under_review'].includes(params.protectionState)) return 'contract_locked';
    if (!effective.isExpired && params.protectionState === 'reserved_visit') return 'reserved_7d';
    if (!effective.isExpired && ['protected_qualified', 'extension_pending'].includes(params.protectionState)) return 'protected_30d';
    if (effective.isExpired || ['expired', 'released'].includes(params.protectionState)) return 'free';
  }
  if (params.assignedRepresentativeId) return 'assigned';
  return 'free';
}

export function groupPortfolioByKanban(items: PortfolioLeadItem[]): Record<CommercialFunnelStage, PortfolioLeadItem[]> {
  const grouped = Object.fromEntries(KANBAN_STAGES.map((s) => [s, [] as PortfolioLeadItem[]])) as Record<
    CommercialFunnelStage,
    PortfolioLeadItem[]
  >;
  for (const item of items) {
    const bucket: CommercialFunnelStage =
      item.funnel_stage === 'identified'
        ? 'new'
        : KANBAN_STAGES.includes(item.funnel_stage)
          ? item.funnel_stage
          : 'new';
    grouped[bucket].push(item);
  }
  return grouped;
}

export function buildPortfolioExportCsv(items: PortfolioLeadItem[]): string {
  const headers = [
    'ID',
    'Empresa',
    'Segmento',
    'Contato',
    'Documento Fiscal',
    'Telefone',
    'Pais',
    'Estado',
    'Cidade',
    'Etapa Funil',
    'Disponibilidade',
    'Responsavel',
    'Visita Historica Pendente',
    'Anunciante Existente',
    'Revisao Duplicidade',
    'Criado Em',
  ]
    .map(sanitizeCsvCell)
    .join(';');

  const lines = items.map((i) =>
    [
      i.id,
      i.company_name,
      i.segment || '',
      i.contact_name || '',
      i.tax_id_normalized || '',
      i.contact_phone || '',
      i.country_code,
      i.state || '',
      i.city || '',
      FUNNEL_STAGE_LABELS[i.funnel_stage] || i.funnel_stage,
      AVAILABILITY_LABELS[i.availability_state] || i.availability_state,
      i.assigned_label,
      i.has_pending_historical_visit ? 'Sim' : 'Nao',
      i.is_existing_advertiser ? 'Sim' : 'Nao',
      i.has_pending_dedup_review ? 'Sim' : 'Nao',
      i.created_at,
    ]
      .map(sanitizeCsvCell)
      .join(';'),
  );

  return `${headers}\n${lines.join('\n')}\n`;
}

