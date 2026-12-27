'use server';

import { crmRpcRow, crmInteger, crmBoolean } from './crm-read-values';
import { requireCrmPilotActor } from './crm-pilot-access';

import crypto from 'node:crypto';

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
  return requireCrmPilotActor();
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
    return { success: true, data: (data || []) };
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

    const rpcResponse = await actor.adminDb.rpc('execute_commercial_lead_assignment', {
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
    const data: unknown = rpcResponse.data;
    const error = rpcResponse.error;

    if (error) return { success: false, error: error.message };
    const first = crmRpcRow(data);
    return {
      success: true,
      newVersion: crmInteger(first.new_version, 'new_version'),
      idempotentReplay: crmBoolean(first.idempotent_replay, 'idempotent_replay'),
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

    if (input.targetRepresentativeId) {
      const { data: rep, error: repError } = await actor.adminDb.from('commercial_representatives')
        .select('id').eq('id', input.targetRepresentativeId).eq('tenant_id', actor.tenantId)
        .eq('status', 'active').maybeSingle();
      if (repError || !rep) return { success: false, error: 'Responsável destino inválido neste tenant.' };
    }
    const batchCorrelationId = crypto.randomUUID();
    const results: BulkAssignmentItemResult[] = [];

    for (const leadId of uniqueIds) {
      const rpcResponse = await actor.adminDb.rpc('execute_commercial_lead_assignment', {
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
      const data: unknown = rpcResponse.data;
      const error = rpcResponse.error;

      if (error) {
        results.push({ leadId, success: false, error: error.message });
      } else {
        try {
          const first = crmRpcRow(data);
          results.push({
            leadId,
            success: true,
            newVersion: crmInteger(first.new_version, 'new_version'),
            idempotentReplay: crmBoolean(first.idempotent_replay, 'idempotent_replay'),
          });
        } catch (err) {
          results.push({ leadId, success: false, error: err instanceof Error ? err.message : 'Confira o estado da atribuição antes de repetir.' });
        }
      }
    }

    return { success: true, batchCorrelationId, results };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro na atribuição em massa.' };
  }
}

