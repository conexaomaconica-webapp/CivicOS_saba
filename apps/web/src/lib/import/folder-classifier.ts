import type { ImportCategory } from './smart-import-types';

/**
 * Normaliza o nome de uma pasta removendo acentos, convertendo para minúsculas
 * e eliminando espaços, hífens e underscores excedentes para correspondência explícita.
 */
export function normalizeFolderToken(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_\s]+/g, ' ')
    .trim();
}

const EXACT_CATEGORY_TOKENS: Record<string, ImportCategory> = {
  logo: 'logo',
  logos: 'logo',
  logomarca: 'logo',
  logomarcas: 'logo',
  logotipo: 'logo',
  logotipos: 'logo',
  capa: 'cover',
  capas: 'cover',
  banner: 'cover',
  banners: 'cover',
  galeria: 'gallery',
  galerias: 'gallery',
  foto: 'gallery',
  fotos: 'gallery',
  imagem: 'gallery',
  imagens: 'gallery',
  servico: 'services',
  servicos: 'services',
  service: 'services',
  services: 'services',
  selo: 'certifications',
  selos: 'certifications',
  certificado: 'certifications',
  certificados: 'certifications',
  certificacao: 'certifications',
  certificacoes: 'certifications',
  beneficio: 'benefits',
  beneficios: 'benefits',
  desconto: 'benefits',
  descontos: 'benefits',
  video: 'videos',
  videos: 'videos',
  dados: 'data',
  dadoscadastrais: 'data',
  cadastro: 'data',
  informacao: 'data',
  informacoes: 'data',
};

const SYSTEM_IGNORED_FILES = new Set([
  '.ds_store',
  'thumbs.db',
  'desktop.ini',
  'leia-me.txt',
]);

export function isIgnoredSystemOrTemplateFile(fileName: string): boolean {
  const lower = (fileName || '').trim().toLowerCase();
  if (!lower) return true;
  if (lower.startsWith('._')) return true;
  return SYSTEM_IGNORED_FILES.has(lower);
}

/**
 * Extrai ordem numérica inicial e título sugerido de subpastas como "01 - Consultoria empresarial".
 */
export function parseOrderedSubfolderTitle(
  folderName: string,
  fallbackOrder = 1,
): { order: number; title: string } {
  const trimmed = (folderName || '').trim();
  const match = trimmed.match(/^(\d{1,3})\s*[-_.)]?\s+(.+)$/);
  if (match) {
    const order = Math.max(1, Number(match[1]));
    const title = match[2]!.trim();
    if (title) return { order, title };
  }
  return { order: fallbackOrder, title: trimmed };
}

export interface FolderClassificationResult {
  category: ImportCategory;
  serviceGroupKey?: string;
  serviceFolderName?: string;
  benefitGroupKey?: string;
  benefitFolderName?: string;
}

/**
 * Classifica o arquivo de acordo com o contexto hierárquico da subpasta abaixo da pasta raiz.
 * A categoria de nível superior define o contexto dos arquivos internos.
 */
export function classifySubfolderContext(subfolderPath: string): FolderClassificationResult {
  const segments = (subfolderPath || '')
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    return { category: 'unclassified' };
  }

  const topToken = normalizeFolderToken(segments[0]!);
  const topCategory =
    EXACT_CATEGORY_TOKENS[topToken] ??
    EXACT_CATEGORY_TOKENS[topToken.replace(/\s+/g, '')];
  if (!topCategory) {
    return { category: 'unclassified' };
  }

  if (topCategory === 'services') {
    // Arquivos diretamente na pasta Serviços/ (sem subpasta de serviço) vão para revisão manual
    if (segments.length < 2) {
      return { category: 'unclassified' };
    }
    const serviceFolder = segments[1]!;
    return {
      category: 'services',
      serviceGroupKey: `service:${normalizeFolderToken(serviceFolder)}`,
      serviceFolderName: serviceFolder,
    };
  }

  if (topCategory === 'benefits') {
    if (segments.length < 2) {
      return { category: 'unclassified' };
    }
    const benefitFolder = segments[1]!;
    return {
      category: 'benefits',
      benefitGroupKey: `benefit:${normalizeFolderToken(benefitFolder)}`,
      benefitFolderName: benefitFolder,
    };
  }

  return { category: topCategory };
}

