import { createHash } from 'node:crypto';
import { getSmartImportAdminClient } from './smart-import-server-validation';

export type IdempotentOperationStatus =
  | 'pending'
  | 'imported'
  | 'skipped'
  | 'failed'
  | 'indeterminate';

export interface SmartImportOperationRow {
  id: string;
  status: IdempotentOperationStatus;
  result_url: string | null;
  message: string | null;
}

export type ClaimOperationResult =
  | { state: 'claimed'; operationId: string }
  | { state: 'already_imported'; resultUrl: string | null; message: string }
  | { state: 'in_flight'; message: string }
  | { state: 'infra_missing'; warning: string };

interface UntypedOpsDb {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (c1: string, v1: string) => {
        eq: (c2: string, v2: string) => {
          eq: (c3: string, v3: string) => {
            maybeSingle: () => Promise<{
              data?: SmartImportOperationRow | null;
              error?: { message: string } | null;
            }>;
          };
        };
      };
    };
    insert: (payload: unknown) => {
      select: (cols: string) => {
        single: () => Promise<{
          data?: { id: string } | null;
          error?: { message: string; code?: string } | null;
        }>;
      };
    };
    update: (payload: unknown) => {
      eq: (c1: string, v1: string) => Promise<{ error?: { message: string } | null }>;
    };
  };
}

function isMissingOpsTable(message?: string): boolean {
  if (!message) return false;
  return /business_import_operations|does not exist|schema cache|42P01/i.test(message);
}

export function buildContentOperationKey(parts: Array<string | number | boolean | null | undefined>): string {
  const raw = parts.map((p) => String(p ?? '')).join('|');
  return createHash('sha256').update(raw).digest('hex');
}

export async function claimSmartImportOperation(input: {
  tenantId: string;
  businessId: string;
  idempotencyKey: string;
  category: string;
  operationType: 'create' | 'replace' | 'upsert_details';
  contentSha256?: string | null;
}): Promise<ClaimOperationResult> {
  try {
    const db = getSmartImportAdminClient() as unknown as UntypedOpsDb;
    const { data: existing, error: lookupErr } = await db
      .from('business_import_operations')
      .select('id, status, result_url, message')
      .eq('tenant_id', input.tenantId)
      .eq('business_id', input.businessId)
      .eq('idempotency_key', input.idempotencyKey)
      .maybeSingle();

    if (lookupErr) {
      if (isMissingOpsTable(lookupErr.message)) {
        return {
          state: 'infra_missing',
          warning: 'Infraestrutura de idempotência persistente (migration 272) ausente no banco.',
        };
      }
      throw new Error(lookupErr.message);
    }

    if (existing) {
      if (existing.status === 'imported') {
        return {
          state: 'already_imported',
          resultUrl: existing.result_url,
          message: existing.message || 'Operação já concluída anteriormente (idempotência persistente).',
        };
      }
      if (existing.status === 'pending') {
        return {
          state: 'in_flight',
          message: 'Operação idêntica já está em andamento em outra sessão.',
        };
      }
      // failed / indeterminate / skipped: permite retomar marcando novamente como pending
      await db
        .from('business_import_operations')
        .update({ status: 'pending', updated_at: new Date().toISOString() })
        .eq('id', existing.id);
      return { state: 'claimed', operationId: existing.id };
    }

    const { data: inserted, error: insertErr } = await db
      .from('business_import_operations')
      .insert({
        tenant_id: input.tenantId,
        business_id: input.businessId,
        idempotency_key: input.idempotencyKey,
        category: input.category,
        operation_type: input.operationType,
        content_sha256: input.contentSha256 ?? null,
        status: 'pending',
      })
      .select('id')
      .single();

    if (insertErr) {
      if (isMissingOpsTable(insertErr.message)) {
        return {
          state: 'infra_missing',
          warning: 'Infraestrutura de idempotência persistente (migration 272) ausente no banco.',
        };
      }
      if (insertErr.code === '23505' || /duplicate key/i.test(insertErr.message)) {
        return {
          state: 'in_flight',
          message: 'Operação concorrente detectada com a mesma chave de idempotência.',
        };
      }
      throw new Error(insertErr.message);
    }

    return { state: 'claimed', operationId: inserted!.id };
  } catch (err) {
    return {
      state: 'infra_missing',
      warning: err instanceof Error ? err.message : 'Falha ao consultar tabela de idempotência.',
    };
  }
}

export async function finishSmartImportOperation(
  operationId: string | null | undefined,
  update: {
    status: IdempotentOperationStatus;
    resultUrl?: string | null;
    message?: string | null;
  },
): Promise<void> {
  if (!operationId) return;
  try {
    const db = getSmartImportAdminClient() as unknown as UntypedOpsDb;
    await db
      .from('business_import_operations')
      .update({
        status: update.status,
        result_url: update.resultUrl ?? null,
        message: update.message ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', operationId);
  } catch {
    // Nunca mascarar resultado principal em caso de erro secundário de atualização
  }
}

/**
 * Remove exclusivamente o objeto recém-criado no bucket `business-assets` pela operação que falhou.
 * Nunca remove URLs previamente cadastradas.
 */
export async function cleanupNewlyUploadedStorageObject(
  uploadedUrl: string | null | undefined,
  previousUrl?: string | null,
): Promise<{ cleaned: boolean; error?: string }> {
  if (!uploadedUrl || uploadedUrl === previousUrl) {
    return { cleaned: false };
  }
  const marker = '/storage/v1/object/public/business-assets/';
  const idx = uploadedUrl.indexOf(marker);
  if (idx === -1) {
    return { cleaned: false, error: 'URL fora do bucket business-assets; limpeza automática ignorada.' };
  }
  const objectPath = decodeURIComponent(uploadedUrl.slice(idx + marker.length).split('?')[0] ?? '');
  if (!objectPath) {
    return { cleaned: false };
  }

  try {
    const admin = getSmartImportAdminClient();
    const { error } = await admin.storage.from('business-assets').remove([objectPath]);
    if (error) {
      return { cleaned: false, error: error.message };
    }
    return { cleaned: true };
  } catch (err) {
    return {
      cleaned: false,
      error: err instanceof Error ? err.message : 'Falha na limpeza compensatória do Storage.',
    };
  }
}

