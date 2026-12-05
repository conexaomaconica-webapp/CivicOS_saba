import {
  getAdminBusinessSeoAction,
  updateAdminBusinessSeoAction,
} from '@/app/actions/admin-business-seo';
import { updateAdminBusinessDetailsAction } from '@/lib/admin/admin-businesses-service';
import { isAdvertiserSmartImportExcelEnabled } from './smart-import-config';
import {
  sanitizeBusinessDetailsPayload,
  type AllowedBusinessImportField,
} from './smart-import-excel';
import { verifySmartImportBusinessContext } from './smart-import-server-validation';

export interface ImportBusinessDetailsResponse {
  success: boolean;
  status: 'imported' | 'skipped' | 'failed';
  updatedFields: AllowedBusinessImportField[];
  partialSuccess?: boolean;
  message: string;
}

export async function importBusinessDetailsFromSheet(input: {
  businessId: string;
  fields: Record<string, unknown>;
}): Promise<ImportBusinessDetailsResponse> {
  if (!isAdvertiserSmartImportExcelEnabled()) {
    return {
      success: false,
      status: 'skipped',
      updatedFields: [],
      message: 'Importação de planilha cadastral desativada por feature flag (ADVERTISER_SMART_IMPORT_EXCEL_ENABLED).',
    };
  }

  try {
    const ctx = await verifySmartImportBusinessContext(input.businessId);
    const clean = sanitizeBusinessDetailsPayload(input.fields);
    const updatedFields = Object.keys(clean) as AllowedBusinessImportField[];

    if (updatedFields.length === 0) {
      return {
        success: true,
        status: 'skipped',
        updatedFields: [],
        message: 'Nenhum campo válido e preenchido para atualizar na planilha.',
      };
    }

    const { seo_title, seo_description, ...businessPatch } = clean;
    const savedFields: AllowedBusinessImportField[] = [];

    if (Object.keys(businessPatch).length > 0) {
      const detailsRes = await updateAdminBusinessDetailsAction(ctx.businessId, businessPatch);
      if (!detailsRes.success) {
        return {
          success: false,
          status: 'failed',
          updatedFields: [],
          message: detailsRes.error || 'Falha ao atualizar dados cadastrais.',
        };
      }
      savedFields.push(...(Object.keys(businessPatch) as AllowedBusinessImportField[]));
    }

    if (seo_title !== undefined || seo_description !== undefined) {
      const currentSeo = await getAdminBusinessSeoAction(ctx.businessId);
      const seoRes = await updateAdminBusinessSeoAction(ctx.businessId, {
        seo_title: seo_title ?? currentSeo?.overrides.seo_title ?? '',
        seo_description: seo_description ?? currentSeo?.overrides.seo_description ?? '',
        seo_og_image_url: currentSeo?.overrides.seo_og_image_url ?? '',
        seo_indexable: currentSeo?.overrides.seo_indexable ?? true,
      });
      if (!seoRes.success) {
        return {
          success: false,
          status: 'failed',
          updatedFields: savedFields,
          partialSuccess: savedFields.length > 0,
          message:
            savedFields.length > 0
              ? `Dados cadastrais salvos (${savedFields.length} campo(s)), mas houve falha ao atualizar SEO: ${seoRes.error || 'erro desconhecido'}.`
              : seoRes.error || 'Falha ao atualizar campos de SEO.',
        };
      }
      if (seo_title !== undefined) savedFields.push('seo_title');
      if (seo_description !== undefined) savedFields.push('seo_description');
    }

    return {
      success: true,
      status: 'imported',
      updatedFields: savedFields,
      message: `${savedFields.length} campo(s) cadastral(is) atualizado(s) com segurança.`,
    };
  } catch (err) {
    return {
      success: false,
      status: 'failed',
      updatedFields: [],
      message: err instanceof Error ? err.message : 'Erro inesperado ao importar planilha.',
    };
  }
}

