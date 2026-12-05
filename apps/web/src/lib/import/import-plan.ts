import {
  classifySubfolderContext,
  isIgnoredSystemOrTemplateFile,
  parseOrderedSubfolderTitle,
} from './folder-classifier';
import { validateClassifiedFile } from './file-validator';
import { evaluateCoverCompatibility, readImageMetadataAndPreview } from './image-metadata';
import { computeFileSha256, markContentDuplicates } from './duplicate-detector';
import { scanLocalFolderFiles } from './local-folder-scanner';
import type {
  BenefitProposal,
  CategoryQuotaInfo,
  ClassifiedFileItem,
  ExistingBusinessContext,
  ImportAnalysisState,
  ImportAnalysisSummary,
  ImportCategory,
  LocalImportPlan,
  LocalImportPlanItem,
  ServiceProposal,
} from './smart-import-types';

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      if (signal?.aborted) return;
      const idx = cursor++;
      await worker(items[idx]!, idx);
    }
  });
  await Promise.all(runners);
}

export function revokePreviewUrls(items: ClassifiedFileItem[]): void {
  if (typeof URL.revokeObjectURL !== 'function') return;
  for (const item of items) {
    if (item.previewUrl) {
      try {
        URL.revokeObjectURL(item.previewUrl);
      } catch {
        // ignore
      }
    }
  }
}

export function computeQuotasSummary(
  items: ClassifiedFileItem[],
  services: ServiceProposal[],
  benefits: BenefitProposal[],
  existing?: ExistingBusinessContext,
): CategoryQuotaInfo[] {
  const gallerySelected = items.filter((i) => i.category === 'gallery' && i.selected && i.validationStatus !== 'incompatible').length;
  const certsSelected = items.filter((i) => i.category === 'certifications' && i.selected && i.validationStatus !== 'incompatible').length;
  const servicesSelected = services.filter((s) => s.selected).length;
  const benefitsSelected = benefits.filter((b) => b.selected).length;

  const buildRow = (
    category: CategoryQuotaInfo['category'],
    label: string,
    limit: number | undefined,
    existingCount: number,
    selectedCount: number,
    allowedInPlan = true,
  ): CategoryQuotaInfo => {
    const hasLimit = typeof limit === 'number';
    const availableCount = hasLimit ? Math.max(0, limit - existingCount) : null;
    const exceededBy = hasLimit ? Math.max(0, selectedCount - (availableCount ?? 0)) : 0;
    return {
      category,
      label,
      limit: hasLimit ? limit : null,
      existingCount,
      selectedCount,
      availableCount,
      exceededBy,
      allowedInPlan,
    };
  };

  return [
    buildRow('gallery', 'Galeria', existing?.galleryLimit, existing?.galleryCount ?? 0, gallerySelected, true),
    buildRow('services', 'Serviços', existing?.servicesLimit, existing?.servicesCount ?? 0, servicesSelected, true),
    buildRow(
      'benefits',
      'Benefícios',
      existing?.benefitsLimit,
      existing?.benefitsCount ?? 0,
      benefitsSelected,
      typeof existing?.benefitsLimit === 'number' ? existing.benefitsLimit > 0 : true,
    ),
    buildRow(
      'certifications',
      'Certificações',
      existing?.certificationsLimit ?? (existing?.certificationsEnabled ? 3 : undefined),
      existing?.certificationsCount ?? 0,
      certsSelected,
      existing?.certificationsEnabled ?? true,
    ),
  ];
}

export function recomputeAnalysisSummary(
  rootFolderName: string,
  items: ClassifiedFileItem[],
  services: ServiceProposal[],
  benefits: BenefitProposal[],
  quotas: CategoryQuotaInfo[],
  ignoredSystemFilesCount: number,
): ImportAnalysisSummary {
  const categoriesSet = new Set<ImportCategory>();
  let validFilesCount = 0;
  let selectedFilesCount = 0;
  let duplicatesCount = 0;
  let incompatibleCount = 0;
  let unclassifiedCount = 0;

  for (const item of items) {
    categoriesSet.add(item.category);
    if (item.validationStatus === 'incompatible') incompatibleCount += 1;
    else validFilesCount += 1;
    if (item.selected) selectedFilesCount += 1;
    if (item.duplicateWithinCategory) duplicatesCount += 1;
    if (item.category === 'unclassified') unclassifiedCount += 1;
  }

  const pendingItems: string[] = [];
  for (const svc of services) {
    if (svc.selected && svc.pendingFields.length > 0) {
      pendingItems.push(`Serviço "${svc.title}": ${svc.pendingFields.join(', ')}`);
    }
  }
  for (const ben of benefits) {
    if (ben.selected && ben.pendingFields.length > 0) {
      pendingItems.push(`Benefício "${ben.title}": ${ben.pendingFields.join(', ')}`);
    }
  }

  const quotaAlerts: string[] = [];
  for (const q of quotas) {
    if (!q.allowedInPlan && q.selectedCount > 0) {
      quotaAlerts.push(`${q.label}: não disponível no plano atual do anunciante.`);
    } else if (q.exceededBy > 0) {
      quotaAlerts.push(`${q.label}: seleção excede a cota disponível em ${q.exceededBy} item(ns).`);
    }
  }

  return {
    rootFolderName,
    totalFilesFound: items.length,
    validFilesCount,
    selectedFilesCount,
    duplicatesCount,
    incompatibleCount,
    unclassifiedCount,
    categoriesDetected: Array.from(categoriesSet),
    pendingItems,
    quotaAlerts,
    ignoredSystemFilesCount,
  };
}

export async function analyzeImportFolder(
  inputFiles: FileList | File[] | null | undefined,
  existingContext?: ExistingBusinessContext,
  options?: { signal?: AbortSignal },
): Promise<ImportAnalysisState> {
  const scan = scanLocalFolderFiles(inputFiles);
  if (scan.blockedReason) {
    return {
      rootFolderName: scan.rootFolderName,
      items: [],
      services: [],
      benefits: [],
      quotas: [],
      summary: {
        rootFolderName: scan.rootFolderName,
        totalFilesFound: scan.totalFiles,
        validFilesCount: 0,
        selectedFilesCount: 0,
        duplicatesCount: 0,
        incompatibleCount: 0,
        unclassifiedCount: 0,
        categoriesDetected: [],
        pendingItems: [],
        quotaAlerts: [],
        ignoredSystemFilesCount: 0,
      },
      keepExistingLogo: Boolean(existingContext?.hasLogo),
      keepExistingCover: Boolean(existingContext?.hasCover),
      blockedReason: scan.blockedReason,
    };
  }

  const fileList = inputFiles ? Array.from(inputFiles) : [];
  const fileByIndex = new Map<number, File>();
  fileList.forEach((f, idx) => fileByIndex.set(idx, f));

  let ignoredSystemFilesCount = 0;
  const activeScanned = scan.files.filter((sf) => {
    if (isIgnoredSystemOrTemplateFile(sf.name)) {
      ignoredSystemFilesCount += 1;
      return false;
    }
    return true;
  });

  // Ordenação determinística por caminho relativo
  activeScanned.sort((a, b) => a.relativePath.localeCompare(b.relativePath, 'pt-BR'));

  const items: Array<ClassifiedFileItem | undefined> = new Array<ClassifiedFileItem | undefined>(
    activeScanned.length,
  );
  const serviceFoldersMap = new Map<string, string>();
  const benefitFoldersMap = new Map<string, string>();

  await runWithConcurrency(
    activeScanned,
    4,
    async (sf, idx) => {
      const originalIndex = Number(sf.id.split('-')[0]);
      const file = fileByIndex.get(originalIndex)!;
      const cls = classifySubfolderContext(sf.subfolderPath);

      if (cls.serviceGroupKey && cls.serviceFolderName) {
        serviceFoldersMap.set(cls.serviceGroupKey, cls.serviceFolderName);
      }
      if (cls.benefitGroupKey && cls.benefitFolderName) {
        benefitFoldersMap.set(cls.benefitGroupKey, cls.benefitFolderName);
      }

      const validation = await validateClassifiedFile(
        file,
        sf.extension,
        sf.mimeType,
        cls.category,
      );

      let finalCategory: ImportCategory =
        validation.status === 'incompatible' ? 'incompatible' : cls.category;
      const messages = [...validation.messages];

      let dimensions;
      let previewUrl;
      let sha256;

      if (validation.status !== 'incompatible' && validation.detectedFormat) {
        const meta = await readImageMetadataAndPreview(file, options?.signal);
        dimensions = meta.dimensions;
        previewUrl = meta.previewUrl;
        if (meta.error) {
          finalCategory = 'incompatible';
          messages.push(meta.error);
        } else if (finalCategory === 'cover') {
          messages.push(...evaluateCoverCompatibility(dimensions));
        }
      }

      if (validation.status !== 'incompatible') {
        sha256 = await computeFileSha256(file, options?.signal);
      }

      items[idx] = {
        id: sf.id,
        name: sf.name,
        relativePath: sf.relativePath,
        subfolderPath: sf.subfolderPath,
        extension: sf.extension,
        mimeType: sf.mimeType,
        sizeBytes: sf.sizeBytes,
        category: finalCategory,
        serviceGroupKey: cls.serviceGroupKey,
        benefitGroupKey: cls.benefitGroupKey,
        validationStatus: finalCategory === 'incompatible' ? 'incompatible' : messages.length > 0 ? 'warning' : validation.status,
        validationMessages: messages,
        sha256,
        dimensions,
        previewUrl,
        extractedText: validation.extractedText,
        extractedUrls: validation.extractedUrls,
        selected: finalCategory !== 'incompatible' && finalCategory !== 'unclassified' && finalCategory !== 'data',
        order: idx + 1,
        fileRef: file,
      };
    },
    options?.signal,
  );

  const completedItems = items.filter((item): item is ClassifiedFileItem => Boolean(item));
  if (options?.signal?.aborted) {
    revokePreviewUrls(completedItems);
    throw new Error('ANALISE_CANCELADA');
  }

  let processedItems = markContentDuplicates(completedItems);

  // Regra de seleção de Logomarca: se houver múltiplas válidas ou já existir logo, não escolhe arbitrariamente
  const validLogos = processedItems.filter((i) => i.category === 'logo' && i.validationStatus !== 'incompatible');
  if (validLogos.length > 1 || (validLogos.length >= 1 && existingContext?.hasLogo)) {
    processedItems = processedItems.map((i) =>
      i.category === 'logo' ? { ...i, selected: false } : i,
    );
  }

  // Regra de seleção de Capa: se houver múltiplas ou já existir capa, requer escolha explícita
  const validCovers = processedItems.filter((i) => i.category === 'cover' && i.validationStatus !== 'incompatible');
  if (validCovers.length > 1 || (validCovers.length >= 1 && existingContext?.hasCover)) {
    processedItems = processedItems.map((i) =>
      i.category === 'cover' ? { ...i, selected: false } : i,
    );
  }

  // Agrupamento de Serviços por subpasta
  const services: ServiceProposal[] = [];
  let svcIndex = 1;
  for (const [key, folderName] of serviceFoldersMap.entries()) {
    const parsed = parseOrderedSubfolderTitle(folderName, svcIndex++);
    const groupItems = processedItems.filter((i) => i.serviceGroupKey === key && i.category === 'services');
    const images = groupItems.filter((i) => i.validationStatus !== 'incompatible' && !i.extractedText);
    const textFiles = groupItems.filter((i) => Boolean(i.extractedText));
    const selectedImageId = images[0]?.id ?? null;
    const selectedTextFileId = textFiles.length === 1 ? textFiles[0]!.id : null;
    const description = selectedTextFileId ? textFiles[0]!.extractedText || '' : '';
    const pendingFields: string[] = [];
    if (!parsed.title) pendingFields.push('Título obrigatório');
    if (textFiles.length > 1) pendingFields.push('Escolher arquivo de descrição');
    if (!description) pendingFields.push('Descrição (opcional/revisar)');
    services.push({
      key,
      folderName,
      suggestedTitle: parsed.title,
      suggestedOrder: parsed.order,
      title: parsed.title,
      description,
      images,
      selectedImageId,
      textFiles,
      selectedTextFileId,
      pendingFields,
      selected: images.length > 0 || Boolean(parsed.title),
    });
  }
  services.sort((a, b) => a.suggestedOrder - b.suggestedOrder || a.title.localeCompare(b.title, 'pt-BR'));

  // Agrupamento de Benefícios por subpasta
  const benefits: BenefitProposal[] = [];
  let benIndex = 1;
  for (const [key, folderName] of benefitFoldersMap.entries()) {
    const parsed = parseOrderedSubfolderTitle(folderName, benIndex++);
    const groupItems = processedItems.filter((i) => i.benefitGroupKey === key && i.category === 'benefits');
    const images = groupItems.filter((i) => i.validationStatus !== 'incompatible' && !i.extractedText);
    const textFiles = groupItems.filter((i) => Boolean(i.extractedText));
    const selectedImageId = images[0]?.id ?? null;
    const selectedTextFileId = textFiles.length === 1 ? textFiles[0]!.id : null;
    const description = selectedTextFileId ? textFiles[0]!.extractedText || '' : '';
    const pendingFields = ['Regras/desconto exigem preenchimento manual'];
    if (!description) pendingFields.push('Descrição pendente');
    benefits.push({
      key,
      folderName,
      suggestedTitle: parsed.title,
      suggestedOrder: parsed.order,
      title: parsed.title,
      description,
      images,
      selectedImageId,
      textFiles,
      selectedTextFileId,
      pendingFields,
      selected: false, // não publica/seleciona automaticamente com pendências obrigatórias
    });
  }
  benefits.sort((a, b) => a.suggestedOrder - b.suggestedOrder || a.title.localeCompare(b.title, 'pt-BR'));

  const quotas = computeQuotasSummary(processedItems, services, benefits, existingContext);
  const summary = recomputeAnalysisSummary(
    scan.rootFolderName,
    processedItems,
    services,
    benefits,
    quotas,
    ignoredSystemFilesCount,
  );

  return {
    rootFolderName: scan.rootFolderName,
    items: processedItems,
    services,
    benefits,
    quotas,
    summary,
    keepExistingLogo: Boolean(existingContext?.hasLogo),
    keepExistingCover: Boolean(existingContext?.hasCover),
  };
}

export function buildLocalImportPlan(
  state: ImportAnalysisState,
  businessId: string,
  existingContext?: ExistingBusinessContext,
): LocalImportPlan {
  const planItems: LocalImportPlanItem[] = [];

  for (const item of state.items) {
    if (!item.selected || item.validationStatus === 'incompatible') continue;
    if (item.category === 'services' || item.category === 'benefits') continue;

    let operation: LocalImportPlanItem['operation'] = 'create';
    if (item.category === 'logo' && existingContext?.hasLogo && !state.keepExistingLogo) {
      operation = 'replace';
    } else if (item.category === 'cover' && existingContext?.hasCover && !state.keepExistingCover) {
      operation = 'replace';
    }

    planItems.push({
      localId: item.id,
      category: item.category,
      originalName: item.name,
      relativePath: item.relativePath,
      sha256: item.sha256,
      sizeBytes: item.sizeBytes,
      mimeType: item.mimeType,
      dimensions: item.dimensions,
      proposedOrder: item.order,
      operation,
      url: item.extractedUrls?.[0],
      validationStatus: item.validationStatus,
      pendingReasons: item.validationMessages,
    });
  }

  for (const svc of state.services) {
    if (!svc.selected) continue;
    const chosenImg = svc.images.find((i) => i.id === svc.selectedImageId) ?? svc.images[0];
    planItems.push({
      localId: svc.key,
      category: 'services',
      originalName: chosenImg?.name || svc.folderName,
      relativePath: chosenImg?.relativePath || `Serviços/${svc.folderName}`,
      sha256: chosenImg?.sha256,
      sizeBytes: chosenImg?.sizeBytes ?? 0,
      mimeType: chosenImg?.mimeType || 'text/plain',
      dimensions: chosenImg?.dimensions,
      proposedOrder: svc.suggestedOrder,
      operation: 'create',
      title: svc.title,
      description: svc.description,
      validationStatus: svc.pendingFields.length > 0 ? 'warning' : 'valid',
      pendingReasons: svc.pendingFields,
    });
  }

  for (const ben of state.benefits) {
    if (!ben.selected) continue;
    const chosenImg = ben.images.find((i) => i.id === ben.selectedImageId) ?? ben.images[0];
    planItems.push({
      localId: ben.key,
      category: 'benefits',
      originalName: chosenImg?.name || ben.folderName,
      relativePath: chosenImg?.relativePath || `Benefícios/${ben.folderName}`,
      sha256: chosenImg?.sha256,
      sizeBytes: chosenImg?.sizeBytes ?? 0,
      mimeType: chosenImg?.mimeType || 'text/plain',
      dimensions: chosenImg?.dimensions,
      proposedOrder: ben.suggestedOrder,
      operation: 'create',
      title: ben.title,
      description: ben.description,
      validationStatus: 'warning',
      pendingReasons: ben.pendingFields,
    });
  }

  return {
    businessId,
    generatedAtIso: new Date().toISOString(),
    mode: 'complementary',
    items: planItems,
    summary: state.summary,
  };
}

