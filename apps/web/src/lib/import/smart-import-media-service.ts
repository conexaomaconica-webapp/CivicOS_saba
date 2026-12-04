import {
  manageAdminMediaAction,
  uploadAdminBusinessAssetAction,
  uploadAdminBusinessCertificationAction,
} from '@/lib/admin/admin-businesses-service';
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

    if (category === 'logo') {
      if (ctx.hasLogo && !confirmReplace) {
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
        return {
          success: false,
          status: 'failed',
          category,
          sha256,
          message: saveRes.error || 'Upload concluído, mas falhou ao vincular a logomarca à empresa.',
        };
      }
      return {
        success: true,
        status: 'imported',
        category,
        sha256,
        url: upRes.url,
        message: ctx.hasLogo ? 'Logomarca substituída com sucesso.' : 'Logomarca importada com sucesso.',
      };
    }

    if (category === 'cover') {
      if (ctx.hasCover && !confirmReplace) {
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
        return {
          success: false,
          status: 'failed',
          category,
          sha256,
          message: saveRes.error || 'Upload concluído, mas falhou ao vincular a capa à empresa.',
        };
      }
      return {
        success: true,
        status: 'imported',
        category,
        sha256,
        url: upRes.url,
        message: ctx.hasCover ? 'Capa substituída com sucesso.' : 'Capa importada com sucesso.',
      };
    }

    if (category === 'gallery') {
      if (ctx.galleryCount >= ctx.galleryLimit) {
        return {
          success: false,
          status: 'skipped',
          category,
          sha256,
          message: `Cota da galeria atingida no servidor (${ctx.galleryCount}/${ctx.galleryLimit}).`,
        };
      }
      const uploadFd = new FormData();
      uploadFd.append('businessId', ctx.businessId);
      uploadFd.append('assetType', 'gallery');
      uploadFd.append('title', title || file.name.replace(/\.[^.]+$/, ''));
      uploadFd.append('file', file);
      const upRes = await uploadAdminBusinessAssetAction(uploadFd);
      if (!upRes.success || !upRes.url) {
        return {
          success: false,
          status: 'failed',
          category,
          sha256,
          message: upRes.error || 'Falha ao importar imagem da galeria.',
        };
      }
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
      return {
        success: false,
        status: 'skipped',
        category,
        sha256,
        message: 'Certificações de mercado estão disponíveis apenas no Plano Acácia.',
      };
    }

    const certFd = new FormData();
    certFd.append('businessId', ctx.businessId);
    certFd.append('file', file);
    certFd.append('zoom', zoomRaw);
    const certRes = await uploadAdminBusinessCertificationAction(certFd);
    if (!certRes.success) {
      return {
        success: false,
        status: 'failed',
        category,
        sha256,
        message: certRes.error || 'Falha ao importar certificação.',
      };
    }
    return {
      success: true,
      status: certRes.deduplicated ? 'skipped' : 'imported',
      category,
      sha256,
      url: certRes.item?.url,
      deduplicated: certRes.deduplicated,
      message: certRes.deduplicated
        ? 'Certificação já cadastrada (mantida sem duplicidade).'
        : 'Certificação importada com sucesso.',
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

