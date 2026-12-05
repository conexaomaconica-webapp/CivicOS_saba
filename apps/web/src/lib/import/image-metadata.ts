import type { ImageDimensions } from './smart-import-types';

export const MAX_SAFE_IMAGE_DIMENSION_PX = 10000;

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function formatAspectRatio(width: number, height: number): string {
  if (width <= 0 || height <= 0) return 'N/D';
  const divisor = gcd(width, height);
  const rw = Math.round(width / divisor);
  const rh = Math.round(height / divisor);
  if (rw > 32 || rh > 32) {
    return `${(width / height).toFixed(2)}:1`;
  }
  return `${rw}:${rh}`;
}

export function classifyOrientation(
  width: number,
  height: number,
): ImageDimensions['orientation'] {
  if (Math.abs(width - height) <= Math.max(width, height) * 0.08) return 'square';
  return width > height ? 'landscape' : 'portrait';
}

/**
 * Avalia compatibilidade da capa única do Prontuário 360 (usada em desktop e mobile).
 */
export function evaluateCoverCompatibility(dimensions?: ImageDimensions): string[] {
  if (!dimensions) return [];
  const warnings: string[] = [];
  if (dimensions.orientation === 'portrait') {
    warnings.push('Imagem em orientação vertical: capas no Guia exibem melhor em formato paisagem (16:9).');
  }
  if (dimensions.width < 600) {
    warnings.push(`Largura baixa (${dimensions.width}px) para capa principal; recomendado >= 1200px.`);
  }
  return warnings;
}

export interface ImageMetadataReadResult {
  dimensions?: ImageDimensions;
  previewUrl?: string;
  error?: string;
}

/**
 * Lê dimensões reais via Image + ObjectURL mantendo o previewUrl para liberação posterior via URL.revokeObjectURL().
 */
export async function readImageMetadataAndPreview(
  file: File,
  signal?: AbortSignal,
): Promise<ImageMetadataReadResult> {
  if (typeof window === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return {};
  }
  if (signal?.aborted) {
    return { error: 'Análise cancelada.' };
  }

  const objectUrl = URL.createObjectURL(file);

  return new Promise<ImageMetadataReadResult>((resolve) => {
    const img = new window.Image();
    let settled = false;

    const cleanupOnAbort = () => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objectUrl);
      resolve({ error: 'Análise cancelada.' });
    };

    if (signal) {
      signal.addEventListener('abort', cleanupOnAbort, { once: true });
    }

    img.onload = () => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', cleanupOnAbort);
      const width = img.naturalWidth || 0;
      const height = img.naturalHeight || 0;
      if (width <= 0 || height <= 0) {
        URL.revokeObjectURL(objectUrl);
        resolve({ error: 'Não foi possível decodificar as dimensões da imagem.' });
        return;
      }
      if (width > MAX_SAFE_IMAGE_DIMENSION_PX || height > MAX_SAFE_IMAGE_DIMENSION_PX) {
        URL.revokeObjectURL(objectUrl);
        resolve({
          dimensions: {
            width,
            height,
            aspectRatio: formatAspectRatio(width, height),
            orientation: classifyOrientation(width, height),
          },
          error: `Dimensões excessivas (${width}x${height}px). Limite máximo seguro: ${MAX_SAFE_IMAGE_DIMENSION_PX}px.`,
        });
        return;
      }
      resolve({
        previewUrl: objectUrl,
        dimensions: {
          width,
          height,
          aspectRatio: formatAspectRatio(width, height),
          orientation: classifyOrientation(width, height),
        },
      });
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', cleanupOnAbort);
      URL.revokeObjectURL(objectUrl);
      resolve({ error: 'Falha ao decodificar a imagem no navegador.' });
    };

    img.src = objectUrl;
  });
}

