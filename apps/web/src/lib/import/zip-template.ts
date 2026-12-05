import {
  SMART_IMPORT_README_CONTENT,
  SMART_IMPORT_TEMPLATE_FOLDERS,
  SMART_IMPORT_TEMPLATE_ROOT,
} from './smart-import-config';
import { buildAdvertiserExcelTemplateBytes } from './smart-import-excel';
import { buildZipArchive, crc32, type ZipEntryInput } from './zip-archive';

export { buildZipArchive, crc32, type ZipEntryInput };

export function buildAdvertiserImportTemplateZip(): Uint8Array {
  const encoder = new TextEncoder();
  const entries: ZipEntryInput[] = [
    ...SMART_IMPORT_TEMPLATE_FOLDERS.map((folder) => ({
      name: folder,
      isDirectory: true,
    })),
    {
      name: `${SMART_IMPORT_TEMPLATE_ROOT}/LEIA-ME.txt`,
      data: encoder.encode(SMART_IMPORT_README_CONTENT),
      isDirectory: false,
    },
    {
      name: `${SMART_IMPORT_TEMPLATE_ROOT}/Dados/dados-anunciante.xlsx`,
      data: buildAdvertiserExcelTemplateBytes(),
      isDirectory: false,
    },
  ];
  return buildZipArchive(entries);
}
