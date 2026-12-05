'use server';

import {
  importSingleMediaItem,
  type ImportMediaItemResponse,
} from '@/lib/import/smart-import-media-service';
import {
  importSingleBenefitItem,
  importSingleServiceItem,
} from '@/lib/import/smart-import-catalog-service';
import {
  importBusinessDetailsFromSheet,
  type ImportBusinessDetailsResponse,
} from '@/lib/import/smart-import-details-service';

export async function importAdminMediaItemAction(
  formData: FormData,
): Promise<ImportMediaItemResponse> {
  return importSingleMediaItem(formData);
}

export async function importAdminServiceItemAction(
  formData: FormData,
): Promise<ImportMediaItemResponse> {
  return importSingleServiceItem(formData);
}

export async function importAdminBenefitItemAction(
  formData: FormData,
): Promise<ImportMediaItemResponse> {
  return importSingleBenefitItem(formData);
}

export async function importAdminBusinessDetailsFromSheetAction(input: {
  businessId: string;
  fields: Record<string, unknown>;
}): Promise<ImportBusinessDetailsResponse> {
  return importBusinessDetailsFromSheet(input);
}
