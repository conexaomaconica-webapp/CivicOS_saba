import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockFindAdvertiserBusiness = vi.fn();
const mockFindOwnBusinessById = vi.fn();
const mockResolveCanonicalAdminTenant = vi.fn();

const mockBusinessRow = {
  id: 'biz-pending',
  tenant_id: 'tenant-1',
  name: 'Oficina em Análise',
  slug: 'oficina-em-analise',
  plan_tier: 'ouro',
  commercial_status: 'pre_cadastro',
  publication_status: 'pending_review',
  is_active: true,
};

function makeEmptyChain() {
  const chain: any = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    not: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    maybeSingle: vi.fn(async () => ({ data: null, error: null })),
    single: vi.fn(async () => ({ data: null, error: null })),
    insert: vi.fn(async () => ({ error: null })),
    update: vi.fn(() => chain),
  };
  return chain;
}

vi.mock('../src/lib/supabase/server', () => ({
  createServerSideClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: () => makeEmptyChain(),
  })),
}));

vi.mock('../src/lib/supabase/service-role', () => ({
  createServiceRoleClient: () => null,
}));

vi.mock('../src/lib/advertiser/advertiser-access', () => ({
  findAdvertiserBusiness: (...args: unknown[]) => mockFindAdvertiserBusiness(...args),
  findOwnBusinessById: (...args: unknown[]) => mockFindOwnBusinessById(...args),
  resolveAdvertiserPortalContext: async (...args: unknown[]) => ({
    business: await mockFindAdvertiserBusiness(...args),
    availableBusinesses: [],
    requiresSelection: false,
    isAdminPreview: false,
    sessionActor: { userId: 'user-1', email: null, role: 'anunciante', isPlatformAdmin: false },
    advertiserAccount: { userId: 'user-1', name: null, email: null, phone: null, avatarUrl: null, city: null, state: null, source: 'none' },
  }),
}));

vi.mock('../src/lib/admin/admin-tenant-context', () => ({
  resolveCanonicalAdminTenant: () => mockResolveCanonicalAdminTenant(),
}));

import { updateAdvertiserProfileFieldsAction } from '../src/lib/advertiser/advertiser-profile-service';
import { saveAdvertiserServiceAction } from '../src/lib/advertiser/advertiser-content-service';
import { signAdvertiserContractFromPortalAction } from '../src/lib/advertiser/advertiser-contract-service';
import { getAdminContractingFunnel } from '../src/lib/admin/admin-contracting-funnel-service';
import { lookupRedemptionByCodeAction } from '../src/lib/advertiser/benefit-validation-service';
import { createOrReusePortalCheckoutAction } from '../src/lib/advertiser/advertiser-portal-checkout';

describe('PORTAL-6 — Bloqueios Server-Side, Assinatura e Funil Admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockFindAdvertiserBusiness.mockResolvedValue(mockBusinessRow);
    mockFindOwnBusinessById.mockResolvedValue(mockBusinessRow);
  });

  it('bloqueia mutação de perfil e criação de serviço quando contratação ainda não está ativa', async () => {
    const profileRes = await updateAdvertiserProfileFieldsAction({
      business_id: 'biz-pending',
      description: 'Tentativa de bypass',
    });
    expect(profileRes.success).toBe(false);
    expect(profileRes.message).toContain('CONTRACTING_PORTAL_RESTRICTED');

    const serviceRes = await saveAdvertiserServiceAction({
      business_id: 'biz-pending',
      title: 'Serviço bloqueado',
    });
    expect(serviceRes.success).toBe(false);
    expect(serviceRes.message).toContain('CONTRACTING_PORTAL_RESTRICTED');

    const benefitLookupRes = await lookupRedemptionByCodeAction('CM-123456');
    expect(benefitLookupRes.success).toBe(false);
    expect(benefitLookupRes.code).toBe('FORBIDDEN');
  });

  it('PORTAL-8C: bloqueia geração de checkout enquanto vínculo ou contrato não estiverem concluídos', async () => {
    const checkoutRes = await createOrReusePortalCheckoutAction({
      businessId: 'biz-pending',
      paymentMethod: 'pix',
    });
    expect(checkoutRes.success).toBe(false);
    expect(checkoutRes.message).toMatch(/vínculo maçônico/i);
  });

  it('bloqueia assinatura pelo portal se o vínculo maçônico não estiver aprovado', async () => {
    const signRes = await signAdvertiserContractFromPortalAction('contract-1');
    expect(signRes.success).toBe(false);
    expect(signRes.message).toMatch(/vínculo maçônico/i);
  });

  it('bloqueia acesso ao funil administrativo para usuários sem permissão', async () => {
    mockResolveCanonicalAdminTenant.mockRejectedValue(
      new Error('FORBIDDEN: Requer acesso de admin de plataforma.'),
    );
    await expect(getAdminContractingFunnel()).rejects.toThrow(/FORBIDDEN/);
  });
});

