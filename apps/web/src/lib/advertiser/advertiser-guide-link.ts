export interface AdvertiserGuideLinkInput {
  slug?: string | null;
  businessId?: string | null;
  isPublished?: boolean | null;
  publicationStatus?: string | null;
}

/**
 * Monta o destino do botão "Ver meu anúncio no Guia" no Portal do Anunciante.
 * Empresas já publicadas vão para a rota pública canônica (`/guia/<slug>`);
 * empresas em rascunho/pendentes abrem diretamente em modo pré-visualização para revisão e aprovação (`?preview=true`).
 */
export function buildAdvertiserGuideHref(input: AdvertiserGuideLinkInput): string {
  const target = (input.slug || '').trim() || (input.businessId || '').trim();
  if (!target) return '/guia';

  const published =
    typeof input.isPublished === 'boolean'
      ? input.isPublished
      : String(input.publicationStatus || '').trim().toLowerCase() === 'published';

  return published ? `/guia/${target}` : `/guia/${target}?preview=true`;
}

