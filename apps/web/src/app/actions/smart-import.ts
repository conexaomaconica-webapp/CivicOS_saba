'use server';

import {
  importSingleMediaItem,
  type ImportMediaItemResponse,
} from '@/lib/import/smart-import-media-service';

export async function importAdminMediaItemAction(
  formData: FormData,
): Promise<ImportMediaItemResponse> {
  return importSingleMediaItem(formData);
}

