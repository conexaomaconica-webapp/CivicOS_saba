import type {
  BenefitProposal,
  ClassifiedFileItem,
  ImportCategory,
  ServiceProposal,
} from './smart-import-types';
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

import type { ImportBusinessDetailsResponse } from './smart-import-details-service';

export type ImportExecutorDetailsActionFn = (input: {
  businessId: string;
  fields: Record<string, unknown>;
}) => Promise<ImportBusinessDetailsResponse>;

export async function executeFullImportBatch(params: {
  businessId: string;
  items: ClassifiedFileItem[];
  services?: ServiceProposal[];
  benefits?: BenefitProposal[];
  detailsFields?: Record<string, string>;
  confirmReplaceLogo?: boolean;
  confirmReplaceCover?: boolean;
  mediaActionFn: ImportExecutorActionFn;
  serviceActionFn?: ImportExecutorActionFn;
  benefitActionFn?: ImportExecutorActionFn;
  detailsActionFn?: ImportExecutorDetailsActionFn;
  signal?: AbortSignal;
  onItemUpdate?: (itemId: string, state: ImportExecutionItemState) => void;
}): Promise<{ results: ImportExecutionItemState[]; summary: ImportExecutionSummary }> {
  const {
    businessId,
    items,
    services = [],
    benefits = [],
    detailsFields,
    confirmReplaceLogo = false,
    confirmReplaceCover = false,
    mediaActionFn,
    serviceActionFn,
    benefitActionFn,
    detailsActionFn,
    signal,
    onItemUpdate,
  } = params;

  const mediaBatch = await executeMediaImportBatch({
    businessId,
    items,
    confirmReplaceLogo,
    confirmReplaceCover,
    actionFn: mediaActionFn,
    signal,
    onItemUpdate,
  });

  const allResults: ImportExecutionItemState[] = [...mediaBatch.results];
  const updatedCats = new Set<ImportCategory>(mediaBatch.summary.updatedCategories);

  const selectedServices = services.filter((s) => s.selected);
  if (serviceActionFn && selectedServices.length > 0) {
    for (let idx = 0; idx < selectedServices.length; idx++) {
      const svc = selectedServices[idx]!;
      const localId = `service:${svc.key}`;
      if (signal?.aborted) {
        const cancelled: ImportExecutionItemState = {
          localId,
          name: svc.title || svc.folderName,
          relativePath: `Servicos/${svc.folderName}`,
          category: 'services',
          status: 'cancelled',
          message: 'Cancelado antes do envio.',
        };
        allResults.push(cancelled);
        onItemUpdate?.(localId, cancelled);
        continue;
      }

      onItemUpdate?.(localId, {
        localId,
        name: svc.title || svc.folderName,
        relativePath: `Servicos/${svc.folderName}`,
        category: 'services',
        status: 'registering',
        message: 'Cadastrando serviço no Prontuário...',
      });

      let state: ImportExecutionItemState;
      try {
        const fd = new FormData();
        fd.append('businessId', businessId);
        fd.append('title', svc.title.trim() || svc.suggestedTitle);
        fd.append('description', svc.description.trim());
        fd.append('displayOrder', String(svc.suggestedOrder || idx + 1));
        const selectedImg = svc.images.find((img) => img.id === svc.selectedImageId);
        if (selectedImg?.fileRef) {
          fd.append('file', selectedImg.fileRef);
        }
        const res = await serviceActionFn(fd);
        if (res.success && res.status === 'imported') {
          updatedCats.add('services');
          state = {
            localId,
            name: svc.title || svc.folderName,
            relativePath: `Servicos/${svc.folderName}`,
            category: 'services',
            status: 'completed',
            url: res.url,
            message: res.message || 'Serviço cadastrado com sucesso.',
          };
        } else if (res.status === 'skipped') {
          state = {
            localId,
            name: svc.title || svc.folderName,
            relativePath: `Servicos/${svc.folderName}`,
            category: 'services',
            status: 'skipped',
            deduplicated: res.deduplicated,
            message: res.message || 'Serviço ignorado.',
          };
        } else {
          state = {
            localId,
            name: svc.title || svc.folderName,
            relativePath: `Servicos/${svc.folderName}`,
            category: 'services',
            status: 'failed',
            message: res.message || 'Falha ao cadastrar serviço.',
          };
        }
      } catch (err) {
        state = {
          localId,
          name: svc.title || svc.folderName,
          relativePath: `Servicos/${svc.folderName}`,
          category: 'services',
          status: 'indeterminate',
          message:
            err instanceof Error
              ? `Resultado indeterminado ao cadastrar serviço: ${err.message}`
              : 'Resultado indeterminado ao cadastrar serviço.',
        };
      }
      allResults.push(state);
      onItemUpdate?.(localId, state);
    }
  }

  const selectedBenefits = benefits.filter((b) => b.selected);
  if (benefitActionFn && selectedBenefits.length > 0) {
    for (const ben of selectedBenefits) {
      const localId = `benefit:${ben.key}`;
      if (signal?.aborted) {
        const cancelled: ImportExecutionItemState = {
          localId,
          name: ben.title || ben.folderName,
          relativePath: `Beneficios/${ben.folderName}`,
          category: 'benefits',
          status: 'cancelled',
          message: 'Cancelado antes do envio.',
        };
        allResults.push(cancelled);
        onItemUpdate?.(localId, cancelled);
        continue;
      }

      onItemUpdate?.(localId, {
        localId,
        name: ben.title || ben.folderName,
        relativePath: `Beneficios/${ben.folderName}`,
        category: 'benefits',
        status: 'registering',
        message: 'Cadastrando benefício no Prontuário...',
      });

      let state: ImportExecutionItemState;
      try {
        const fd = new FormData();
        fd.append('businessId', businessId);
        fd.append('title', ben.title.trim() || ben.suggestedTitle);
        fd.append('description', ben.description.trim());
        if (typeof ben.discountPercentage === 'number' && ben.discountPercentage > 0) {
          fd.append('discountPercentage', String(ben.discountPercentage));
        }
        if (ben.externalUrl?.trim()) {
          fd.append('externalUrl', ben.externalUrl.trim());
        }
        fd.append('isActive', String(Boolean(ben.publishImmediately)));

        const res = await benefitActionFn(fd);
        if (res.success && res.status === 'imported') {
          updatedCats.add('benefits');
          state = {
            localId,
            name: ben.title || ben.folderName,
            relativePath: `Beneficios/${ben.folderName}`,
            category: 'benefits',
            status: 'completed',
            message: res.message || 'Benefício cadastrado com sucesso.',
          };
        } else if (res.status === 'skipped') {
          state = {
            localId,
            name: ben.title || ben.folderName,
            relativePath: `Beneficios/${ben.folderName}`,
            category: 'benefits',
            status: 'skipped',
            deduplicated: res.deduplicated,
            message: res.message || 'Benefício ignorado.',
          };
        } else {
          state = {
            localId,
            name: ben.title || ben.folderName,
            relativePath: `Beneficios/${ben.folderName}`,
            category: 'benefits',
            status: 'failed',
            message: res.message || 'Falha ao cadastrar benefício.',
          };
        }
      } catch (err) {
        state = {
          localId,
          name: ben.title || ben.folderName,
          relativePath: `Beneficios/${ben.folderName}`,
          category: 'benefits',
          status: 'indeterminate',
          message:
            err instanceof Error
              ? `Resultado indeterminado ao cadastrar benefício: ${err.message}`
              : 'Resultado indeterminado ao cadastrar benefício.',
        };
      }
      allResults.push(state);
      onItemUpdate?.(localId, state);
    }
  }

  const hasDetailsFields = detailsFields && Object.keys(detailsFields).length > 0;
  if (detailsActionFn && hasDetailsFields) {
    const localId = 'details:spreadsheet';
    if (signal?.aborted) {
      const cancelled: ImportExecutionItemState = {
        localId,
        name: 'Dados Cadastrais (Planilha)',
        relativePath: 'Dados/dados-anunciante.xlsx',
        category: 'data',
        status: 'cancelled',
        message: 'Cancelado antes do envio.',
      };
      allResults.push(cancelled);
      onItemUpdate?.(localId, cancelled);
    } else {
      onItemUpdate?.(localId, {
        localId,
        name: 'Dados Cadastrais (Planilha)',
        relativePath: 'Dados/dados-anunciante.xlsx',
        category: 'data',
        status: 'registering',
        message: 'Atualizando dados cadastrais no Prontuário...',
      });
      let state: ImportExecutionItemState;
      try {
        const res = await detailsActionFn({ businessId, fields: detailsFields });
        if (res.success && res.status === 'imported') {
          updatedCats.add('data');
          state = {
            localId,
            name: 'Dados Cadastrais (Planilha)',
            relativePath: 'Dados/dados-anunciante.xlsx',
            category: 'data',
            status: 'completed',
            message: res.message,
          };
        } else if (res.status === 'skipped') {
          state = {
            localId,
            name: 'Dados Cadastrais (Planilha)',
            relativePath: 'Dados/dados-anunciante.xlsx',
            category: 'data',
            status: 'skipped',
            message: res.message,
          };
        } else {
          state = {
            localId,
            name: 'Dados Cadastrais (Planilha)',
            relativePath: 'Dados/dados-anunciante.xlsx',
            category: 'data',
            status: 'failed',
            message: res.message,
          };
        }
      } catch (err) {
        state = {
          localId,
          name: 'Dados Cadastrais (Planilha)',
          relativePath: 'Dados/dados-anunciante.xlsx',
          category: 'data',
          status: 'indeterminate',
          message:
            err instanceof Error
              ? `Resultado indeterminado ao importar planilha: ${err.message}`
              : 'Resultado indeterminado ao importar planilha.',
        };
      }
      allResults.push(state);
      onItemUpdate?.(localId, state);
    }
  }

  const summary: ImportExecutionSummary = {
    totalSelected: allResults.length,
    completedCount: allResults.filter((r) => r.status === 'completed').length,
    importedCount: allResults.filter((r) => r.status === 'completed').length,
    skippedCount: allResults.filter((r) => r.status === 'skipped').length,
    duplicatesCount: allResults.filter((r) => r.deduplicated).length,
    failedCount: allResults.filter((r) => r.status === 'failed').length,
    indeterminateCount: allResults.filter((r) => r.status === 'indeterminate').length,
    cancelledCount: allResults.filter((r) => r.status === 'cancelled').length,
    updatedCategories: Array.from(updatedCats),
  };

  return { results: allResults, summary };
}

