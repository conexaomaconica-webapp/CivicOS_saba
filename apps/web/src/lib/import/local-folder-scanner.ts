import {
  SMART_IMPORT_MAX_FILES,
  SMART_IMPORT_MAX_TOTAL_BYTES,
} from './smart-import-config';

export interface ScannedLocalFile {
  id: string;
  name: string;
  relativePath: string;
  subfolderPath: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
}

export interface LocalFolderScanResult {
  rootFolderName: string;
  totalFiles: number;
  totalBytes: number;
  subfolders: string[];
  files: ScannedLocalFile[];
  warnings: string[];
  blockedReason?: string;
}

export function formatImportBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

function normalizeRelativePath(rawPath: string, fallbackName: string): string {
  const cleaned = (rawPath || fallbackName || '')
    .replace(/\\/g, '/')
    .replace(/^[A-Za-z]:\//, '')
    .replace(/^\/+/, '')
    .trim();
  return cleaned || fallbackName;
}

function extractExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx <= 0 || idx === fileName.length - 1) return '';
  return fileName.slice(idx + 1).toLowerCase();
}

/**
 * Inspeciona localmente os arquivos selecionados via File API / webkitdirectory,
 * sem realizar uploads, leitura fora da pasta ou execução de conteúdo.
 */
export function scanLocalFolderFiles(
  inputFiles: FileList | File[] | null | undefined,
  options?: { maxFiles?: number; maxTotalBytes?: number },
): LocalFolderScanResult {
  const maxFiles = options?.maxFiles ?? SMART_IMPORT_MAX_FILES;
  const maxTotalBytes = options?.maxTotalBytes ?? SMART_IMPORT_MAX_TOTAL_BYTES;
  const list = inputFiles ? Array.from(inputFiles) : [];

  if (list.length === 0) {
    return {
      rootFolderName: '',
      totalFiles: 0,
      totalBytes: 0,
      subfolders: [],
      files: [],
      warnings: ['Nenhum arquivo encontrado na pasta selecionada (pastas vazias não são enviadas pelo navegador).'],
    };
  }

  if (list.length > maxFiles) {
    return {
      rootFolderName: '',
      totalFiles: list.length,
      totalBytes: list.reduce((sum, f) => sum + (f.size || 0), 0),
      subfolders: [],
      files: [],
      warnings: [],
      blockedReason: `Quantidade excessiva de arquivos (${list.length}). O limite preventivo por seleção é de ${maxFiles} arquivos.`,
    };
  }

  let totalBytes = 0;
  const subfolderSet = new Set<string>();
  const scanned: ScannedLocalFile[] = [];
  let rootFolderName = '';

  for (let i = 0; i < list.length; i++) {
    const file = list[i]!;
    totalBytes += file.size || 0;
    if (totalBytes > maxTotalBytes) {
      return {
        rootFolderName,
        totalFiles: list.length,
        totalBytes,
        subfolders: [],
        files: [],
        warnings: [],
        blockedReason: `Tamanho total excede o limite preventivo de ${formatImportBytes(maxTotalBytes)} para prévia local no navegador.`,
      };
    }

    const rel = normalizeRelativePath(
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || '',
      file.name,
    );
    const segments = rel.split('/').filter(Boolean);
    if (!rootFolderName && segments.length > 1) {
      rootFolderName = segments[0]!;
    }

    const subfolderSegments =
      segments.length > 2 ? segments.slice(1, segments.length - 1) : [];
    const subfolderPath = subfolderSegments.join('/');
    if (subfolderPath) {
      subfolderSet.add(subfolderPath);
    }

    scanned.push({
      id: `${i}-${rel}`,
      name: file.name,
      relativePath: rel,
      subfolderPath,
      extension: extractExtension(file.name),
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size || 0,
    });
  }

  if (!rootFolderName) {
    rootFolderName = 'Pasta selecionada';
  }

  const warnings: string[] = [];
  const unknownCount = scanned.filter((f) => !f.extension).length;
  if (unknownCount > 0) {
    warnings.push(
      `${unknownCount} arquivo(s) sem extensão identificada serão revisados na etapa de classificação.`,
    );
  }

  return {
    rootFolderName,
    totalFiles: scanned.length,
    totalBytes,
    subfolders: Array.from(subfolderSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    files: scanned,
    warnings,
  };
}

