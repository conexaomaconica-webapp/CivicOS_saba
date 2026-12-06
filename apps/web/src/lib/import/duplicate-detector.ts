import type { ClassifiedFileItem } from './smart-import-types';

export async function computeFileSha256(
  file: File,
  signal?: AbortSignal,
): Promise<string | undefined> {
  if (signal?.aborted) return undefined;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return undefined;
  const buffer = await file.arrayBuffer();
  if (signal?.aborted) return undefined;
  const digest = await subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Identifica arquivos duplicados por conteúdo (SHA-256), distinguindo:
 * - duplicidade dentro da mesma categoria;
 * - duplicidade entre categorias diferentes (permitida com sinalização);
 * - nomes iguais com conteúdos diferentes não são marcados como duplicados.
 */
export function markContentDuplicates(items: ClassifiedFileItem[]): ClassifiedFileItem[] {
  const firstByHashAndCategory = new Map<string, ClassifiedFileItem>();
  const firstByHashGlobal = new Map<string, ClassifiedFileItem>();

  return items.map((item) => {
    if (!item.sha256) return item;
    const catKey = `${item.category}:${item.sha256}`;
    const sameCatOriginal = firstByHashAndCategory.get(catKey);
    const anyCatOriginal = firstByHashGlobal.get(item.sha256);

    if (!sameCatOriginal) {
      firstByHashAndCategory.set(catKey, item);
    }
    if (!anyCatOriginal) {
      firstByHashGlobal.set(item.sha256, item);
    }

    if (sameCatOriginal && sameCatOriginal.id !== item.id) {
      return {
        ...item,
        duplicateWithinCategory: true,
        duplicateOfRelativePath: sameCatOriginal.relativePath,
        selected: false,
        validationMessages: [
          ...item.validationMessages,
          `Arquivo duplicado nesta categoria (idêntico a ${sameCatOriginal.relativePath}).`,
        ],
      };
    }

    if (anyCatOriginal && anyCatOriginal.id !== item.id && anyCatOriginal.category !== item.category) {
      return {
        ...item,
        duplicateAcrossCategories: true,
        duplicateOfRelativePath: anyCatOriginal.relativePath,
        validationMessages: [
          ...item.validationMessages,
          `Mesmo conteúdo também selecionado em "${anyCatOriginal.category}" (${anyCatOriginal.relativePath}).`,
        ],
      };
    }

    return item;
  });
}

