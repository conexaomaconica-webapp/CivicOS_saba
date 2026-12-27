'use server';

import crypto from 'node:crypto';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { createServerSideClient } from '@/lib/supabase/server';
import { getRequestHost, resolveStrictDomainTenantId } from '@/lib/tenant/tenant-policy';
import { getProfileAuthorization } from '@/lib/member/profile-access-service';
import { isComCrmPortfolioEnvEnabled } from './feature-flag';

export type AssignmentOperationType =
  | 'assign'
  | 'claim'
  | 'transfer'
  | 'return_to_pool'
  | 'share_collaboration';

export interface BulkAssignmentItemResult {
  leadId: string;
  success: boolean;
  newVersion?: number;
  idempotentReplay?: boolean;
  error?: string;
}

async function resolveAssignmentActor() {
  if (!isComCrmPortfolioEnvEnabled()) {
    throw new Error('FEATURE_DISABLED: Atribuições comerciais (COM-2C) desativadas por feature flag.');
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

export async function listActiveCommercialAssigneesAction(): Promise<{
  success: boolean;
  data?: Array<{ id: string; legal_name: string; status: string }>;
  error?: string;
}> {
  try {
    const actor = await resolveAssignmentActor();
    const { data, error } = await actor.adminDb
      .from('commercial_representatives')
      .select('id, legal_name, status')
      .eq('tenant_id', actor.tenantId)
      .eq('status', 'active')
      .order('legal_name', { ascending: true })
      .limit(200);
    if (error) return { success: false, error: error.message };
    return { success: true, data: (data || []) as Array<{ id: string; legal_name: string; status: string }> };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao listar responsáveis ativos.' };
  }
}

export async function executeLeadAssignmentAction(input: {
  leadId: string;
  operationType: AssignmentOperationType;
  targetRepresentativeId?: string | null;
  collaboratorUserIds?: string[];
  expectedVersion?: number | null;
  reason?: string | null;
  idempotencyKey?: string | null;
}): Promise<{ success: boolean; newVersion?: number; idempotentReplay?: boolean; error?: string }> {
  try {
    const actor = await resolveAssignmentActor();

    if (input.targetRepresentativeId) {
      const { data: targetRep } = await actor.adminDb
        .from('commercial_representatives')
        .select('id, status')
        .eq('id', input.targetRepresentativeId)
        .eq('tenant_id', actor.tenantId)
        .eq('status', 'active')
        .maybeSingle();
      if (!targetRep) {
        return { success: false, error: 'Responsável destino inativo ou não pertence a este tenant.' };
      }
    }

    const { data, error } = await actor.adminDb.rpc('execute_commercial_lead_assignment', {
      p_tenant_id: actor.tenantId,
      p_lead_id: input.leadId,
      p_actor_user_id: actor.userId,
      p_operation_type: input.operationType,
      p_target_representative_id: input.targetRepresentativeId ?? null,
      p_collaborator_user_ids: input.collaboratorUserIds ?? null,
      p_expected_version: input.expectedVersion ?? null,
      p_reason: input.reason ?? null,
      p_batch_correlation_id: null,
      p_idempotency_key: input.idempotencyKey ?? null,
    });

    if (error) return { success: false, error: error.message };
    const first = Array.isArray(data) ? data[0] : data;
    return {
      success: true,
      newVersion: first?.new_version != null ? Number(first.new_version) : undefined,
      idempotentReplay: Boolean(first?.idempotent_replay),
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao executar atribuição.' };
  }
}

export async function executeBulkLeadAssignmentAction(input: {
  leadIds: string[];
  operationType: Exclude<AssignmentOperationType, 'share_collaboration'>;
  targetRepresentativeId?: string | null;
  reason?: string | null;
}): Promise<{
  success: boolean;
  batchCorrelationId?: string;
  results?: BulkAssignmentItemResult[];
  error?: string;
}> {
  try {
    const actor = await resolveAssignmentActor();
    if (!actor.isCentralAdmin) {
      return { success: false, error: 'FORBIDDEN: Apenas administração comercial central pode atribuir em massa.' };
    }
    const uniqueIds = Array.from(new Set(input.leadIds.filter(Boolean))).slice(0, 100);
    if (uniqueIds.length === 0) {
      return { success: false, error: 'Selecione ao menos uma oportunidade.' };
    }

    const batchCorrelationId = crypto.randomUUID();
    const results: BulkAssignmentItemResult[] = [];

    for (const leadId of uniqueIds) {
      const { data, error } = await actor.adminDb.rpc('execute_commercial_lead_assignment', {
        p_tenant_id: actor.tenantId,
        p_lead_id: leadId,
        p_actor_user_id: actor.userId,
        p_operation_type: input.operationType,
        p_target_representative_id: input.targetRepresentativeId ?? null,
        p_collaborator_user_ids: null,
        p_expected_version: null,
        p_reason: input.reason ?? null,
        p_batch_correlation_id: batchCorrelationId,
        p_idempotency_key: `${batchCorrelationId}:${leadId}`,
      });

      if (error) {
        results.push({ leadId, success: false, error: error.message });
      } else {
        const first = Array.isArray(data) ? data[0] : data;
        results.push({
          leadId,
          success: true,
          newVersion: first?.new_version != null ? Number(first.new_version) : undefined,
          idempotentReplay: Boolean(first?.idempotent_replay),
        });
      }
    }

    return { success: true, batchCorrelationId, results };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro na atribuição em massa.' };
  }
}

