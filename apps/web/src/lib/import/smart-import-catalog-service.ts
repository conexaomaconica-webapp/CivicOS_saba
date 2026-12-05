import {
  manageAdminBenefitAction,
  manageAdminServiceAction,
  uploadAdminServiceImageAction,
} from '@/lib/admin/admin-businesses-service';
import { normalizeFolderToken } from './folder-classifier';
import {
  buildContentOperationKey,
  claimSmartImportOperation,
  cleanupNewlyUploadedStorageObject,
  finishSmartImportOperation,
} from './smart-import-idempotency';
import {
  getSmartImportAdminClient,
  validateUploadedImageOnServer,
  verifySmartImportBusinessContext,
} from './smart-import-server-validation';
import type { ImportMediaItemResponse } from './smart-import-media-service';

function readStr(fd: FormData, key: string, fallback = ''): string {
  const val = fd.get(key);
  return typeof val === 'string' ? val.trim() : fallback;
}

interface ExistingCatalogRow {
  id: string;
  name?: string | null;
  title?: string | null;
}

interface UntypedCatalogQuery {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        eq: (col2: string, val2: string) => Promise<{ data?: ExistingCatalogRow[] | null }>;
      };
    };
  };
}

export async function importSingleServiceItem(
  formData: FormData,
): Promise<ImportMediaItemResponse> {
  const businessId = readStr(formData, 'businessId');
  const title = readStr(formData, 'title');
  const description = readStr(formData, 'description');
  const file = formData.get('file');

  if (title.length < 2) {
    return {
      success: false,
      status: 'failed',
      category: 'services',
      message: 'Título do serviço obrigatório (mínimo 2 caracteres).',
    };
  }

  try {
    const ctx = await verifySmartImportBusinessContext(businessId);
    if (ctx.servicesCount >= ctx.servicesLimit) {
      return {
        success: false,
        status: 'skipped',
        category: 'services',
        message: `Cota de serviços atingida (${ctx.servicesCount}/${ctx.servicesLimit}).`,
      };
    }

    const opKey = buildContentOperationKey([
      ctx.tenantId,
      ctx.businessId,
      'services',
      normalizeFolderToken(title),
      description,
    ]);
    const claim = await claimSmartImportOperation({
      tenantId: ctx.tenantId,
      businessId: ctx.businessId,
      idempotencyKey: opKey,
      category: 'services',
      operationType: 'create',
    });
    if (claim.state === 'already_imported') {
      return {
        success: true,
        status: 'skipped',
        category: 'services',
        url: claim.resultUrl ?? undefined,
        deduplicated: true,
        message: claim.message,
      };
    }
    if (claim.state === 'in_flight') {
      return {
        success: false,
        status: 'skipped',
        category: 'services',
        message: claim.message,
      };
    }
    const operationId = claim.state === 'claimed' ? claim.operationId : null;

    const db = getSmartImportAdminClient() as unknown as UntypedCatalogQuery;
    const { data: existingRows } = await db
      .from('business_services')
      .select('id, name')
      .eq('tenant_id', ctx.tenantId)
      .eq('business_id', ctx.businessId);

    const targetNorm = normalizeFolderToken(title);
    const duplicate = (existingRows || []).some(
      (r) => normalizeFolderToken(r.name || r.title || '') === targetNorm,
    );
    if (duplicate) {
      const dupMsg = `Serviço "${title}" já cadastrado (mantido sem duplicidade).`;
      await finishSmartImportOperation(operationId, { status: 'skipped', message: dupMsg });
      return {
        success: true,
        status: 'skipped',
        category: 'services',
        deduplicated: true,
        message: dupMsg,
      };
    }

    let imageUrl: string | undefined;
    if (file instanceof File && file.size > 0) {
      await validateUploadedImageOnServer(file, 'services');
      const imgFd = new FormData();
      imgFd.append('businessId', ctx.businessId);
      imgFd.append('file', file);
      const upRes = await uploadAdminServiceImageAction(imgFd);
      if (!upRes.success || !upRes.url) {
        await finishSmartImportOperation(operationId, {
          status: 'failed',
          message: upRes.error || 'Falha no upload da imagem do serviço.',
        });
        return {
          success: false,
          status: 'failed',
          category: 'services',
          message: upRes.error || 'Falha no upload da imagem do serviço.',
        };
      }
      imageUrl = upRes.url;
    }

    const createRes = await manageAdminServiceAction(ctx.businessId, 'create', {
      name: title,
      description: description || undefined,
      image_url: imageUrl,
      is_active: true,
    });

    if (!createRes.success) {
      if (imageUrl) {
        await cleanupNewlyUploadedStorageObject(imageUrl);
      }
      await finishSmartImportOperation(operationId, {
        status: 'failed',
        message: createRes.error || 'Falha ao cadastrar serviço.',
      });
      return {
        success: false,
        status: 'failed',
        category: 'services',
        message: createRes.error || 'Falha ao cadastrar serviço.',
      };
    }

    const okMsg = `Serviço "${title}" cadastrado com sucesso.`;
    await finishSmartImportOperation(operationId, {
      status: 'imported',
      resultUrl: imageUrl ?? null,
      message: okMsg,
    });
    return {
      success: true,
      status: 'imported',
      category: 'services',
      url: imageUrl,
      message: okMsg,
    };
  } catch (err) {
    return {
      success: false,
      status: 'failed',
      category: 'services',
      message: err instanceof Error ? err.message : 'Erro inesperado ao importar serviço.',
    };
  }
}

export async function importSingleBenefitItem(
  formData: FormData,
): Promise<ImportMediaItemResponse> {
  const businessId = readStr(formData, 'businessId');
  const title = readStr(formData, 'title');
  const description = readStr(formData, 'description');
  const discountRaw = Number(readStr(formData, 'discountPercentage', '0'));
  const discountPercentage =
    Number.isFinite(discountRaw) && discountRaw > 0 ? Math.min(100, discountRaw) : null;
  const externalUrl = readStr(formData, 'externalUrl') || null;
  const publishNow = readStr(formData, 'isActive', 'false') === 'true';

  if (title.length < 2) {
    return {
      success: false,
      status: 'failed',
      category: 'benefits',
      message: 'Título do benefício obrigatório (mínimo 2 caracteres).',
    };
  }

  try {
    const ctx = await verifySmartImportBusinessContext(businessId);
    if (ctx.benefitsLimit <= 0) {
      return {
        success: false,
        status: 'skipped',
        category: 'benefits',
        message: 'O plano atual da empresa não inclui benefícios.',
      };
    }
    if (ctx.benefitsCount >= ctx.benefitsLimit) {
      return {
        success: false,
        status: 'skipped',
        category: 'benefits',
        message: `Cota de benefícios atingida (${ctx.benefitsCount}/${ctx.benefitsLimit}).`,
      };
    }

    const opKey = buildContentOperationKey([
      ctx.tenantId,
      ctx.businessId,
      'benefits',
      normalizeFolderToken(title),
      description,
      discountPercentage,
      externalUrl,
    ]);
    const claim = await claimSmartImportOperation({
      tenantId: ctx.tenantId,
      businessId: ctx.businessId,
      idempotencyKey: opKey,
      category: 'benefits',
      operationType: 'create',
    });
    if (claim.state === 'already_imported') {
      return {
        success: true,
        status: 'skipped',
        category: 'benefits',
        deduplicated: true,
        message: claim.message,
      };
    }
    if (claim.state === 'in_flight') {
      return {
        success: false,
        status: 'skipped',
        category: 'benefits',
        message: claim.message,
      };
    }
    const operationId = claim.state === 'claimed' ? claim.operationId : null;

    const db = getSmartImportAdminClient() as unknown as UntypedCatalogQuery;
    const { data: existingRows } = await db
      .from('business_benefits')
      .select('id, title')
      .eq('tenant_id', ctx.tenantId)
      .eq('business_id', ctx.businessId);

    const targetNorm = normalizeFolderToken(title);
    const duplicate = (existingRows || []).some(
      (r) => normalizeFolderToken(r.title || '') === targetNorm,
    );
    if (duplicate) {
      const dupMsg = `Benefício "${title}" já cadastrado (mantido sem duplicidade).`;
      await finishSmartImportOperation(operationId, { status: 'skipped', message: dupMsg });
      return {
        success: true,
        status: 'skipped',
        category: 'benefits',
        deduplicated: true,
        message: dupMsg,
      };
    }

    // IMP-9 §8: só publica com autorização explícita + condições/regras mínimas (>=10 chars) + desconto > 0 ou link válido
    const hasValidRules = description.trim().length >= 10;
    const hasOfferOrLink =
      (discountPercentage !== null && discountPercentage > 0) || Boolean(externalUrl);
    const canPublish = publishNow && hasValidRules && hasOfferOrLink;

    const createRes = await manageAdminBenefitAction(ctx.businessId, 'create', {
      title,
      description: description || undefined,
      discount_percentage: discountPercentage,
      external_url: externalUrl,
      is_active: canPublish,
    });

    if (!createRes.success) {
      await finishSmartImportOperation(operationId, {
        status: 'failed',
        message: createRes.error || 'Falha ao cadastrar benefício.',
      });
      return {
        success: false,
        status: 'failed',
        category: 'benefits',
        message: createRes.error || 'Falha ao cadastrar benefício.',
      };
    }

    const okMsg = canPublish
      ? `Benefício "${title}" cadastrado e publicado.`
      : `Benefício "${title}" cadastrado como rascunho para revisão final.`;
    await finishSmartImportOperation(operationId, { status: 'imported', message: okMsg });
    return {
      success: true,
      status: 'imported',
      category: 'benefits',
      message: okMsg,
    };
  } catch (err) {
    return {
      success: false,
      status: 'failed',
      category: 'benefits',
      message: err instanceof Error ? err.message : 'Erro inesperado ao importar benefício.',
    };
  }
}

