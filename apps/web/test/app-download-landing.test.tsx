// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  APP_OFFICIAL_LINKS,
  detectDevicePlatformFromUserAgent,
  extractAllowedUtmParams,
} from '../src/lib/apps/app-download-config';
import { buildStaticSitemapEntries } from '../src/lib/seo/sitemap-entries';

import { CONSENT_STORAGE_KEY } from '../src/lib/analytics/ga';

const mockGtag = vi.fn();

vi.mock('next/image', () => ({
  default: ({ alt, src, ...rest }: { alt: string; src: string; [k: string]: unknown }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt} src={typeof src === 'string' ? src : ''} {...(rest.className ? { className: String(rest.className) } : {})} />
  ),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; [k: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('../src/components/public/directory/DirectoryFooter', () => ({
  DirectoryFooter: () => <footer data-testid="directory-footer" />,
}));

import { AppDownloadView } from '../src/components/apps/AppDownloadView';

describe('APP — Landing page /app', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: (key: string) => (key === CONSENT_STORAGE_KEY ? 'granted' : null),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
      },
      configurable: true,
    });
    (window as unknown as { gtag?: unknown }).gtag = mockGtag;
  });

  afterEach(() => {
    cleanup();
  });

  it('detecta plataforma pelo User-Agent e extrai somente UTMs permitidos', () => {
    expect(detectDevicePlatformFromUserAgent('Mozilla/5.0 (Linux; Android 14)')).toBe('android');
    expect(detectDevicePlatformFromUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)')).toBe('ios');
    expect(detectDevicePlatformFromUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('other');

    expect(
      extractAllowedUtmParams('?utm_source=whatsapp&utm_campaign=lancamento&token=secreto'),
    ).toEqual({
      utm_source: 'whatsapp',
      utm_campaign: 'lancamento',
    });
  });

  it('renderiza os dois links oficiais das lojas, botão /guia, sem APK e sem emojis, disparando analytics', () => {
    const { container } = render(
      <AppDownloadView canonicalUrl="https://www.conexaomaconica.com.br/app" />,
    );

    expect(screen.getByText('Grandes conexões na palma da sua mão.')).toBeTruthy();
    expect(screen.getByText('Tradição que une! Conexão que fortalece!')).toBeTruthy();
    expect(screen.getByText('Sua próxima conexão começa aqui.')).toBeTruthy();

    const androidLinks = container.querySelectorAll(
      `a[href="${APP_OFFICIAL_LINKS.androidUrl}"]`,
    );
    const iosLinks = container.querySelectorAll(
      `a[href="${APP_OFFICIAL_LINKS.iosUrl}"]`,
    );
    expect(androidLinks.length).toBeGreaterThanOrEqual(1);
    expect(iosLinks.length).toBeGreaterThanOrEqual(1);

    // Sem APK direto
    expect(container.querySelectorAll('a[href$=".apk"]')).toHaveLength(0);

    // Sem emojis
    expect(/[\u{1F300}-\u{1FAFF}]/u.test(container.textContent || '')).toBe(false);

    // Analytics: page view + cliques
    expect(mockGtag).toHaveBeenCalledWith(
      'event',
      'app_landing_view',
      expect.objectContaining({ page_path: '/app' }),
    );

    fireEvent.click(androidLinks[0]!);
    expect(mockGtag).toHaveBeenCalledWith(
      'event',
      'app_download_click_android',
      expect.objectContaining({ page_path: '/app' }),
    );

    fireEvent.click(iosLinks[0]!);
    expect(mockGtag).toHaveBeenCalledWith(
      'event',
      'app_download_click_ios',
      expect.objectContaining({ page_path: '/app' }),
    );
  });

  it('compartilha via fallback clipboard quando navigator.share não está disponível e inclui /app no sitemap', () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    render(<AppDownloadView canonicalUrl="https://www.conexaomaconica.com.br/app" />);
    const shareBtn = screen.getAllByRole('button', { name: /Compartilhar/i })[0]!;
    fireEvent.click(shareBtn);
    expect(writeTextMock).toHaveBeenCalledWith('https://www.conexaomaconica.com.br/app');
    expect(mockGtag).toHaveBeenCalledWith(
      'event',
      'app_share_click',
      expect.objectContaining({ page_path: '/app' }),
    );

    const sitemap = buildStaticSitemapEntries(null, null, false);
    expect(sitemap.some((entry) => entry.url.endsWith('/app'))).toBe(true);
  });
});

