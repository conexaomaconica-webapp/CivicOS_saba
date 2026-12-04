import { describe, expect, it } from 'vitest';
import { resolveBusinessShareImage } from '../src/lib/seo/business-seo';

describe('resolveBusinessShareImage — Open Graph de /guia/[slug] e ?preview=true', () => {
  it('prioriza a logo real da empresa sobre a capa quando não há override SEO', () => {
    const img = resolveBusinessShareImage({
      logoUrl: 'https://cdn.conexaomaconica.com.br/empresas/baypro/logo.png',
      coverUrl: 'https://cdn.conexaomaconica.com.br/empresas/baypro/capa.jpg',
    });
    expect(img).toBe('https://cdn.conexaomaconica.com.br/empresas/baypro/logo.png');
  });

  it('ignora placeholders genéricos (/logofallback.png, /capafallback.png) e usa capa real se não houver logo', () => {
    const img = resolveBusinessShareImage({
      logoUrl: '/logofallback.png',
      coverUrl: 'https://cdn.conexaomaconica.com.br/empresas/baypro/capa.jpg',
    });
    expect(img).toBe('https://cdn.conexaomaconica.com.br/empresas/baypro/capa.jpg');

    expect(
      resolveBusinessShareImage({
        logoUrl: '/logofallback.png',
        coverUrl: '/capafallback.png',
      }),
    ).toBeNull();
  });

  it('converte caminhos relativos em URL absoluta para crawlers de WhatsApp/redes sociais', () => {
    const img = resolveBusinessShareImage({
      logoUrl: '/uploads/baypro-logo.png',
    });
    expect(img).toMatch(/^https?:\/\/.+\/uploads\/baypro-logo\.png$/);
  });
});

