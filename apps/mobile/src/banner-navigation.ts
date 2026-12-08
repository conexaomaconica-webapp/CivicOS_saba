import type { MobileGuideBanner, MobileGuideBannerActionType } from './guide-data';
import { routes, type Route } from './navigation';

export type MobileBannerResolvedAction =
  | { kind: 'none' }
  | { kind: 'image_modal'; title: string; imageUrl: string }
  | { kind: 'external_url'; url: string }
  | { kind: 'route'; route: Route; category?: string; query?: string }
  | { kind: 'business'; slug: string }
  | { kind: 'events' };

const ALLOWED_ACTION_TYPES = new Set<MobileGuideBannerActionType>([
  'none',
  'internal_link',
  'external_link',
  'image_modal',
  'pdf_document',
]);

const RESERVED_GUIA_SEGMENTS = new Set(['empresas', 'beneficios', 'lojas', 'eventos']);
const BASE_WEB_ORIGIN = 'https://www.conexaomaconica.com.br';

export function normalizeBannerActionType(raw: unknown): MobileGuideBannerActionType | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim() as MobileGuideBannerActionType;
  return ALLOWED_ACTION_TYPES.has(trimmed) ? trimmed : null;
}

/**
 * Resolve o destino de um clique no banner da tela inicial do app,
 * respeitando action_type, image_modal, pdf_document, links externos e rotas internas do Guia.
 */
export function resolveMobileBannerAction(banner: MobileGuideBanner): MobileBannerResolvedAction {
  const ctaUrl = banner.cta_url?.trim() || '';
  const targetImageUrl = banner.target_image_url?.trim() || '';
  const targetPdfUrl = banner.target_pdf_url?.trim() || '';

  const actionType: MobileGuideBannerActionType =
    normalizeBannerActionType(banner.action_type) ||
    (targetImageUrl
      ? 'image_modal'
      : targetPdfUrl
        ? 'pdf_document'
        : ctaUrl
          ? /^https?:\/\//i.test(ctaUrl)
            ? 'external_link'
            : 'internal_link'
          : 'none');

  if (actionType === 'none') {
    return { kind: 'none' };
  }

  if (actionType === 'image_modal' && targetImageUrl) {
    return {
      kind: 'image_modal',
      title: banner.title || 'Material informativo',
      imageUrl: targetImageUrl,
    };
  }

  if (actionType === 'pdf_document' && targetPdfUrl) {
    return { kind: 'external_url', url: targetPdfUrl };
  }

  if (ctaUrl) {
    if (/^https?:\/\//i.test(ctaUrl)) {
      return { kind: 'external_url', url: ctaUrl };
    }

    if (ctaUrl.startsWith('#/')) {
      const candidate = ctaUrl.replace(/^#\//, '').split('/')[0] as Route;
      return {
        kind: 'route',
        route: routes.includes(candidate) ? candidate : 'empresas',
      };
    }

    if (ctaUrl.startsWith('/')) {
      try {
        const parsed = new URL(ctaUrl, BASE_WEB_ORIGIN);
        const path = parsed.pathname.replace(/\/+$/, '') || '/';
        const category = parsed.searchParams.get('category')?.trim() || undefined;
        const query = parsed.searchParams.get('q')?.trim() || undefined;

        if (path === '/' || path === '/guia') {
          return { kind: 'route', route: 'inicio', category, query };
        }
        if (path === '/guia/empresas') {
          return { kind: 'route', route: 'empresas', category, query };
        }
        if (path === '/guia/beneficios') {
          return { kind: 'route', route: 'beneficios', category, query };
        }
        if (path === '/guia/lojas') {
          return { kind: 'route', route: 'lojas', category, query };
        }
        if (path === '/guia/eventos') {
          return { kind: 'events' };
        }
        if (path.startsWith('/guia/')) {
          const rest = path.slice('/guia/'.length);
          const segments = rest.split('/').filter(Boolean);
          if (segments.length === 1 && !RESERVED_GUIA_SEGMENTS.has(segments[0]!)) {
            return { kind: 'business', slug: segments[0]! };
          }
        }
        return { kind: 'external_url', url: `${BASE_WEB_ORIGIN}${parsed.pathname}${parsed.search}` };
      } catch {
        return { kind: 'external_url', url: `${BASE_WEB_ORIGIN}${ctaUrl}` };
      }
    }
  }

  return { kind: 'route', route: 'empresas' };
}

