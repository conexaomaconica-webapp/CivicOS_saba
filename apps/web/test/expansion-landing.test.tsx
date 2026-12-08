// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  EXPANSION_BAHIA_CONFIG,
  isExpansionDemoEnvironment,
  isExpansionLandingEnabled,
} from '../src/lib/expansion/expansion-config';
import { trackExpansionEvent } from '../src/lib/expansion/expansion-analytics';
import { ExpansionPageView } from '../src/components/expansao/ExpansionPageView';
import { generateMetadata } from '../src/app/expansao/page';

vi.mock('next/image', () => ({
  default: ({ alt, src, ...rest }: { alt: string; src: string;[k: string]: unknown }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={alt}
      src={typeof src === 'string' ? src : ''}
      data-testid="next-image"
      {...(rest.className ? { className: String(rest.className) } : {})}
    />
  ),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode;[k: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('EXP-1A — /expansao (feature flag, conteúdo, interações e contenção)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.EXPANSION_LANDING_ENABLED;
    delete process.env.VERCEL_ENV;
    delete process.env.NEXT_PUBLIC_EXPANSION_ANALYTICS_ACTIVE;
  });

  afterEach(() => {
    cleanup();
    process.env = originalEnv;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('respeita a flag EXPANSION_LANDING_ENABLED e mantém demo desativado em produção', () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
    expect(isExpansionLandingEnabled()).toBe(true);
    expect(isExpansionDemoEnvironment()).toBe(true);

    process.env.EXPANSION_LANDING_ENABLED = 'false';
    expect(isExpansionLandingEnabled()).toBe(false);

    process.env.EXPANSION_LANDING_ENABLED = 'true';
    process.env.VERCEL_ENV = 'preview';
    expect(isExpansionLandingEnabled()).toBe(true);
    expect(isExpansionDemoEnvironment()).toBe(true);

    delete process.env.EXPANSION_LANDING_ENABLED;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.VERCEL_ENV = 'production';
    expect(isExpansionLandingEnabled()).toBe(true);
    expect(isExpansionDemoEnvironment()).toBe(false);

    process.env.EXPANSION_LANDING_ENABLED = 'false';
    expect(isExpansionLandingEnabled()).toBe(false);
  });

  it('renderiza todas as 12 seções sem usar o termo proibido "comunidade" e sem URLs fictícias de app', () => {
    const { container } = render(
      <ExpansionPageView
        config={EXPANSION_BAHIA_CONFIG}
        isDemoEnvironment={true}
        advertiseEnabled={false}
      />,
    );

    const h1s = container.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0]?.textContent).toContain('A força da nossa tradição.');

    const fullText = (container.textContent || '').toLowerCase();
    expect(fullText).not.toContain('comunidade');

    expect(screen.getByText('Estamos próximos. Precisamos estar conectados.')).toBeTruthy();
    expect(screen.getByText('Tudo o que nos conecta, em um só lugar.')).toBeTruthy();
    expect(screen.getByText('Um propósito que se tornou realidade.')).toBeTruthy();
    expect(screen.getByText('A Conexão Maçônica na palma da sua mão.')).toBeTruthy();
    expect(screen.getByText('Toda grande construção começa com uma base sólida.')).toBeTruthy();
    expect(screen.getByText('Dê mais visibilidade ao seu negócio.')).toBeTruthy();
    expect(screen.getByText('Venerável Mestre, sua Loja pode fazer parte dessa construção.')).toBeTruthy();
    expect(screen.getByText('Uma conexão que começa na Bahia e não tem fronteiras.')).toBeTruthy();

    // Apps publicados: links oficiais de Google Play e App Store presentes
    const iosLinks = Array.from(container.querySelectorAll('a')).filter((a) =>
      a.getAttribute('href')?.includes('apps.apple.com/br/app/id6838104715'),
    );
    const androidLinks = Array.from(container.querySelectorAll('a')).filter((a) =>
      a.getAttribute('href')?.includes('play.google.com/store/apps/details?id=com.conexaomaconica.app'),
    );
    expect(iosLinks.length).toBeGreaterThanOrEqual(1);
    expect(androidLinks.length).toBeGreaterThanOrEqual(1);
  });

  it('restringe placeholders ao ambiente de homologação (isDemoEnvironment=false oculta placeholders)', () => {
    const { rerender } = render(
      <ExpansionPageView
        config={EXPANSION_BAHIA_CONFIG}
        isDemoEnvironment={true}
        advertiseEnabled={false}
      />,
    );
    expect(screen.getAllByText(/grade demonstrativa preparatória/i).length).toBeGreaterThan(0);

    rerender(
      <ExpansionPageView
        config={EXPANSION_BAHIA_CONFIG}
        isDemoEnvironment={false}
        advertiseEnabled={false}
      />,
    );
    expect(screen.queryByText(/grade demonstrativa preparatória/i)).toBeNull();
  });

  it('oculta botão de PDF quando officialPdfUrl é nulo', () => {
    render(
      <ExpansionPageView
        config={{ ...EXPANSION_BAHIA_CONFIG, officialPdfUrl: null }}
        isDemoEnvironment={true}
        advertiseEnabled={false}
      />,
    );
    expect(screen.queryByText(/Acessar apresentação em PDF/i)).toBeNull();
  });

  it('alterna CTA de planos entre Link /anunciar e fallback para formulário conforme advertiseEnabled', () => {
    const { rerender } = render(
      <ExpansionPageView
        config={EXPANSION_BAHIA_CONFIG}
        isDemoEnvironment={true}
        advertiseEnabled={false}
      />,
    );
    expect(screen.getByText('Solicitar informações sobre planos')).toBeTruthy();
    expect(screen.queryByText('Conheça os planos e valores')).toBeNull();

    rerender(
      <ExpansionPageView
        config={EXPANSION_BAHIA_CONFIG}
        isDemoEnvironment={true}
        advertiseEnabled={true}
      />,
    );
    const link = screen.getByText('Conheça os planos e valores').closest('a');
    expect(link?.getAttribute('href')).toBe('/anunciar');
  });

  it('alterna campos condicionais, valida campos obrigatórios e envia para /api/expansion/interest com mensagem oficial', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    } as Response);
    render(
      <ExpansionPageView
        config={EXPANSION_BAHIA_CONFIG}
        isDemoEnvironment={true}
        advertiseEnabled={false}
      />,
    );

    const select = screen.getByLabelText(/Tipo de interesse/i) as HTMLSelectElement;
    expect(screen.getByLabelText(/Cidade ou região pretendida/i)).toBeTruthy();

    fireEvent.change(select, { target: { value: 'presentation' } });
    expect(screen.getByLabelText(/Nome da Loja/i)).toBeTruthy();
    expect(screen.getByText(/Online \(videoconferência\)/i)).toBeTruthy();

    fireEvent.change(select, { target: { value: 'advertiser' } });
    expect(screen.getByLabelText(/Nome da empresa/i)).toBeTruthy();
    expect(screen.getByLabelText(/Segmento/i)).toBeTruthy();

    // Envio vazio dispara validação local
    const form = select.closest('form')!;
    fireEvent.submit(form);
    expect(screen.getByText(/Revise os campos destacados antes de enviar/i)).toBeTruthy();

    // Preenchimento válido envia para /api/expansion/interest e exibe mensagem oficial
    fireEvent.change(screen.getByLabelText(/Nome completo/i), { target: { value: 'Irmão Teste' } });
    fireEvent.change(screen.getByLabelText(/WhatsApp/i), { target: { value: '(71) 99999-0000' } });
    fireEvent.change(screen.getByLabelText(/E-mail/i), { target: { value: 'teste@conexaomaconica.com.br' } });
    fireEvent.change(screen.getByLabelText(/^Cidade\s*\*/i), { target: { value: 'Salvador' } });
    fireEvent.change(screen.getByLabelText(/Nome da empresa/i), { target: { value: 'Empresa Exemplo' } });
    fireEvent.change(screen.getByLabelText(/Segmento/i), { target: { value: 'Tecnologia' } });
    fireEvent.click(screen.getByRole('checkbox'));

    await act(async () => {
      fireEvent.submit(form);
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/expansion/interest',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(screen.getByText(/Obrigado pelo seu interesse!/i)).toBeTruthy();
    expect(screen.getByText(/Recebemos suas informações/i)).toBeTruthy();
  });

  it('renderiza acordeão do FAQ com details/summary e usa fallback de cópia ao compartilhar sem navigator.share', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    render(
      <ExpansionPageView
        config={EXPANSION_BAHIA_CONFIG}
        isDemoEnvironment={true}
        advertiseEnabled={false}
      />,
    );

    const faqSummary = screen.getByText('1. O que é a Conexão Maçônica?');
    const faqDetails = faqSummary.closest('details')!;
    expect(faqDetails.open).toBe(false);
    fireEvent.click(faqSummary);
    expect(faqDetails.tagName.toLowerCase()).toBe('details');

    const shareBtn = screen.getByRole('button', { name: /Compartilhar com os irmãos/i });
    fireEvent.click(shareBtn);
    expect(writeTextMock).toHaveBeenCalledTimes(1);
  });

  it('bloqueia envio remoto de analytics sem NEXT_PUBLIC_EXPANSION_ANALYTICS_ACTIVE=true', () => {
    const sendBeaconMock = vi.fn();
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeaconMock, configurable: true });

    trackExpansionEvent('expansion_page_view', { test: true });
    expect(sendBeaconMock).not.toHaveBeenCalled();
  });

  it('renderiza vídeo de lançamento em autoplay mudo (como mapa conceitual) e convite institucional às Lojas Maçônicas', () => {
    const { container } = render(
      <ExpansionPageView
        config={{
          ...EXPANSION_BAHIA_CONFIG,
          heroVideoUrl: 'https://cdn.example.com/lancamento.mp4',
        }}
        isDemoEnvironment={false}
        advertiseEnabled={false}
      />,
    );

    expect(screen.queryByRole('button', { name: /Assistir vídeo oficial do lançamento/i })).toBeNull();
    const video = container.querySelector('#lancamento video') as HTMLVideoElement | null;
    expect(video).toBeTruthy();
    expect(video?.getAttribute('src')).toBe('https://cdn.example.com/lancamento.mp4');
    expect(video?.autoplay).toBe(true);
    expect(video?.loop).toBe(true);
    expect(video?.muted).toBe(true);
    expect(video?.playsInline).toBe(true);
    expect(video?.controls).toBe(true);

    const text = container.textContent || '';
    expect(text.toLowerCase()).not.toContain('comunidade');
    expect(text.toLowerCase()).not.toContain('contrapartida');
    expect(text).toContain('A Conexão Maçônica reconhece a importância das Lojas Maçônicas na preservação da nossa história');
    expect(text).toContain('sem custo de hospedagem');
    expect(text).toContain('Um espaço digital para valorizar sua Loja:');
    expect(text).toContain('Juntos, fortalecemos nossas conexões');
    expect(text).toContain('Respeito à autonomia institucional');
    expect(text).toContain('Portal exclusivo para atualização das informações');
    expect(text).toContain('Uma página institucional para sua Loja');
    expect(text).toContain('conexaomaconica.com.br/guia/lojas/...');
    expect(text).toContain('Brasão e identidade institucional');
    expect(text).toContain('História e apresentação da Loja');
    expect(text).toContain('Dias e horários das reuniões');
    expect(text).toContain('Galerias de fotos e registros históricos');

    const purposeEl = container.querySelector('#proposito')!;
    const lojasEl = container.querySelector('#lojas')!;
    const platformEl = container.querySelector('#plataforma')!;
    expect(purposeEl.compareDocumentPosition(lojasEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lojasEl.compareDocumentPosition(platformEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('exporta imagem OpenGraph e Twitter card em generateMetadata para compartilhamento no WhatsApp', async () => {
    const meta = await generateMetadata();
    expect(String(meta.title)).toContain('Expansão Nacional');
    expect(String(meta.title)).not.toContain('Expansão Bahia');
    expect(String(meta.description)).not.toContain('Expansão Bahia');
    const ogImages = Array.isArray(meta.openGraph?.images) ? meta.openGraph.images : [];
    expect(ogImages.length).toBeGreaterThan(0);
    const firstImg = ogImages[0] as { url?: string; width?: number; height?: number };
    expect(String(firstImg.url)).toContain('/expansao/opengraph-image?v=2');
    expect(firstImg.width).toBe(1200);
    expect(firstImg.height).toBe(630);
    expect((meta.twitter as { card?: string; images?: string[] } | undefined)?.card).toBe('summary_large_image');
  });

  it('não exibe card placeholder "Vitrine institucional em preparação" quando não houver parceiros no carrossel', () => {
    render(
      <ExpansionPageView
        config={EXPANSION_BAHIA_CONFIG}
        isDemoEnvironment={false}
        advertiseEnabled={false}
        partners={[]}
      />,
    );
    expect(screen.queryByText(/Vitrine institucional em preparação/i)).toBeNull();
  });
});
