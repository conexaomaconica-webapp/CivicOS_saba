'use server';

import { crmRecord, crmRequiredText, crmInteger } from './crm-read-values';
import { requireCrmPilotActor } from './crm-pilot-access';

import {
  computeCommercialDashboardMetrics,
  type AgendaItemType,
  type CommercialDashboardMetrics,
} from './agenda-dashboard-domain';

async function resolveCom2fActor() {
  return requireCrmPilotActor();
}

export async function getCommercialDashboardMetricsAction(filters?: {
  periodStart?: string;
  periodEnd?: string;
  city?: string;
  segment?: string;
  scope?: 'consolidated' | 'mine';
}): Promise<{ success: boolean; data?: CommercialDashboardMetrics; error?: string }> {
  try {
    const actor = await resolveCom2fActor();
    const onlyMine = !actor.isCentralAdmin || filters?.scope === 'mine';

    let leadsQuery = actor.adminDb
      .from('commercial_leads')
      .select('id, status, representative_id, protection_state, protection_expires_at, company_name, city, segment')
      .eq('tenant_id', actor.tenantId)
      .limit(2000);

    if (filters?.city?.trim()) {
      leadsQuery = leadsQuery.ilike('city', `%${filters.city.trim()}%`);
    }
    if (filters?.segment?.trim()) {
      leadsQuery = leadsQuery.ilike('segment', `%${filters.segment.trim()}%`);
    }

    let activitiesQuery = actor.adminDb
      .from('commercial_lead_activities')
      .select('id, lead_id, activity_type, responsible_user_id, is_qualified_contact, source_origin, occurred_at')
      .eq('tenant_id', actor.tenantId)
      .limit(5000);

    if (onlyMine) {
      activitiesQuery = activitiesQuery.eq('responsible_user_id', actor.userId);
    }
    if (filters?.periodStart) {
      activitiesQuery = activitiesQuery.gte('occurred_at', filters.periodStart);
    }
    if (filters?.periodEnd) {
      activitiesQuery = activitiesQuery.lte('occurred_at', filters.periodEnd);
    }

    let agendaQuery = actor.adminDb
      .from('commercial_agenda_items')
      .select('id, status, scheduled_at, item_type, assigned_user_id')
      .eq('tenant_id', actor.tenantId)
      .limit(2000);

    if (onlyMine) {
      agendaQuery = agendaQuery.eq('assigned_user_id', actor.userId);
    }

    const [leadsRes, actsRes, agendaRes] = await Promise.all([leadsQuery, activitiesQuery, agendaQuery]);
    if (leadsRes.error) return { success: false, error: leadsRes.error.message };
    if (actsRes.error) return { success: false, error: actsRes.error.message };
    if (agendaRes.error) return { success: false, error: agendaRes.error.message };

    const metrics = computeCommercialDashboardMetrics({
      leads: (leadsRes.data || []),
      activities: (actsRes.data || []),
      agendaItems: (agendaRes.data || []),
    });

    return { success: true, data: metrics };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao carregar indicadores.' };
  }
}

export interface AgendaItemRecord {
  id: string;
  lead_id: string;
  item_type: AgendaItemType;
  title: string;
  notes: string | null;
  scheduled_at: string;
  status: 'planned' | 'completed' | 'cancelled';
  cancel_reason: string | null;
  assigned_user_id: string;
}

export async function listCommercialAgendaAction(filters?: {
  scope?: 'mine' | 'shared';
  status?: 'all' | 'planned' | 'completed' | 'cancelled';
}): Promise<{ success: boolean; items?: AgendaItemRecord[]; error?: string }> {
  try {
    const actor = await resolveCom2fActor();
    let query = actor.adminDb
      .from('commercial_agenda_items')
      .select('id, lead_id, item_type, title, notes, scheduled_at, status, cancel_reason, assigned_user_id')
      .eq('tenant_id', actor.tenantId)
      .order('scheduled_at', { ascending: true })
      .limit(300);

    if (!actor.isCentralAdmin || filters?.scope !== 'shared') {
      query = query.eq('assigned_user_id', actor.userId);
    }
    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }

    const { data, error } = await query;
    if (error) return { success: false, error: error.message };
    return { success: true, items: (data || []) };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao consultar agenda comercial.' };
  }
}

export async function createAgendaItemAction(input: {
  leadId: string;
  itemType: AgendaItemType;
  title: string;
  scheduledAt: string;
  notes?: string | null;
  assignedUserId?: string | null;
}): Promise<{ success: boolean; itemId?: string; error?: string }> {
  try {
    const actor = await resolveCom2fActor();
    if (!input.title.trim()) return { success: false, error: 'Título do compromisso é obrigatório.' };

    const assignedUserId =
      actor.isCentralAdmin && input.assignedUserId ? input.assignedUserId : actor.userId;

    const { data, error } = await actor.adminDb
      .from('commercial_agenda_items')
      .insert({
        tenant_id: actor.tenantId,
        lead_id: input.leadId,
        assigned_user_id: assignedUserId,
        created_by: actor.userId,
        item_type: input.itemType,
        title: input.title.trim(),
        notes: input.notes?.trim() || null,
        scheduled_at: new Date(input.scheduledAt).toISOString(),
        status: 'planned',
      })
      .select('id')
      .single();

    if (error || !data) return { success: false, error: error?.message || 'Erro ao agendar compromisso.' };
    return { success: true, itemId: crmRequiredText(crmRecord(data).id, 'agenda_id') };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao criar agendamento.' };
  }
}

export async function rescheduleAgendaItemAction(input: {
  itemId: string;
  newScheduledAt: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await resolveCom2fActor();
    const { error } = await actor.adminDb
      .from('commercial_agenda_items')
      .update({
        scheduled_at: new Date(input.newScheduledAt).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.itemId)
      .eq('tenant_id', actor.tenantId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao reagendar compromisso.' };
  }
}

export async function cancelAgendaItemAction(input: {
  itemId: string;
  reason: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await resolveCom2fActor();
    if (!input.reason.trim()) return { success: false, error: 'Justificativa obrigatória para cancelamento.' };
    const { error } = await actor.adminDb
      .from('commercial_agenda_items')
      .update({
        status: 'cancelled',
        cancel_reason: input.reason.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.itemId)
      .eq('tenant_id', actor.tenantId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao cancelar compromisso.' };
  }
}

export async function listCommercialAlertsAction(): Promise<{
  success: boolean;
  alerts?: Array<{
    id: string;
    alert_type: string;
    title: string;
    message: string;
    read_at: string | null;
    created_at: string;
  }>;
  error?: string;
}> {
  try {
    const actor = await resolveCom2fActor();
    const { data, error } = await actor.adminDb
      .from('commercial_alert_events')
      .select('id, alert_type, title, message, read_at, created_at')
      .eq('tenant_id', actor.tenantId)
      .eq('recipient_user_id', actor.userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) return { success: false, error: error.message };
    return {
      success: true,
      alerts: (data || []),
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao listar alertas comerciais.' };
  }
}

export async function runCommercialExpirationJobAction(): Promise<{
  success: boolean;
  processedCount?: number;
  error?: string;
}> {
  try {
    const actor = await resolveCom2fActor();
    if (!actor.isCentralAdmin) {
      return { success: false, error: 'FORBIDDEN: Apenas administradores comerciais podem acionar a rotina.' };
    }

    const { data: runRow } = await actor.adminDb
      .from('commercial_job_runs')
      .insert({
        tenant_id: actor.tenantId,
        job_name: 'expire_commercial_lead_protections',
        status: 'running',
      })
      .select('id')
      .single();

    const runId = (runRow as { id?: string } | null)?.id;
    const rpcResponse = await actor.adminDb.rpc('expire_commercial_lead_protections', {
      p_tenant_id: actor.tenantId,
    });
    const data: unknown = rpcResponse.data;
    const error = rpcResponse.error;

    if (error) {
      if (runId) {
        await actor.adminDb
          .from('commercial_job_runs')
          .update({ status: 'failed', error_message: error.message, finished_at: new Date().toISOString() })
          .eq('id', runId);
      }
      return { success: false, error: error.message };
    }

    let processedCount: number;
    try {
      processedCount = crmInteger(data, 'processed_count');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Retorno da expiração inválido.';
      if (runId) {
        await actor.adminDb.from('commercial_job_runs')
          .update({ status: 'failed', error_message: message, finished_at: new Date().toISOString() })
          .eq('id', runId);
      }
      return { success: false, error: message };
    }
    if (runId) {
      await actor.adminDb
        .from('commercial_job_runs')
        .update({ status: 'succeeded', processed_count: processedCount, finished_at: new Date().toISOString() })
        .eq('id', runId);
    }

    return { success: true, processedCount };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao executar rotina de expiração.' };
  }
}

