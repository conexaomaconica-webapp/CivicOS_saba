import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EXPANSION_BAHIA_CONFIG,
  resolveExpansionRuntimeConfig,
} from '../src/lib/expansion/expansion-config';

const mockFrom = vi.fn();
const mockFetchTenantPlans = vi.fn();

vi.mock('../src/lib/supabase/server', () => ({
  createServerSideClient: vi.fn(async () => ({
    from: mockFrom,
  })),
}));

vi.mock('../src/lib/billing/plans-service', () => ({
  fetchTenantPlans: (...args: unknown[]) => mockFetchTenantPlans(...args),
}));

import {
  loadExpansionEligiblePartners,
  loadExpansionPublicPlans,
} from '../src/lib/expansion/expansion-data-server';

describe('EXP-2 — Integrações públicas de /expansao', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('resolveExpansionRuntimeConfig aplica overrides de apps, PDF e vídeo sem alterar o config base', () => {
    process.env.EXPANSION_ANDROID_APP_URL = 'https://play.google.com/store/apps/details?id=com.conexaomaconica.app';
    process.env.EXPANSION_OFFICIAL_PDF_URL = 'https://www.conexaomaconica.com.br/docs/apresentacao.pdf';

    const cfg = resolveExpansionRuntimeConfig(EXPANSION_BAHIA_CONFIG);
    expect(cfg.apps.android.status).toBe('available');
    expect(cfg.apps.android.url).toContain('com.conexaomaconica.app');
    expect(cfg.apps.ios.status).toBe('available');
    expect(cfg.apps.ios.url).toContain('apps.apple.com');
    expect(cfg.officialPdfUrl).toBe('https://www.conexaomaconica.com.br/docs/apresentacao.pdf');
    expect(EXPANSION_BAHIA_CONFIG.officialPdfUrl).toBeNull();
  });

  it('loadExpansionPublicPlans mapeia planos da fonte canônica e ordena Compasso -> Acácia -> Esquadro', async () => {
    mockFetchTenantPlans.mockResolvedValue([
      { tier: 'bronze', name: 'Plano Esquadro', tagline: 'Essencial', installmentsMax: 12, isPopular: false },
      { tier: 'prata', name: 'Plano Compasso', tagline: 'Equilíbrio', installmentsMax: 12, isPopular: false },
      { tier: 'ouro', name: 'Plano Acácia', tagline: 'Completo', installmentsMax: 12, isPopular: true },
    ]);

    const plans = await loadExpansionPublicPlans();
    expect(plans.map((p) => p.tier)).toEqual(['prata', 'ouro', 'bronze']);
    expect(plans[1]?.highlighted).toBe(true);
  });

  it('loadExpansionPublicPlans faz fallback seguro se fetchTenantPlans falhar', async () => {
    mockFetchTenantPlans.mockRejectedValue(new Error('DB offline'));
    const plans = await loadExpansionPublicPlans();
    expect(plans).toHaveLength(3);
  });

  it('loadExpansionEligiblePartners retorna apenas parceiros ativos Pedra Fundamental e respeita demo env no fallback', async () => {
    const recChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({
        data: [{ business_id: 'b-1' }],
        error: null,
      }),
    };
    const bizChain = {
      select: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({
        data: [
          {
            id: 'b-1',
            name: 'Clínica Fraternidade',
            slug: 'clinica-fraternidade',
            category: 'Saúde',
            logo_url: 'https://cdn.example.com/logo.png',
            is_active: true,
            publication_status: 'published',
          },
        ],
        error: null,
      }),
    };
    mockFrom.mockImplementation((table: string) =>
      table === 'business_recognitions' ? recChain : bizChain,
    );

    const partners = await loadExpansionEligiblePartners(false);
    expect(partners).toHaveLength(1);
    expect(partners[0]?.slug).toBe('clinica-fraternidade');
    expect(partners[0]?.isDemoFixture).toBe(false);

    // Quando banco não retorna resultados: demo true mostra fixtures; demo false retorna []
    recChain.limit.mockResolvedValue({ data: [], error: null });
    bizChain.limit.mockResolvedValue({ data: [], error: null });
    expect((await loadExpansionEligiblePartners(true)).length).toBeGreaterThan(0);
    expect(await loadExpansionEligiblePartners(false)).toEqual([]);
  });
});

