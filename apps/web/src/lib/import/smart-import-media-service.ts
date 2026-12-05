import {
  manageAdminMediaAction,
  uploadAdminBusinessAssetAction,
  uploadAdminBusinessCertificationAction,
} from '@/lib/admin/admin-businesses-service';
import {
  buildContentOperationKey,
  claimSmartImportOperation,
  cleanupNewlyUploadedStorageObject,
  finishSmartImportOperation,
} from './smart-import-idempotency';
import {
  validateUploadedImageOnServer,
  verifySmartImportBusinessContext,
} from './smart-import-server-validation';
import type { ImportCategory } from './smart-import-types';

export interface ImportMediaItemResponse {
  success: boolean;
  status: 'imported' | 'skipped' | 'failed';
  category: ImportCategory;
  sha256?: string;
  url?: string;
  deduplicated?: boolean;
  message?: string;
}

const SUPPORTED_MEDIA_CATEGORIES = new Set<ImportCategory>([
  'logo',
  'cover',
  'gallery',
  'certifications',
]);

function readFormString(formData: FormData, key: string, fallback = ''): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value.trim() : fallback;
}

export async function importSingleMediaItem(
  formData: FormData,
): Promise<ImportMediaItemResponse> {
  const businessId = readFormString(formData, 'businessId');
  const category = readFormString(formData, 'category') as ImportCategory;
  const confirmReplace = readFormString(formData, 'confirmReplace', 'false') === 'true';
  const title = readFormString(formData, 'title');
  const zoomRaw = readFormString(formData, 'zoom', '100');
  const file = formData.get('file');

  if (!SUPPORTED_MEDIA_CATEGORIES.has(category)) {
    return {
      success: false,
      status: 'failed',
      category,
      message: 'Categoria não suportada nesta etapa de importação de mídias.',
    };
  }

  if (!(file instanceof File)) {
    return {
      success: false,
      status: 'failed',
      category,
      message: 'Arquivo de mídia obrigatório.',
    };
  }

  try {
    const ctx = await verifySmartImportBusinessContext(businessId);
    const { sha256 } = await validateUploadedImageOnServer(file, category);
    const opType: 'create' | 'replace' =
      (category === 'logo' || category === 'cover') && confirmReplace ? 'replace' : 'create';
    const idempotencyKey = buildContentOperationKey([
      ctx.tenantId,
      ctx.businessId,
      category,
      opType,
      sha256,
    ]);

    const claim = await claimSmartImportOperation({
      tenantId: ctx.tenantId,
      businessId: ctx.businessId,
      idempotencyKey,
      category,
      operationType: opType,
      contentSha256: sha256,
    });
    if (claim.state === 'already_imported') {
      return {
        success: true,
        status: 'skipped',
        category,
        sha256,
        url: claim.resultUrl ?? undefined,
        deduplicated: true,
        message: claim.message,
      };
    }
    if (claim.state === 'in_flight') {
      return {
        success: false,
        status: 'skipped',
        category,
        sha256,
        message: claim.message,
      };
    }
    const operationId = claim.state === 'claimed' ? claim.operationId : null;

    if (category === 'logo') {
      if (ctx.hasLogo && !confirmReplace) {
        await finishSmartImportOperation(operationId, {
          status: 'skipped',
          message: 'Logomarca atual preservada (substituição não autorizada).',
        });
        return {
          success: true,
          status: 'skipped',
          category,
          sha256,
          message: 'Logomarca atual preservada (substituição não autorizada).',
        };
      }
      const uploadFd = new FormData();
      uploadFd.append('businessId', ctx.businessId);
      uploadFd.append('assetType', 'logo');
      uploadFd.append('file', file);
      const upRes = await uploadAdminBusinessAssetAction(uploadFd);
      if (!upRes.success || !upRes.url) {
        await finishSmartImportOperation(operationId, {
          status: 'failed',
          message: upRes.error || 'Falha no upload da logomarca.',
        });
        return {
          success: false,
          status: 'failed',
          category,
          sha256,
          message: upRes.error || 'Falha no upload da logomarca.',
        };
      }
      const saveRes = await manageAdminMediaAction(ctx.businessId, 'update_logo', {
        url: upRes.url,
      });
      if (!saveRes.success) {
        const cleanup = await cleanupNewlyUploadedStorageObject(upRes.url);
        const msg = cleanup.cleaned
          ? `${saveRes.error || 'Falha ao vincular logomarca.'} (Objeto temporário removido do Storage.)`
          : `${saveRes.error || 'Falha ao vincular logomarca.'} (Atenção: limpeza compensatória pendente: ${cleanup.error || 'verificar Storage'})`;
        await finishSmartImportOperation(operationId, {
          status: cleanup.cleaned ? 'failed' : 'indeterminate',
          message: msg,
        });
        return {
          success: false,
          status: 'failed',
          category,
          sha256,
          message: msg,
        };
      }
      const okMsg = ctx.hasLogo ? 'Logomarca substituída com sucesso.' : 'Logomarca importada com sucesso.';
      await finishSmartImportOperation(operationId, {
        status: 'imported',
        resultUrl: upRes.url,
        message: okMsg,
      });
      return {
        success: true,
        status: 'imported',
        category,
        sha256,
        url: upRes.url,
        message: okMsg,
      };
    }

    if (category === 'cover') {
      if (ctx.hasCover && !confirmReplace) {
        await finishSmartImportOperation(operationId, {
          status: 'skipped',
          message: 'Capa atual preservada (substituição não autorizada).',
        });
        return {
          success: true,
          status: 'skipped',
          category,
          sha256,
          message: 'Capa atual preservada (substituição não autorizada).',
        };
      }
      const uploadFd = new FormData();
      uploadFd.append('businessId', ctx.businessId);
      uploadFd.append('assetType', 'cover');
      uploadFd.append('file', file);
      const upRes = await uploadAdminBusinessAssetAction(uploadFd);
      if (!upRes.success || !upRes.url) {
        await finishSmartImportOperation(operationId, {
          status: 'failed',
          message: upRes.error || 'Falha no upload da capa.',
        });
        return {
          success: false,
          status: 'failed',
          category,
          sha256,
          message: upRes.error || 'Falha no upload da capa.',
        };
      }
      const saveRes = await manageAdminMediaAction(ctx.businessId, 'update_cover', {
        url: upRes.url,
      });
      if (!saveRes.success) {
        const cleanup = await cleanupNewlyUploadedStorageObject(upRes.url);
        const msg = cleanup.cleaned
          ? `${saveRes.error || 'Falha ao vincular capa.'} (Objeto temporário removido do Storage.)`
          : `${saveRes.error || 'Falha ao vincular capa.'} (Atenção: limpeza compensatória pendente: ${cleanup.error || 'verificar Storage'})`;
        await finishSmartImportOperation(operationId, {
          status: cleanup.cleaned ? 'failed' : 'indeterminate',
          message: msg,
        });
        return {
          success: false,
          status: 'failed',
          category,
          sha256,
          message: msg,
        };
      }
      const okMsg = ctx.hasCover ? 'Capa substituída com sucesso.' : 'Capa importada com sucesso.';
      await finishSmartImportOperation(operationId, {
        status: 'imported',
        resultUrl: upRes.url,
        message: okMsg,
      });
      return {
        success: true,
        status: 'imported',
        category,
        sha256,
        url: upRes.url,
        message: okMsg,
      };
    }

    if (category === 'gallery') {
      if (ctx.galleryCount >= ctx.galleryLimit) {
        const qMsg = `Cota da galeria atingida no servidor (${ctx.galleryCount}/${ctx.galleryLimit}).`;
        await finishSmartImportOperation(operationId, { status: 'skipped', message: qMsg });
        return {
          success: false,
          status: 'skipped',
          category,
          sha256,
          message: qMsg,
        };
      }
      const uploadFd = new FormData();
      uploadFd.append('businessId', ctx.businessId);
      uploadFd.append('assetType', 'gallery');
      uploadFd.append('title', title || file.name.replace(/\.[^.]+$/, ''));
      uploadFd.append('file', file);
      const upRes = await uploadAdminBusinessAssetAction(uploadFd);
      if (!upRes.success || !upRes.url) {
        await finishSmartImportOperation(operationId, {
          status: 'failed',
          message: upRes.error || 'Falha ao importar imagem da galeria.',
        });
        return {
          success: false,
          status: 'failed',
          category,
          sha256,
          message: upRes.error || 'Falha ao importar imagem da galeria.',
        };
      }
      await finishSmartImportOperation(operationId, {
        status: 'imported',
        resultUrl: upRes.url,
        message: 'Imagem adicionada à galeria.',
      });
      return {
        success: true,
        status: 'imported',
        category,
        sha256,
        url: upRes.url,
        message: 'Imagem adicionada à galeria.',
      };
    }

    // certifications
    if (!ctx.certificationsAllowed) {
      const cMsg = 'Certificações de mercado estão disponíveis apenas no Plano Acácia.';
      await finishSmartImportOperation(operationId, { status: 'skipped', message: cMsg });
      return {
        success: false,
        status: 'skipped',
        category,
        sha256,
        message: cMsg,
      };
    }

    const certFd = new FormData();
    certFd.append('businessId', ctx.businessId);
    certFd.append('file', file);
    certFd.append('zoom', zoomRaw);
    const certRes = await uploadAdminBusinessCertificationAction(certFd);
    if (!certRes.success) {
      await finishSmartImportOperation(operationId, {
        status: 'failed',
        message: certRes.error || 'Falha ao importar certificação.',
      });
      return {
        success: false,
        status: 'failed',
        category,
        sha256,
        message: certRes.error || 'Falha ao importar certificação.',
      };
    }
    const certMsg = certRes.deduplicated
      ? 'Certificação já cadastrada (mantida sem duplicidade).'
      : 'Certificação importada com sucesso.';
    await finishSmartImportOperation(operationId, {
      status: certRes.deduplicated ? 'skipped' : 'imported',
      resultUrl: certRes.item?.url ?? null,
      message: certMsg,
    });
    return {
      success: true,
      status: certRes.deduplicated ? 'skipped' : 'imported',
      category,
      sha256,
      url: certRes.item?.url,
      deduplicated: certRes.deduplicated,
      message: certMsg,
    };
  } catch (error) {
    return {
      success: false,
      status: 'failed',
      category,
      message: error instanceof Error ? error.message : 'Erro inesperado ao importar mídia.',
    };
  }
}

