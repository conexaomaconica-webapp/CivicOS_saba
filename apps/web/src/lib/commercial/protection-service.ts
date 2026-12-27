'use server';

import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { createServerSideClient } from '@/lib/supabase/server';
import { getRequestHost, resolveStrictDomainTenantId } from '@/lib/tenant/tenant-policy';
import { getProfileAuthorization } from '@/lib/member/profile-access-service';
import { isComCrmPortfolioEnvEnabled } from './feature-flag';
import {
  canExecuteHistoricalTransition,
  evaluateActivityForProtection,
} from './protection-domain';

async function resolveProtectionActor() {
  if (!isComCrmPortfolioEnvEnabled()) {
    throw new Error('FEATURE_DISABLED: Máquina de proteção comercial (COM-2E) desativada por feature flag.');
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

  let isCentralAdmin = isMaster;
  if (!isCentralAdmin) {
    const { data: grant } = await adminDb
      .from('commercial_access_grants')
      .select('permission')
      .eq('tenant_id', tenantId)
      .eq('user_id', authData.user.id)
      .is('revoked_at', null)
      .in('permission', ['commercial_admin', 'commercial_manage'])
      .maybeSingle();
    isCentralAdmin = Boolean(grant);
  }

  return { userId: authData.user.id, tenantId, isCentralAdmin, adminDb };
}

async function resolveActivePolicy(adminDb: ReturnType<typeof createServiceRoleClient>, tenantId: string) {
  if (!adminDb) return null;
  const { data } = await adminDb
    .from('commercial_protection_policies')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as {
    id: string;
    reservation_days: number;
    protection_days: number;
    renewal_days: number;
    historical_window_days: number;
    max_backdate_days?: number | null;
    policy_approved_at: string | null;
  } | null;
}

export async function reserveCommercialLeadAction(input: {
  leadId: string;
  responsibleRepresentativeId?: string | null;
  expectedVersion?: number | null;
  reason?: string | null;
  idempotencyKey?: string | null;
}): Promise<{ success: boolean; expiresAt?: string | null; newVersion?: number; error?: string }> {
  try {
    const actor = await resolveProtectionActor();
    const policy = await resolveActivePolicy(actor.adminDb, actor.tenantId);

    const { data, error } = await actor.adminDb.rpc('execute_commercial_lead_protection', {
      p_tenant_id: actor.tenantId,
      p_lead_id: input.leadId,
      p_actor_user_id: actor.userId,
      p_event_type: 'reserve_visit',
      p_responsible_representative_id: input.responsibleRepresentativeId ?? null,
      p_policy_id: policy?.id ?? null,
      p_source_activity_id: null,
      p_duration_days: policy?.reservation_days ?? 7,
      p_expected_version: input.expectedVersion ?? null,
      p_reason: input.reason ?? 'Reserva temporária para visita comercial',
      p_idempotency_key: input.idempotencyKey ?? null,
    });

    if (error) return { success: false, error: error.message };
    const first = Array.isArray(data) ? data[0] : data;
    return {
      success: true,
      expiresAt: first?.expires_at ?? null,
      newVersion: first?.new_version,
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao reservar oportunidade.' };
  }
}

export async function applyQualifiedProtectionOrRenewalAction(input: {
  leadId: string;
  activityId: string;
  mode: 'protect_qualified' | 'renew_evolution';
  expectedVersion?: number | null;
  idempotencyKey?: string | null;
}): Promise<{ success: boolean; expiresAt?: string | null; error?: string }> {
  try {
    const actor = await resolveProtectionActor();

    // Validar atividade COM-2D no servidor (nunca confiar apenas em checkbox do cliente)
    const { data: act, error: actErr } = await actor.adminDb
      .from('commercial_lead_activities')
      .select('id, lead_id, activity_type, outcome, is_qualified_contact, is_effective_prospecting, note, occurred_at')
      .eq('id', input.activityId)
      .eq('tenant_id', actor.tenantId)
      .eq('lead_id', input.leadId)
      .maybeSingle();

    if (actErr || !act) {
      return { success: false, error: 'Atividade comercial não encontrada para esta oportunidade.' };
    }

    const a = act as {
      activity_type: string;
      outcome: string | null;
      is_qualified_contact: boolean;
      is_effective_prospecting: boolean;
      note: string | null;
      occurred_at: string;
    };

    const policy = await resolveActivePolicy(actor.adminDb, actor.tenantId);

    const evaluation = evaluateActivityForProtection({
      activityType: a.activity_type,
      outcome: a.outcome,
      isQualifiedContact: a.is_qualified_contact,
      isEffectiveProspecting: a.is_effective_prospecting,
      note: a.note,
      occurredAt: a.occurred_at,
      maxBackdateDays: policy?.max_backdate_days ?? 14,
    });
    if (!evaluation.eligible) {
      return { success: false, error: evaluation.reason };
    }

    const durationDays =
      input.mode === 'renew_evolution' ? (policy?.renewal_days ?? 30) : (policy?.protection_days ?? 30);

    const { data, error } = await actor.adminDb.rpc('execute_commercial_lead_protection', {
      p_tenant_id: actor.tenantId,
      p_lead_id: input.leadId,
      p_actor_user_id: actor.userId,
      p_event_type: input.mode,
      p_responsible_representative_id: null,
      p_policy_id: policy?.id ?? null,
      p_source_activity_id: input.activityId,
      p_duration_days: durationDays,
      p_expected_version: input.expectedVersion ?? null,
      p_reason:
        input.mode === 'renew_evolution'
          ? 'Renovação por evolução comercial comprovada (COM-2D)'
          : 'Proteção iniciada por contato qualificado (COM-2D)',
      p_idempotency_key: input.idempotencyKey ?? `${input.mode}:${input.activityId}`,
    });

    if (error) return { success: false, error: error.message };
    const first = Array.isArray(data) ? data[0] : data;
    return { success: true, expiresAt: first?.expires_at ?? null };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao aplicar proteção comercial.' };
  }
}

export async function requestProtectionExtensionAction(input: {
  leadId: string;
  requestedDays: number;
  justification: string;
  evidenceNote?: string | null;
}): Promise<{ success: boolean; extensionId?: string; error?: string }> {
  try {
    const actor = await resolveProtectionActor();
    if (!input.justification || input.justification.trim().length < 10) {
      return { success: false, error: 'Justificativa detalhada é obrigatória para prorrogação excepcional.' };
    }

    const { data, error } = await actor.adminDb
      .from('commercial_protection_extensions')
      .insert({
        tenant_id: actor.tenantId,
        lead_id: input.leadId,
        requested_by: actor.userId,
        requested_days: input.requestedDays,
        justification: input.justification.trim(),
        evidence_note: input.evidenceNote?.trim() || null,
        status: 'pending',
      })
      .select('id')
      .single();

    if (error || !data) return { success: false, error: error?.message || 'Erro ao solicitar prorrogação.' };
    return { success: true, extensionId: (data as { id: string }).id };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao solicitar prorrogação.' };
  }
}

export async function listPendingProtectionExtensionsAction(): Promise<{
  success: boolean;
  items?: Array<{
    id: string;
    lead_id: string;
    requested_by: string;
    requested_days: number;
    justification: string;
    status: string;
    created_at: string;
  }>;
  error?: string;
}> {
  try {
    const actor = await resolveProtectionActor();
    if (!actor.isCentralAdmin) {
      return { success: true, items: [] };
    }
    const { data, error } = await actor.adminDb
      .from('commercial_protection_extensions')
      .select('id, lead_id, requested_by, requested_days, justification, status, created_at')
      .eq('tenant_id', actor.tenantId)
      .eq('status', 'pending')
      .order('created_at', { ascending: true })
      .limit(50);
    if (error) return { success: false, error: error.message };
    return {
      success: true,
      items: (data || []) as Array<{
        id: string;
        lead_id: string;
        requested_by: string;
        requested_days: number;
        justification: string;
        status: string;
        created_at: string;
      }>,
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao listar prorrogações.' };
  }
}

export async function reviewProtectionExtensionAction(input: {
  extensionId: string;
  decision: 'approved' | 'rejected';
  decisionNote?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await resolveProtectionActor();
    if (!actor.isCentralAdmin) {
      return { success: false, error: 'FORBIDDEN: Apenas administradores comerciais podem aprovar/rejeitar prorrogações.' };
    }

    const { data: ext, error: extErr } = await actor.adminDb
      .from('commercial_protection_extensions')
      .select('id, lead_id, requested_by, requested_days, status')
      .eq('id', input.extensionId)
      .eq('tenant_id', actor.tenantId)
      .maybeSingle();

    if (extErr || !ext) return { success: false, error: 'Solicitação de prorrogação não encontrada.' };
    const row = ext as { id: string; lead_id: string; requested_by: string; requested_days: number; status: string };
    if (row.status !== 'pending') return { success: false, error: 'Solicitação já foi revisada.' };
    if (row.requested_by === actor.userId) {
      return { success: false, error: 'SELF_APPROVAL_FORBIDDEN: Não é permitido aprovar/rejeitar a própria solicitação.' };
    }

    const { error: updErr } = await actor.adminDb
      .from('commercial_protection_extensions')
      .update({
        status: input.decision,
        reviewed_by: actor.userId,
        reviewed_at: new Date().toISOString(),
        decision_note: input.decisionNote?.trim() || null,
      })
      .eq('id', row.id)
      .eq('tenant_id', actor.tenantId);

    if (updErr) return { success: false, error: updErr.message };

    if (input.decision === 'approved') {
      const { error: rpcErr } = await actor.adminDb.rpc('execute_commercial_lead_protection', {
        p_tenant_id: actor.tenantId,
        p_lead_id: row.lead_id,
        p_actor_user_id: actor.userId,
        p_event_type: 'extension_approved',
        p_duration_days: row.requested_days,
        p_reason: input.decisionNote?.trim() || 'Prorrogação excepcional aprovada',
        p_idempotency_key: `ext_approved:${row.id}`,
      });
      if (rpcErr) return { success: false, error: rpcErr.message };
    }

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao revisar prorrogação.' };
  }
}

export async function releaseLeadProtectionManuallyAction(input: {
  leadId: string;
  reason: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await resolveProtectionActor();
    if (!actor.isCentralAdmin) {
      return { success: false, error: 'FORBIDDEN: Apenas administradores comerciais podem liberar manualmente.' };
    }

    const { error } = await actor.adminDb.rpc('execute_commercial_lead_protection', {
      p_tenant_id: actor.tenantId,
      p_lead_id: input.leadId,
      p_actor_user_id: actor.userId,
      p_event_type: 'release_manual',
      p_reason: input.reason?.trim() || 'Liberação manual autorizada',
    });

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao liberar oportunidade.' };
  }
}

export async function runHistoricalTransitionAction(input: {
  dryRun: boolean;
}): Promise<{ success: boolean; eligibleCount?: number; appliedCount?: number; error?: string }> {
  try {
    const actor = await resolveProtectionActor();
    if (!actor.isCentralAdmin) {
      return { success: false, error: 'FORBIDDEN: Apenas administradores comerciais podem executar a transição D06.' };
    }

    const policy = await resolveActivePolicy(actor.adminDb, actor.tenantId);
    const check = canExecuteHistoricalTransition(policy?.policy_approved_at ?? null);
    if (!check.allowed) {
      return { success: false, error: check.reason };
    }

    const { data: rows, error: rowsErr } = await actor.adminDb
      .from('commercial_import_rows')
      .select('id, created_lead_id, matched_lead_id')
      .eq('tenant_id', actor.tenantId)
      .eq('historical_visit_status', 'validated')
      .limit(500);

    if (rowsErr) return { success: false, error: rowsErr.message };
    const eligible = (rows || []).filter(
      (r) => Boolean((r as { created_lead_id?: string | null; matched_lead_id?: string | null }).created_lead_id || (r as { matched_lead_id?: string | null }).matched_lead_id)
    );

    if (input.dryRun) {
      return { success: true, eligibleCount: eligible.length, appliedCount: 0 };
    }

    let applied = 0;
    for (const row of eligible) {
      const r = row as { id: string; created_lead_id: string | null; matched_lead_id: string | null };
      const leadId = r.created_lead_id || r.matched_lead_id;
      if (!leadId) continue;
      const { error } = await actor.adminDb.rpc('execute_commercial_lead_protection', {
        p_tenant_id: actor.tenantId,
        p_lead_id: leadId,
        p_actor_user_id: actor.userId,
        p_event_type: 'historical_transition',
        p_policy_id: policy?.id ?? null,
        p_duration_days: policy?.historical_window_days ?? 30,
        p_reason: 'Transição D06 de contato histórico validado após aprovação formal da política',
        p_idempotency_key: `d06_hist_transition:${r.id}`,
      });
      if (!error) applied++;
    }

    return { success: true, eligibleCount: eligible.length, appliedCount: applied };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro na transição histórica D06.' };
  }
}

