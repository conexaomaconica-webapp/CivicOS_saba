import type { FileValidationStatus, ImportCategory } from './smart-import-types';

export const CATEGORY_IMAGE_MAX_BYTES: Partial<Record<ImportCategory, number>> = {
  logo: 5 * 1024 * 1024,
  cover: 5 * 1024 * 1024,
  gallery: 5 * 1024 * 1024,
  services: 10 * 1024 * 1024,
  benefits: 5 * 1024 * 1024,
  certifications: 2 * 1024 * 1024,
};

const DANGEROUS_EXTENSIONS = new Set([
  'svg',
  'svgz',
  'html',
  'htm',
  'xhtml',
  'js',
  'mjs',
  'cjs',
  'exe',
  'bat',
  'cmd',
  'sh',
  'ps1',
  'php',
  'scr',
  'vbs',
]);

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);
const TEXT_EXTENSIONS = new Set(['txt']);
const EXCEL_EXTENSIONS = new Set(['xlsx', 'xls', 'csv']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'webm', 'avi', 'mkv', 'm4v']);
const MAX_TEXT_BYTES = 64 * 1024;

export type DetectedBinaryImageFormat = 'png' | 'jpeg' | 'webp' | null;

export function detectImageFormatFromBytes(bytes: Uint8Array): DetectedBinaryImageFormat {
  if (bytes.length < 12) {
    if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'png';
    }
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'jpeg';
    }
    return null;
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'png';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  return null;
}

export function sanitizePlainTextContent(raw: string): string {
  const withoutTags = (raw || '').replace(/<[^>]*>/g, ' ').replace(/\r\n/g, '\n');
  let out = '';
  for (let i = 0; i < withoutTags.length; i++) {
    const code = withoutTags.charCodeAt(i);
    if (code === 9 || code === 10 || (code >= 32 && code !== 127)) {
      out += withoutTags[i];
    }
  }
  return out.trim();
}

export function extractValidHttpsUrls(rawText: string): string[] {
  const matches = rawText.match(/https?:\/\/[^\s"'<>]+/gi) || [];
  const valid: string[] = [];
  for (const candidate of matches) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:') {
        valid.push(parsed.toString());
      }
    } catch {
      // Ignora URL malformada
    }
  }
  return Array.from(new Set(valid));
}

export interface FileValidationResult {
  status: FileValidationStatus;
  messages: string[];
  extractedText?: string;
  extractedUrls?: string[];
  detectedFormat?: DetectedBinaryImageFormat;
}

export async function validateClassifiedFile(
  file: File,
  extension: string,
  mimeType: string,
  category: ImportCategory,
): Promise<FileValidationResult> {
  const ext = (extension || '').toLowerCase();
  const mime = (mimeType || '').toLowerCase();

  if (DANGEROUS_EXTENSIONS.has(ext) || mime.includes('svg') || mime.includes('html') || mime.includes('javascript')) {
    return {
      status: 'incompatible',
      messages: ['Formato não permitido por segurança (SVG, HTML ou executável/script).'],
    };
  }

  if (file.size <= 0) {
    return {
      status: 'incompatible',
      messages: ['Arquivo vazio (0 bytes).'],
    };
  }

  if (VIDEO_EXTENSIONS.has(ext) || mime.startsWith('video/')) {
    return {
      status: 'incompatible',
      messages: ['O cadastro atual aceita apenas link público HTTPS em arquivo .txt; envio direto de vídeo não é suportado.'],
    };
  }

  if (category === 'data' && EXCEL_EXTENSIONS.has(ext)) {
    return {
      status: 'warning',
      messages: ['Planilha cadastral identificada e reservada para IMP-5 (não lida nem executada nesta etapa).'],
    };
  }

  if (TEXT_EXTENSIONS.has(ext) && (category === 'services' || category === 'benefits' || category === 'videos')) {
    if (file.size > MAX_TEXT_BYTES) {
      return {
        status: 'incompatible',
        messages: ['Arquivo de texto excede o limite preventivo de 64 KB.'],
      };
    }
    const text = sanitizePlainTextContent(await file.text());
    if (!text) {
      return {
        status: 'warning',
        messages: ['Arquivo de texto está vazio após sanitização.'],
      };
    }
    if (category === 'videos') {
      const urls = extractValidHttpsUrls(text);
      if (urls.length === 0) {
        return {
          status: 'incompatible',
          messages: ['Nenhuma URL pública iniciada por https:// encontrada no arquivo de texto.'],
        };
      }
      return {
        status: 'valid',
        messages: [`${urls.length} URL(s) HTTPS identificada(s) para revisão.`],
        extractedText: text,
        extractedUrls: urls,
      };
    }
    return {
      status: 'valid',
      messages: [],
      extractedText: text,
    };
  }

  // Validação binária para imagens
  if (
    IMAGE_EXTENSIONS.has(ext) ||
    mime.startsWith('image/') ||
    ['logo', 'cover', 'gallery', 'services', 'benefits', 'certifications'].includes(category)
  ) {
    if (!IMAGE_EXTENSIONS.has(ext)) {
      return {
        status: 'incompatible',
        messages: [`Extensão .${ext || '(sem extensão)'} incompatível. Use PNG, JPG/JPEG ou WebP.`],
      };
    }

    const headerSlice = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const detectedFormat = detectImageFormatFromBytes(headerSlice);
    if (!detectedFormat) {
      return {
        status: 'incompatible',
        messages: ['Arquivo corrompido ou assinatura binária inválida para PNG/JPEG/WebP.'],
      };
    }

    const expectedFromExt = ext === 'jpg' ? 'jpeg' : ext;
    const messages: string[] = [];
    if (expectedFromExt !== detectedFormat) {
      messages.push(`Extensão .${ext} difere do conteúdo real (${detectedFormat.toUpperCase()}).`);
    }
    if (mime && mime !== 'application/octet-stream' && !mime.includes(detectedFormat === 'jpeg' ? 'jpeg' : detectedFormat)) {
      messages.push(`MIME type (${mime}) inconsistente com o formato real.`);
    }

    const maxBytes = CATEGORY_IMAGE_MAX_BYTES[category] ?? 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      return {
        status: 'incompatible',
        messages: [`Arquivo excede o limite de ${maxMb} MB desta categoria.`],
        detectedFormat,
      };
    }

    return {
      status: messages.length > 0 ? 'warning' : 'valid',
      messages,
      detectedFormat,
    };
  }

  return {
    status: category === 'unclassified' ? 'warning' : 'incompatible',
    messages: ['Tipo de arquivo não suportado para importação automática.'],
  };
}

