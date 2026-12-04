// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  DirectoryCarousel,
  resolveDirectoryBannerAction,
  type DirectoryBannerItem,
} from '../src/components/public/directory/DirectoryCarousel';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; [k: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('Evolução de Banners — Destinos de divulgação', () => {
  afterEach(() => {
    cleanup();
  });

  it('preserva retrocompatibilidade para banners antigos sem action_type', () => {
    expect(
      resolveDirectoryBannerAction({
        id: '1',
        title: 'Legado interno',
        cta_url: '/guia/empresas',
        image_desktop_url: '/b1.webp',
      }),
    ).toBe('internal_link');

    expect(
      resolveDirectoryBannerAction({
        id: '2',
        title: 'Legado externo',
        cta_url: 'https://conexaomaconica.com.br',
        image_desktop_url: '/b2.webp',
      }),
    ).toBe('external_link');

    expect(
      resolveDirectoryBannerAction({
        id: '3',
        title: 'Legado sem ação',
        cta_url: null,
        image_desktop_url: '/b3.webp',
      }),
    ).toBe('none');
  });

  it('abre visualizador integral com zoom, compartilhamento e fechamento para action_type=image_modal (Calendário Maçônico 2026/2027)', () => {
    const banner: DirectoryBannerItem = {
      id: 'cal-2026',
      title: 'Calendário Maçônico 2026/2027 — Conselho de Veneráveis de Feira de Santana',
      action_type: 'image_modal',
      target_image_url: 'https://cdn.example.com/calendario-2026-2027.webp',
      image_desktop_url: 'https://cdn.example.com/banner-1600x410.webp',
      image_mobile_url: 'https://cdn.example.com/banner-800x450.webp',
    };

    render(<DirectoryCarousel banners={[banner]} />);

    const openBtn = screen.getByRole('button', {
      name: /Abrir material completo: Calendário Maçônico 2026\/2027/i,
    });
    fireEvent.click(openBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Aumentar zoom/i }));
    expect(screen.getByText('150%')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Fechar visualizador/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renderiza link com target=_blank para action_type=pdf_document', () => {
    const banner: DirectoryBannerItem = {
      id: 'pdf-1',
      title: 'Edital Oficial',
      action_type: 'pdf_document',
      target_pdf_url: 'https://cdn.example.com/edital.pdf',
      image_desktop_url: 'https://cdn.example.com/banner.webp',
    };

    const { container } = render(<DirectoryCarousel banners={[banner]} />);
    const link = container.querySelector('a[href="https://cdn.example.com/edital.pdf"]');
    expect(link?.getAttribute('target')).toBe('_blank');
  });
});

