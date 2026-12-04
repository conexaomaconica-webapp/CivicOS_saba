'use server';

import crypto from 'crypto';
import { resolveCanonicalAdminTenant } from '@/lib/admin/admin-tenant-context';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MAX_BANNER_BYTES = 1.5 * 1024 * 1024;
const MAX_INFORMATIVE_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const BUCKET = 'business-assets';

/**
 * Envia a imagem de um banner do Guia (desktop, mobile, imagem informativa ou PDF)
 * para o armazenamento público e devolve a URL.
 * Só admin de plataforma; a gravação usa a chave de serviço depois dessa checagem.
 */
export async function uploadDirectoryBannerImageAction(
  formData: FormData,
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  try {
    const { tenantId } = await resolveCanonicalAdminTenant();

    const file = formData.get('file');
    if (!(file instanceof File)) return { success: false, error: 'Selecione um arquivo.' };

    const kind = String(formData.get('kind') || 'banner');
    const isPdf = kind === 'pdf';
    const isInformative = kind === 'informative_image';

    let extension: string | undefined;
    let maxBytes = MAX_BANNER_BYTES;

    if (isPdf) {
      if (file.type !== 'application/pdf') {
        return { success: false, error: 'Formato não aceito. Envie um arquivo PDF.' };
      }
      extension = 'pdf';
      maxBytes = MAX_PDF_BYTES;
    } else {
      extension = ALLOWED_IMAGE_TYPES[file.type];
      if (!extension) return { success: false, error: 'Formato não aceito. Use JPG, PNG ou WebP.' };
      if (isInformative) maxBytes = MAX_INFORMATIVE_IMAGE_BYTES;
    }

    if (file.size <= 0 || file.size > maxBytes) {
      const limitLabel = isPdf ? '10 MB' : isInformative ? '5 MB' : '1,5 MB';
      return {
        success: false,
        error: `O arquivo deve ter no máximo ${limitLabel}.`,
      };
    }

    const admin = createServiceRoleClient();
    if (!admin) return { success: false, error: 'Armazenamento indisponível no servidor.' };

    const folder = isPdf
      ? 'directory-banners/docs'
      : isInformative
        ? 'directory-banners/informative'
        : 'directory-banners';
    const path = `${tenantId}/${folder}/${crypto.randomUUID()}.${extension}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { error } = await admin.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: file.type, upsert: false });
    if (error) return { success: false, error: `Falha no envio: ${error.message}` };

    return { success: true, url: admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Não foi possível enviar o arquivo.',
    };
  }
}
