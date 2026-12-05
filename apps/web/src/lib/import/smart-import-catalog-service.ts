import {
  manageAdminBenefitAction,
  manageAdminServiceAction,
  uploadAdminServiceImageAction,
} from '@/lib/admin/admin-businesses-service';
import { normalizeFolderToken } from './folder-classifier';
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
      return {
        success: true,
        status: 'skipped',
        category: 'services',
        deduplicated: true,
        message: `Serviço "${title}" já cadastrado (mantido sem duplicidade).`,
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
      return {
        success: false,
        status: 'failed',
        category: 'services',
        message: createRes.error || 'Falha ao cadastrar serviço.',
      };
    }

    return {
      success: true,
      status: 'imported',
      category: 'services',
      url: imageUrl,
      message: `Serviço "${title}" cadastrado com sucesso.`,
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
      return {
        success: true,
        status: 'skipped',
        category: 'benefits',
        deduplicated: true,
        message: `Benefício "${title}" já cadastrado (mantido sem duplicidade).`,
      };
    }

    // Não publica automaticamente se não houver descrição nem desconto preenchido
    const canPublish = publishNow && (Boolean(description) || discountPercentage !== null);

    const createRes = await manageAdminBenefitAction(ctx.businessId, 'create', {
      title,
      description: description || undefined,
      discount_percentage: discountPercentage,
      external_url: externalUrl,
      is_active: canPublish,
    });

    if (!createRes.success) {
      return {
        success: false,
        status: 'failed',
        category: 'benefits',
        message: createRes.error || 'Falha ao cadastrar benefício.',
      };
    }

    return {
      success: true,
      status: 'imported',
      category: 'benefits',
      message: canPublish
        ? `Benefício "${title}" cadastrado e publicado.`
        : `Benefício "${title}" cadastrado como rascunho para revisão final.`,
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

