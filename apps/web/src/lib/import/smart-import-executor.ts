import type { ClassifiedFileItem, ImportCategory } from './smart-import-types';
import type { ImportMediaItemResponse } from './smart-import-media-service';

export type ImportExecutionItemStatus =
  | 'waiting'
  | 'validating'
  | 'uploading'
  | 'registering'
  | 'completed'
  | 'skipped'
  | 'failed'
  | 'cancelled'
  | 'indeterminate';

export interface ImportExecutionItemState {
  localId: string;
  name: string;
  relativePath: string;
  category: ImportCategory;
  status: ImportExecutionItemStatus;
  message?: string;
  deduplicated?: boolean;
  url?: string;
}

export interface ImportExecutionSummary {
  totalSelected: number;
  completedCount: number;
  importedCount: number;
  skippedCount: number;
  duplicatesCount: number;
  failedCount: number;
  indeterminateCount: number;
  cancelledCount: number;
  updatedCategories: ImportCategory[];
}

export type ImportExecutorActionFn = (formData: FormData) => Promise<ImportMediaItemResponse>;

export async function executeMediaImportBatch(params: {
  businessId: string;
  items: ClassifiedFileItem[];
  confirmReplaceLogo?: boolean;
  confirmReplaceCover?: boolean;
  actionFn: ImportExecutorActionFn;
  signal?: AbortSignal;
  onItemUpdate?: (itemId: string, state: ImportExecutionItemState) => void;
}): Promise<{ results: ImportExecutionItemState[]; summary: ImportExecutionSummary }> {
  const {
    businessId,
    items,
    confirmReplaceLogo = false,
    confirmReplaceCover = false,
    actionFn,
    signal,
    onItemUpdate,
  } = params;

  const eligible = items
    .filter(
      (i) =>
        i.selected &&
        i.validationStatus !== 'incompatible' &&
        (i.category === 'logo' ||
          i.category === 'cover' ||
          i.category === 'gallery' ||
          i.category === 'certifications') &&
        Boolean(i.fileRef),
    )
    .sort((a, b) => a.order - b.order);

  const results: ImportExecutionItemState[] = eligible.map((i) => ({
    localId: i.id,
    name: i.name,
    relativePath: i.relativePath,
    category: i.category,
    status: 'waiting',
  }));

  const seenHashesInBatch = new Set<string>();
  const updatedCats = new Set<ImportCategory>();

  for (let idx = 0; idx < eligible.length; idx++) {
    const item = eligible[idx]!;
    if (signal?.aborted) {
      results[idx] = {
        ...results[idx]!,
        status: 'cancelled',
        message: 'Cancelado antes do envio.',
      };
      onItemUpdate?.(item.id, results[idx]!);
      continue;
    }

    const dedupKey = item.sha256 ? `${item.category}:${item.sha256}` : null;
    if (dedupKey && seenHashesInBatch.has(dedupKey)) {
      results[idx] = {
        ...results[idx]!,
        status: 'skipped',
        deduplicated: true,
        message: 'Duplicidade no lote ignorada.',
      };
      onItemUpdate?.(item.id, results[idx]!);
      continue;
    }

    results[idx] = { ...results[idx]!, status: 'uploading', message: 'Enviando e registrando no servidor...' };
    onItemUpdate?.(item.id, results[idx]!);

    try {
      const fd = new FormData();
      fd.append('businessId', businessId);
      fd.append('category', item.category);
      fd.append('file', item.fileRef!);
      fd.append('title', item.name.replace(/\.[^.]+$/, ''));
      if (item.category === 'logo') fd.append('confirmReplace', String(confirmReplaceLogo));
      if (item.category === 'cover') fd.append('confirmReplace', String(confirmReplaceCover));

      const res = await actionFn(fd);
      if (res.success && res.status === 'imported') {
        if (dedupKey) seenHashesInBatch.add(dedupKey);
        updatedCats.add(item.category);
        results[idx] = {
          ...results[idx]!,
          status: 'completed',
          url: res.url,
          message: res.message || 'Importado com sucesso.',
        };
      } else if (res.status === 'skipped') {
        if (res.deduplicated && dedupKey) seenHashesInBatch.add(dedupKey);
        results[idx] = {
          ...results[idx]!,
          status: 'skipped',
          deduplicated: res.deduplicated,
          message: res.message || 'Ignorado.',
        };
      } else {
        results[idx] = {
          ...results[idx]!,
          status: 'failed',
          message: res.message || 'Falha ao importar arquivo.',
        };
      }
    } catch (err) {
      results[idx] = {
        ...results[idx]!,
        status: 'indeterminate',
        message:
          err instanceof Error
            ? `Resultado indeterminado (verifique o Prontuário antes de repetir): ${err.message}`
            : 'Resultado indeterminado por falha de comunicação.',
      };
    }

    onItemUpdate?.(item.id, results[idx]!);
  }

  const summary: ImportExecutionSummary = {
    totalSelected: results.length,
    completedCount: results.filter((r) => r.status === 'completed').length,
    importedCount: results.filter((r) => r.status === 'completed').length,
    skippedCount: results.filter((r) => r.status === 'skipped').length,
    duplicatesCount: results.filter((r) => r.deduplicated).length,
    failedCount: results.filter((r) => r.status === 'failed').length,
    indeterminateCount: results.filter((r) => r.status === 'indeterminate').length,
    cancelledCount: results.filter((r) => r.status === 'cancelled').length,
    updatedCategories: Array.from(updatedCats),
  };

  return { results, summary };
}

