'use server';

import { crmRecord, crmRequiredText, crmText } from './crm-read-values';
import { requireCrmPilotActor } from './crm-pilot-access';

import {
  canRegisterActivityOnBehalf,
  isEffectiveProspectingActivity,
  validateActivityInput,
  type ComActivityOutcome,
  type ComActivityType,
} from './activities-domain';

async function resolveActivityActor() {
  return requireCrmPilotActor();
}

export interface RegisterActivityInput {
  leadId: string;
  activityType: ComActivityType;
  responsibleUserId?: string | null;
  creditedRepresentativeId?: string | null;
  participantUserIds?: string[];
  occurredAt?: string | null;
  outcome?: ComActivityOutcome | null;
  isQualifiedContact?: boolean;
  interestPlan?: string | null;
  note?: string | null;
  evidenceNote?: string | null;
  nextAction?: string | null;
  nextFollowUpAt?: string | null;
  onBehalfReason?: string | null;
  idempotencyKey?: string | null;
}

export async function registerCommercialActivityAction(
  input: RegisterActivityInput
): Promise<{ success: boolean; activityId?: string; idempotentReplay?: boolean; error?: string }> {
  try {
    const actor = await resolveActivityActor();

    const validation = validateActivityInput({
      leadId: input.leadId,
      activityType: input.activityType,
      occurredAt: input.occurredAt,
      note: input.note,
      nextFollowUpAt: input.nextFollowUpAt,
    });
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    // 1. Verificar existência do lead no tenant e isolamento territorial
    const { data: lead, error: leadErr } = await actor.adminDb
      .from('commercial_leads')
      .select('id, tenant_id, territory_id')
      .eq('id', input.leadId)
      .eq('tenant_id', actor.tenantId)
      .maybeSingle();

    if (leadErr || !lead) {
      return { success: false, error: 'Oportunidade não encontrada ou fora do seu escopo de tenant.' };
    }

    const leadTerritoryId = (lead as { territory_id?: string | null }).territory_id ?? null;
    if (
      !actor.isCentralAdmin &&
      leadTerritoryId &&
      actor.authorizedTerritoryIds.length > 0 &&
      !actor.authorizedTerritoryIds.includes(leadTerritoryId)
    ) {
      return { success: false, error: 'FORBIDDEN_TERRITORY: Oportunidade fora do território autorizado.' };
    }

    // 2. Validar D05 (registro em nome próprio ou em nome de outro sócio)
    const effectiveResponsibleUserId = input.responsibleUserId?.trim() || actor.userId;
    const d05 = canRegisterActivityOnBehalf({
      actorUserId: actor.userId,
      responsibleUserId: effectiveResponsibleUserId,
      isCentralAdmin: actor.isCentralAdmin,
      hasCanLogForOtherPartnerFlag: actor.hasCanLogForOtherPartner,
    });
    if (!d05.allowed) {
      return { success: false, error: d05.reason };
    }

    if (effectiveResponsibleUserId !== actor.userId) {
      if (!actor.hasCanLogForOtherPartner) return { success: false, error: 'Registro por outro sócio não autorizado.' };
      const { data: member, error: memberError } = await actor.adminDb.from('commercial_territory_memberships')
        .select('ends_at').eq('tenant_id', actor.tenantId)
        .eq('user_id', effectiveResponsibleUserId).eq('role', 'hq_partner').eq('status', 'active')
        .is('revoked_at', null).in('territory_id', actor.authorizedTerritoryIds)
        .lte('starts_at', new Date().toISOString());
      if (memberError || !(member || []).some(m => !m.ends_at || String(m.ends_at) > new Date().toISOString())) {
        return { success: false, error: 'Sócio responsável sem vínculo vigente.' };
      }
    }
    // 3. Idempotência por chave (previne duplicação em duplo clique / retry)
    const cleanIdempotencyKey = input.idempotencyKey?.trim() || null;
    if (cleanIdempotencyKey) {
      const { data: existing } = await actor.adminDb
        .from('commercial_lead_activities')
        .select('id')
        .eq('tenant_id', actor.tenantId)
        .eq('idempotency_key', cleanIdempotencyKey)
        .maybeSingle();
      if (existing) {
        return {
          success: true,
          activityId: crmRequiredText(crmRecord(existing).id, 'activity_id'),
          idempotentReplay: true,
        };
      }
    }

    // 4. Inserir atividade (actor_user_id SEMPRE derivado da sessão autenticada)
    const isEffective = isEffectiveProspectingActivity(input.activityType, input.outcome);
    const { data: inserted, error: insertErr } = await actor.adminDb
      .from('commercial_lead_activities')
      .insert({
        tenant_id: actor.tenantId,
        lead_id: input.leadId,
        territory_id: leadTerritoryId,
        activity_type: input.activityType,
        occurred_at: input.occurredAt || new Date().toISOString(),
        actor_user_id: actor.userId,
        responsible_user_id: effectiveResponsibleUserId,
        credited_representative_id: input.creditedRepresentativeId || null,
        participant_user_ids: input.participantUserIds || [],
        outcome: input.outcome || null,
        is_qualified_contact: Boolean(input.isQualifiedContact),
        is_effective_prospecting: isEffective,
        interest_plan: input.interestPlan?.trim() || null,
        note: input.note?.trim() || null,
        evidence_note: input.evidenceNote?.trim() || null,
        next_action: input.nextAction?.trim() || null,
        next_follow_up_at: input.nextFollowUpAt || null,
        source_origin: d05.isOnBehalf ? 'partner_on_behalf' : 'manual',
        on_behalf_reason: d05.isOnBehalf ? input.onBehalfReason?.trim() || null : null,
        idempotency_key: cleanIdempotencyKey,
      })
      .select('id')
      .single();

    if (insertErr || !inserted) {
      return { success: false, error: insertErr?.message || 'Erro ao registrar atividade comercial.' };
    }

    return { success: true, activityId: crmRequiredText(crmRecord(inserted).id, 'activity_id'), idempotentReplay: false };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro interno ao registrar atividade.' };
  }
}

export async function correctCommercialActivityAction(input: {
  originalActivityId: string;
  correctionReason: string;
  note: string;
  outcome?: ComActivityOutcome | null;
  isQualifiedContact?: boolean;
  nextAction?: string | null;
  nextFollowUpAt?: string | null;
}): Promise<{ success: boolean; activityId?: string; error?: string }> {
  try {
    const actor = await resolveActivityActor();
    if (!input.correctionReason?.trim()) {
      return { success: false, error: 'Motivo da correção auditável é obrigatório.' };
    }

    const { data: original, error: origErr } = await actor.adminDb
      .from('commercial_lead_activities')
      .select('id, tenant_id, lead_id, territory_id, activity_type, occurred_at, responsible_user_id, credited_representative_id')
      .eq('id', input.originalActivityId)
      .eq('tenant_id', actor.tenantId)
      .maybeSingle();

    if (origErr || !original) {
      return { success: false, error: 'Atividade original não encontrada neste tenant.' };
    }

    const orig = original as {
      id: string;
      lead_id: string;
      territory_id: string | null;
      activity_type: ComActivityType;
      occurred_at: string;
      responsible_user_id: string | null;
      credited_representative_id: string | null;
    };

    const { data: inserted, error: insErr } = await actor.adminDb
      .from('commercial_lead_activities')
      .insert({
        tenant_id: actor.tenantId,
        lead_id: orig.lead_id,
        territory_id: orig.territory_id,
        activity_type: orig.activity_type,
        occurred_at: orig.occurred_at,
        actor_user_id: actor.userId,
        responsible_user_id: orig.responsible_user_id || actor.userId,
        credited_representative_id: orig.credited_representative_id,
        outcome: input.outcome ?? null,
        is_qualified_contact: Boolean(input.isQualifiedContact),
        is_effective_prospecting: isEffectiveProspectingActivity(orig.activity_type, input.outcome),
        note: input.note?.trim() || null,
        next_action: input.nextAction?.trim() || null,
        next_follow_up_at: input.nextFollowUpAt || null,
        source_origin: 'correction',
        correction_of_activity_id: orig.id,
        correction_reason: input.correctionReason.trim(),
      })
      .select('id')
      .single();

    if (insErr || !inserted) {
      return { success: false, error: insErr?.message || 'Erro ao registrar correção auditada.' };
    }

    return { success: true, activityId: crmRequiredText(crmRecord(inserted).id, 'activity_id') };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro interno ao corrigir atividade.' };
  }
}

export async function reviewHistoricalImportVisitAction(input: {
  importRowId: string;
  decision: 'validate' | 'reject';
  reviewNote?: string | null;
  responsibleUserId?: string | null;
}): Promise<{ success: boolean; activityId?: string | null; error?: string }> {
  try {
    const actor = await resolveActivityActor();

    const { data: row, error: rowErr } = await actor.adminDb
      .from('commercial_import_rows')
      .select(
        'id, tenant_id, created_lead_id, matched_lead_id, historical_visit_status, normalized_payload'
      )
      .eq('id', input.importRowId)
      .eq('tenant_id', actor.tenantId)
      .maybeSingle();

    if (rowErr || !row) {
      return { success: false, error: 'Registro histórico de importação não encontrado.' };
    }

    const r = row as {
      id: string;
      created_lead_id: string | null;
      matched_lead_id: string | null;
      historical_visit_status: string;
      normalized_payload: Record<string, unknown> | null;
    };

    if (r.historical_visit_status !== 'pending_validation') {
      return {
        success: false,
        error: `Contato histórico já revisado (status atual: ${r.historical_visit_status}).`,
      };
    }

    const leadId = r.created_lead_id || r.matched_lead_id;
    let createdActivityId: string | null = null;

    if (input.decision === 'validate') {
      if (!leadId) {
        return { success: false, error: 'Linha importada não está vinculada a uma oportunidade comercial.' };
      }

      const payload = r.normalized_payload || {};
      const rawVisitDate = typeof payload.visitDate === 'string' ? payload.visitDate.trim() : '';
      // Historical evidence must not be assigned today's date.
      const brDate = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(rawVisitDate);
      const isoDate = brDate ? `${brDate[3]}-${brDate[2]}-${brDate[1]}` : rawVisitDate;
      const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? new Date(isoDate + 'T12:00:00.000Z') : null;
      if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== isoDate || parsedDate.getTime() > Date.now()) {
        return { success: false, error: 'Informe uma data histórica válida na planilha; não será criada uma data presumida.' };
      }
      if (!input.responsibleUserId && payload.visitorName) {
        return { success: false, error: 'Identifique explicitamente o responsável histórico antes de validar.' };
      }
      if (input.responsibleUserId && input.responsibleUserId !== actor.userId) {
        const { data: member, error: memberError } = await actor.adminDb.from('commercial_territory_memberships')
          .select('ends_at').eq('tenant_id', actor.tenantId).eq('user_id', input.responsibleUserId)
          .eq('role', 'hq_partner').eq('status', 'active').is('revoked_at', null)
          .in('territory_id', actor.authorizedTerritoryIds).lte('starts_at', new Date().toISOString());
        if (!actor.hasCanLogForOtherPartner || memberError || !(member || []).some(m => !m.ends_at || String(m.ends_at) > new Date().toISOString())) {
          return { success: false, error: 'Responsável histórico sem vínculo autorizado.' };
        }
      }
      const idempotencyKey = `hist_visit:${r.id}`;

      // Criar atividade auditável preservando origem histórica (sem proteção retroativa - COM-2E)
      const { data: act, error: actErr } = await actor.adminDb
        .from('commercial_lead_activities')
        .insert({
          tenant_id: actor.tenantId,
          lead_id: leadId,
          activity_type: 'in_person_visit',
          occurred_at: parsedDate.toISOString(),
          actor_user_id: actor.userId,
          responsible_user_id: input.responsibleUserId || actor.userId,
          outcome: 'info_only',
          is_qualified_contact: false,
          is_effective_prospecting: true,
          note:
            input.reviewNote?.trim() ||
            `Visita histórica validada da planilha (responsável informado: ${crmText(payload.visitorName, 'não informado')}).`,
          source_origin: 'import_validated',
          import_row_id: r.id,
          idempotency_key: idempotencyKey,
        })
        .select('id')
        .single();

      if (actErr || !act) {
        return { success: false, error: actErr?.message || 'Erro ao materializar atividade histórica validada.' };
      }
      createdActivityId = crmRequiredText(crmRecord(act).id, 'activity_id');
    }

    const { error: updErr } = await actor.adminDb
      .from('commercial_import_rows')
      .update({
        historical_visit_status: input.decision === 'validate' ? 'validated' : 'rejected',
        historical_visit_reviewed_by: actor.userId,
        historical_visit_reviewed_at: new Date().toISOString(),
        historical_visit_review_note: input.reviewNote?.trim() || null,
        historical_visit_activity_id: createdActivityId,
      })
      .eq('id', r.id)
      .eq('tenant_id', actor.tenantId);

    if (updErr) {
      return { success: false, error: updErr.message };
    }

    return { success: true, activityId: createdActivityId };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao revisar visita histórica.' };
  }
}

