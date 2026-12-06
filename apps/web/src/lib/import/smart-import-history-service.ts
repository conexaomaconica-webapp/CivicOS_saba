import { assertPlatformAdminAccess } from '@/lib/admin/admin-auth-helper';
import {
  getSmartImportAdminClient,
  verifySmartImportBusinessContext,
} from './smart-import-server-validation';

export type SmartImportMode = 'complementary' | 'replace_selected';

export interface SmartImportJobItemInput {
  category: string;
  relativePath: string;
  fileName: string;
  fileSha256?: string | null;
  actionTaken: 'imported' | 'skipped' | 'failed' | 'cancelled' | 'indeterminate';
  message?: string;
}

export interface SmartImportJobRecord {
  id: string;
  import_mode: SmartImportMode;
  status: 'running' | 'completed' | 'partial' | 'failed' | 'cancelled';
  total_items: number;
  imported_count: number;
  skipped_count: number;
  failed_count: number;
  created_at: string;
  completed_at: string | null;
}

interface UntypedHistoryDb {
  from: (table: string) => {
    insert: (payload: unknown) => {
      select: (cols: string) => {
        single: () => Promise<{ data?: { id: string } | null; error?: { message: string } | null }>;
      };
    } & Promise<{ error?: { message: string } | null }>;
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        eq: (col2: string, val2: string) => {
          order: (col3: string, opts: { ascending: boolean }) => {
            limit: (n: number) => Promise<{
              data?: SmartImportJobRecord[] | null;
              error?: { message: string } | null;
            }>;
          };
        };
      };
    };
  };
}

function isMissingHistoryTableError(message?: string): boolean {
  if (!message) return false;
  return /business_import_jobs|does not exist|schema cache|42P01/i.test(message);
}

export async function recordSmartImportJob(input: {
  businessId: string;
  importMode: SmartImportMode;
  totalItems: number;
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  items: SmartImportJobItemInput[];
}): Promise<{ persisted: boolean; jobId?: string; warning?: string }> {
  try {
    const ctx = await verifySmartImportBusinessContext(input.businessId);
    const { user } = await assertPlatformAdminAccess();
    const db = getSmartImportAdminClient() as unknown as UntypedHistoryDb;

    const status: SmartImportJobRecord['status'] =
      input.failedCount > 0 && input.importedCount === 0
        ? 'failed'
        : input.failedCount > 0
          ? 'partial'
          : 'completed';

    const { data: jobRow, error: jobError } = await db
      .from('business_import_jobs')
      .insert({
        tenant_id: ctx.tenantId,
        business_id: ctx.businessId,
        actor_id: user.id,
        import_mode: input.importMode,
        status,
        total_items: input.totalItems,
        imported_count: input.importedCount,
        skipped_count: input.skippedCount,
        failed_count: input.failedCount,
        summary: {
          imported_count: input.importedCount,
          skipped_count: input.skippedCount,
          failed_count: input.failedCount,
        },
        completed_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    if (jobError) {
      if (isMissingHistoryTableError(jobError.message)) {
        return {
          persisted: false,
          warning: 'Histórico em banco aguardando aplicação da migration 271.',
        };
      }
      return { persisted: false, warning: jobError.message };
    }

    if (jobRow?.id && input.items.length > 0) {
      await db.from('business_import_items').insert(
        input.items.map((item) => ({
          job_id: jobRow.id,
          tenant_id: ctx.tenantId,
          business_id: ctx.businessId,
          category: item.category,
          relative_path: item.relativePath,
          file_name: item.fileName,
          file_sha256: item.fileSha256 ?? null,
          action_taken: item.actionTaken,
          message: item.message ?? null,
        })),
      );
    }

    return { persisted: true, jobId: jobRow?.id };
  } catch (err) {
    return {
      persisted: false,
      warning: err instanceof Error ? err.message : 'Falha ao registrar histórico.',
    };
  }
}

export async function listSmartImportJobs(
  businessId: string,
  limit = 15,
): Promise<{ available: boolean; jobs: SmartImportJobRecord[]; warning?: string }> {
  try {
    const ctx = await verifySmartImportBusinessContext(businessId);
    const db = getSmartImportAdminClient() as unknown as UntypedHistoryDb;

    const { data, error } = await db
      .from('business_import_jobs')
      .select('id, import_mode, status, total_items, imported_count, skipped_count, failed_count, created_at, completed_at')
      .eq('tenant_id', ctx.tenantId)
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      if (isMissingHistoryTableError(error.message)) {
        return {
          available: false,
          jobs: [],
          warning: 'Histórico persistente será ativado após aplicação da migration 271.',
        };
      }
      return { available: false, jobs: [], warning: error.message };
    }

    return { available: true, jobs: data || [] };
  } catch (err) {
    return {
      available: false,
      jobs: [],
      warning: err instanceof Error ? err.message : 'Erro ao consultar histórico.',
    };
  }
}

