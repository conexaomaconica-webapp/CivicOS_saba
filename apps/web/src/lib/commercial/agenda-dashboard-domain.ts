import {
  computeEffectiveProtectionStatus,
  type CommercialProtectionState,
} from './protection-domain';

export type AgendaItemType =
  | 'planned_visit'
  | 'meeting'
  | 'phone_call'
  | 'whatsapp'
  | 'commercial_return';

export type AgendaItemDisplayStatus = 'planned' | 'overdue' | 'completed' | 'cancelled';

export const AGENDA_ITEM_TYPE_LABELS: Record<AgendaItemType, string> = {
  planned_visit: 'Visita planejada',
  meeting: 'Reunião',
  phone_call: 'Ligação',
  whatsapp: 'Contato WhatsApp',
  commercial_return: 'Retorno comercial',
};

export const AGENDA_STATUS_LABELS: Record<AgendaItemDisplayStatus, string> = {
  planned: 'Planejado',
  overdue: 'Atrasado',
  completed: 'Realizado',
  cancelled: 'Cancelado',
};

export function resolveAgendaDisplayStatus(
  status: 'planned' | 'completed' | 'cancelled',
  scheduledAt: string,
  now: Date = new Date()
): AgendaItemDisplayStatus {
  if (status === 'completed' || status === 'cancelled') return status;
  const scheduled = new Date(scheduledAt);
  if (!Number.isNaN(scheduled.getTime()) && scheduled.getTime() < now.getTime()) {
    return 'overdue';
  }
  return 'planned';
}

export interface DashboardLeadSnapshot {
  id: string;
  status: string;
  representative_id: string | null;
  protection_state: CommercialProtectionState;
  protection_expires_at: string | null;
  company_name?: string | null;
}

export interface DashboardActivitySnapshot {
  id: string;
  lead_id: string;
  activity_type: string;
  responsible_user_id: string | null;
  is_qualified_contact: boolean;
  source_origin: string | null;
}

export interface DashboardAgendaSnapshot {
  id: string;
  status: 'planned' | 'completed' | 'cancelled';
  scheduled_at: string;
  item_type: AgendaItemType;
}

export interface CommercialDashboardMetrics {
  totalPortfolioLeads: number;
  uniqueCompaniesCount: number;
  availableLeads: number;
  assignedLeads: number;
  activeReservations: number;
  plannedVisits: number;
  completedVisits: number;
  qualifiedContacts: number;
  proposalsPresented: number;
  negotiationsInProgress: number;
  activeProtections: number;
  expiringSoonProtections: number;
  expiredProtections: number;
  recentlyReleasedLeads: number;
  pendingReturns: number;
  overdueReturns: number;
  closedSalesWon: number;
  // Taxas com metodologia explícita
  qualifiedOverVisitsRatePct: number;
  wonOverQualifiedRatePct: number;
  productivityByResponsible: Record<string, number>;
}

export function computeCommercialDashboardMetrics(input: {
  leads: DashboardLeadSnapshot[];
  activities: DashboardActivitySnapshot[];
  agendaItems: DashboardAgendaSnapshot[];
  now?: Date;
}): CommercialDashboardMetrics {
  const now = input.now ?? new Date();
  const uniqueCompanies = new Set<string>();

  let availableLeads = 0;
  let assignedLeads = 0;
  let activeReservations = 0;
  let activeProtections = 0;
  let expiringSoonProtections = 0;
  let expiredProtections = 0;
  let recentlyReleasedLeads = 0;
  let negotiationsInProgress = 0;
  let closedSalesWon = 0;

  for (const lead of input.leads) {
    const companyKey = (lead.company_name || lead.id).trim().toLowerCase();
    uniqueCompanies.add(companyKey);

    if (lead.representative_id) assignedLeads++;
    if (lead.status === 'negotiation' || lead.status === 'proposal_sent' || lead.status === 'proposal') negotiationsInProgress++;
    if (lead.status === 'won') closedSalesWon++;

    const eff = computeEffectiveProtectionStatus({
      state: lead.protection_state || 'available',
      expiresAt: lead.protection_expires_at,
      now,
    });

    if (eff.displayState === 'available' || eff.displayState === 'released') {
      availableLeads++;
    }
    if (lead.protection_state === 'released') {
      recentlyReleasedLeads++;
    }
    if (eff.rawState === 'reserved_visit' && !eff.isExpired) {
      activeReservations++;
    }
    if (eff.rawState === 'protected_qualified' && !eff.isExpired) {
      activeProtections++;
    }
    if (eff.displayState === 'expiring_soon') {
      expiringSoonProtections++;
    }
    if (eff.displayState === 'expired') {
      expiredProtections++;
    }
  }

  let completedVisits = 0;
  let qualifiedContacts = 0;
  let proposalsPresented = 0;
  const productivityByResponsible: Record<string, number> = {};

  for (const act of input.activities) {
    // Nunca contabilizar visitas históricas não validadas
    if (act.source_origin === 'import_pending') continue;

    if (act.activity_type === 'in_person_visit') completedVisits++;
    if (act.is_qualified_contact) qualifiedContacts++;
    if (act.activity_type === 'proposal_sent') proposalsPresented++;

    // Produtividade atribuída ao responsável pela atividade (D05), não ao autor
    if (act.responsible_user_id) {
      productivityByResponsible[act.responsible_user_id] =
        (productivityByResponsible[act.responsible_user_id] || 0) + 1;
    }
  }

  let plannedVisits = 0;
  let pendingReturns = 0;
  let overdueReturns = 0;

  for (const item of input.agendaItems) {
    const st = resolveAgendaDisplayStatus(item.status, item.scheduled_at, now);
    if (item.item_type === 'planned_visit' && (st === 'planned' || st === 'overdue')) {
      plannedVisits++;
    }
    if (st === 'planned') pendingReturns++;
    if (st === 'overdue') overdueReturns++;
  }

  const qualifiedOverVisitsRatePct =
    completedVisits > 0 ? Math.round((qualifiedContacts / completedVisits) * 1000) / 10 : 0;
  const wonOverQualifiedRatePct =
    qualifiedContacts > 0 ? Math.round((closedSalesWon / qualifiedContacts) * 1000) / 10 : 0;

  return {
    totalPortfolioLeads: input.leads.length,
    uniqueCompaniesCount: uniqueCompanies.size,
    availableLeads,
    assignedLeads,
    activeReservations,
    plannedVisits,
    completedVisits,
    qualifiedContacts,
    proposalsPresented,
    negotiationsInProgress,
    activeProtections,
    expiringSoonProtections,
    expiredProtections,
    recentlyReleasedLeads,
    pendingReturns,
    overdueReturns,
    closedSalesWon,
    qualifiedOverVisitsRatePct,
    wonOverQualifiedRatePct,
    productivityByResponsible,
  };
}

export function buildAlertIdempotencyKey(parts: {
  alertType: string;
  entityId: string;
  bucketDateIso: string;
}): string {
  return `${parts.alertType}:${parts.entityId}:${parts.bucketDateIso.slice(0, 10)}`;
}

