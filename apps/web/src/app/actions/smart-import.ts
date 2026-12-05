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
import {
  listSmartImportJobs,
  recordSmartImportJob,
  type SmartImportJobItemInput,
  type SmartImportJobRecord,
  type SmartImportMode,
} from '@/lib/import/smart-import-history-service';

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

export async function recordAdminSmartImportJobAction(input: {
  businessId: string;
  importMode: SmartImportMode;
  totalItems: number;
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  items: SmartImportJobItemInput[];
}): Promise<{ persisted: boolean; jobId?: string; warning?: string }> {
  return recordSmartImportJob(input);
}

export async function listAdminSmartImportJobsAction(
  businessId: string,
): Promise<{ available: boolean; jobs: SmartImportJobRecord[]; warning?: string }> {
  return listSmartImportJobs(businessId);
}
