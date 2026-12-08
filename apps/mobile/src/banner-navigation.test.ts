import { describe, expect, it } from 'vitest';
import { resolveMobileBannerAction } from './banner-navigation';
import type { MobileGuideBanner } from './guide-data';

function makeBanner(overrides: Partial<MobileGuideBanner> = {}): MobileGuideBanner {
  return {
    id: 'b-1',
    title: 'Banner Teste',
    subtitle: null,
    cta_text: null,
    cta_url: null,
    action_type: null,
    target_image_url: null,
    target_pdf_url: null,
    image_mobile_url: null,
    image_desktop_url: null,
    ...overrides,
  };
}

describe('resolveMobileBannerAction', () => {
  it('respeita action_type none', () => {
    expect(resolveMobileBannerAction(makeBanner({ action_type: 'none', cta_url: '/guia/empresas' }))).toEqual({
      kind: 'none',
    });
  });

  it('abre modal de imagem quando action_type é image_modal', () => {
    expect(
      resolveMobileBannerAction(
        makeBanner({
          title: 'Campanha Pedra Fundamental',
          action_type: 'image_modal',
          target_image_url: 'https://cdn.example.com/arte.webp',
        }),
      ),
    ).toEqual({
      kind: 'image_modal',
      title: 'Campanha Pedra Fundamental',
      imageUrl: 'https://cdn.example.com/arte.webp',
    });
  });

  it('abre PDF externo quando action_type é pdf_document', () => {
    expect(
      resolveMobileBannerAction(
        makeBanner({
          action_type: 'pdf_document',
          target_pdf_url: 'https://cdn.example.com/catalogo.pdf',
        }),
      ),
    ).toEqual({
      kind: 'external_url',
      url: 'https://cdn.example.com/catalogo.pdf',
    });
  });

  it('navega internamente no app para /guia/empresas, /guia/beneficios, /guia/lojas, /guia/eventos e /guia/<slug>', () => {
    expect(resolveMobileBannerAction(makeBanner({ cta_url: '/guia/empresas?category=advocacia&q=otica' }))).toEqual({
      kind: 'route',
      route: 'empresas',
      category: 'advocacia',
      query: 'otica',
    });
    expect(resolveMobileBannerAction(makeBanner({ cta_url: '/guia/beneficios' }))).toEqual({
      kind: 'route',
      route: 'beneficios',
      category: undefined,
      query: undefined,
    });
    expect(resolveMobileBannerAction(makeBanner({ cta_url: '/guia/lojas' }))).toEqual({
      kind: 'route',
      route: 'lojas',
      category: undefined,
      query: undefined,
    });
    expect(resolveMobileBannerAction(makeBanner({ cta_url: '/guia/eventos' }))).toEqual({
      kind: 'events',
    });
    expect(resolveMobileBannerAction(makeBanner({ cta_url: '/guia/optica-circulo' }))).toEqual({
      kind: 'business',
      slug: 'optica-circulo',
    });
  });

  it('abre rotas web fora do Guia (ex.: /anunciar, /app) com a origem oficial', () => {
    expect(resolveMobileBannerAction(makeBanner({ cta_url: '/anunciar' }))).toEqual({
      kind: 'external_url',
      url: 'https://www.conexaomaconica.com.br/anunciar',
    });
  });
});

