import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * PORTAL-10K — Suíte Comportamental Obrigatória (12 Cenários)
 * Cobre identidade, titularidade, vínculo maçônico, pagamentos Pix, pré-visualização admin e bloqueios.
 */

const TENANT_ID = '00000000-0000-4000-8000-000000000010';
const TENANT_OTHER = '00000000-0000-4000-8000-000000000020';

const state = {
  authUser: { id: 'usr-adv-1', email: 'anunciante@empresa.com', user_metadata: { name: 'João Anunciante' } } as any,
  profileRole: 'anunciante' as string,
  profileTenantId: TENANT_ID,
  ownedBusinesses: [] as any[],
  memberBusinesses: [] as any[],
  allBusinesses: [] as any[],
  masonicLink: null as any,
  contractRes: { contract: null, acceptance: null } as any,
  invoices: [] as any[],
  payments: [] as any[],
  commercialTerms: null as any,
  notifications: [] as any[],
  responsibles: [] as any[],
  profilesById: {} as Record<string, any>,
};

function createChain(table: string) {
  const filters: Record<string, unknown> = {};
  const chain: any = {
    select: () => chain,
    eq: (col: string, val: unknown) => {
      filters[col] = val;
      return chain;
    },
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: () => {
      if (table === 'businesses') {
        const id = filters.id as string | undefined;
        const found =
          state.allBusinesses.find((b) => b.id === id) ||
          state.ownedBusinesses[0] ||
          state.allBusinesses[0] ||
          null;
        return Promise.resolve({ data: found, error: null });
      }
      if (table === 'profiles') {
        const id = (filters.id as string) || state.authUser?.id;
        return Promise.resolve({
          data: state.profilesById[id] ?? {
            id,
            role: state.profileRole,
            tenant_id: state.profileTenantId,
            name: state.profileRole === 'platform_admin' ? 'Admin Plataforma' : 'João Anunciante',
            email: state.profileRole === 'platform_admin' ? 'admin@cm.com' : 'anunciante@empresa.com',
            avatar_url: state.profileRole === 'platform_admin' ? '/admin-avatar.png' : '/adv-avatar.png',
          },
          error: null,
        });
      }
      if (table === 'business_responsibles') {
        return Promise.resolve({ data: state.responsibles[0] ?? null, error: null });
      }
      if (table === 'business_masonic_links') {
        return Promise.resolve({ data: state.masonicLink, error: null });
      }
      if (table === 'invoices') {
        return Promise.resolve({ data: state.invoices[0] ?? null, error: null });
      }
      if (table === 'payments') {
        return Promise.resolve({ data: state.payments[0] ?? null, error: null });
      }
      if (table === 'business_commercial_terms') {
        return Promise.resolve({ data: state.commercialTerms, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    then: (resolve: (val: unknown) => void) => {
      if (table === 'businesses') {
        if (filters.owner_id) {
          return resolve({
            data: state.ownedBusinesses.filter((b) => b.owner_id === filters.owner_id),
            error: null,
          });
        }
        return resolve({ data: state.allBusinesses, error: null });
      }
      if (table === 'business_members') {
        return resolve({ data: state.memberBusinesses, error: null });
      }
      if (table === 'invoices') {
        return resolve({ data: state.invoices, error: null });
      }
      if (table === 'payments') {
        return resolve({ data: state.payments, error: null });
      }
      if (table === 'operational_notifications') {
        const rec = filters.recipient_id;
        const rows = state.notifications.filter((n) => !rec || n.recipient_id === rec);
        return resolve({ data: rows, count: rows.length, error: null });
      }
      return resolve({ data: [], count: 0, error: null });
    },
  };
  return chain;
}

const mockSupabase = {
  auth: {
    getUser: vi.fn().mockImplementation(() => Promise.resolve({ data: { user: state.authUser }, error: null })),
  },
  from: (table: string) => createChain(table),
  rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
};

vi.mock('@/lib/member/profile-access-service', () => ({
  getProfileAuthorization: vi.fn().mockImplementation(async (_sb: unknown, userId: string) => ({
    id: userId,
    role: state.profileRole,
    tenant_id: state.profileTenantId,
    email: state.authUser?.email ?? null,
  })),
}));
vi.mock('@/lib/supabase/server', () => ({
  createServerSideClient: vi.fn().mockImplementation(() => Promise.resolve(mockSupabase)),
}));
vi.mock('@/lib/supabase/service-role', () => ({
  createServiceRoleClient: vi.fn().mockImplementation(() => mockSupabase),
}));
vi.mock('@/lib/contracts/contract-signature-status', () => ({
  resolveSignedBusinessContract: vi.fn().mockImplementation(() => Promise.resolve(state.contractRes)),
}));
vi.mock('@/app/actions/contract-actions', () => ({
  getSignedContractSnapshotAction: vi.fn().mockResolvedValue({ success: false }),
}));
vi.mock('@/lib/billing/plans-service', () => ({
  fetchTenantPlans: vi.fn().mockResolvedValue([]),
  getCanonicalPlanByCode: vi.fn((c: string) => ({ code: c, name: `Plano ${c}`, tagline: 'Plano oficial', annualPriceCents: 120000, features: [] })),
  getCommercialPlanName: vi.fn((c: string) => `Plano ${c}`),
  normalizeCanonicalPlanCode: vi.fn((c: string) => (c === 'ouro' || c === 'acacia' ? 'acacia' : c === 'prata' || c === 'compasso' ? 'compasso' : 'esquadro')),
}));
vi.mock('@/lib/advertiser/advertiser-renewal', () => ({
  resolveAdvertiserRenewalDate: vi.fn().mockResolvedValue(null),
  formatAdvertiserRenewalDate: vi.fn(() => '10/12/2027'),
}));

import { resolveAdvertiserPortalContext } from '@/lib/advertiser/advertiser-access';
import {
  deriveAdvertiserContractingState,
  normalizeMasonicLinkStatus,
  resolveAdvertiserContractingState,
  isRouteAllowedDuringContracting,
} from '@/lib/advertiser/advertiser-contracting-state';
import { getAdvertiserPlanBillingDTOAction } from '@/lib/advertiser/advertiser-billing-service';
import { getAdvertiserNotificationsDTOAction, markNotificationAsReadAction } from '@/lib/advertiser/advertiser-notifications-service';
import { deriveCanonicalBillingStatus } from '@/lib/payment/canonical-billing-status';
import { buildAdvertiserGuideHref } from '@/lib/advertiser/advertiser-guide-link';

describe('PORTAL-10K — Identidade, Titularidade, Vínculo, Pagamentos Pix e Isolamento', () => {
  beforeEach(() => {
    state.authUser = { id: 'usr-adv-1', email: 'anunciante@empresa.com', user_metadata: { name: 'João Anunciante' } };
    state.profileRole = 'anunciante';
    state.profileTenantId = 'ten-1';
    state.ownedBusinesses = [];
    state.memberBusinesses = [];
    state.allBusinesses = [];
    state.masonicLink = null;
    state.contractRes = { contract: null, acceptance: null };
    state.invoices = [];
    state.payments = [];
    state.commercialTerms = null;
    state.notifications = [];
    state.responsibles = [];
    state.profilesById = {};
  });

  it('Cenário 1 & 4: empresa com vínculo approved e pagamento Pix vinculado via invoice_id é reconhecida em contratação, pagamentos e plano', async () => {
    const biz = {
      id: 'biz-pix-1',
      tenant_id: TENANT_ID,
      owner_id: 'usr-adv-1',
      name: 'Pix Anunciante Ltda',
      slug: 'pix-anunciante',
      plan_tier: 'acacia',
      commercial_status: 'pagamento_confirmado',
      publication_status: 'draft',
      is_active: true,
    };
    state.ownedBusinesses = [biz];
    state.allBusinesses = [biz];
    state.masonicLink = { status: 'approved' };
    state.contractRes = { contract: { id: 'ctr-1', status: 'signed' }, acceptance: { id: 'acc-1' } };
    state.invoices = [
      {
        id: 'inv-pix-1',
        business_id: 'biz-pix-1',
        invoice_number: 'INV-PIX-1',
        amount_due: 1200,
        amount_paid: 1200,
        status: 'paid',
        payment_method: 'pix',
        paid_at: new Date().toISOString(),
      },
    ];
    state.payments = [
      {
        id: 'pay-pix-1',
        invoice_id: 'inv-pix-1',
        amount: 1200,
        payment_method: 'pix',
        status: 'paid',
        paid_at: new Date().toISOString(),
      },
    ];

    const contractState = await resolveAdvertiserContractingState();
    expect(contractState?.masonicStatus).toBe('verified');
    expect(contractState?.billingStatus).toBe('paid');
    expect(contractState?.isPortalActive).toBe(true);
    expect(contractState?.status).toBe('active');
    expect(contractState?.steps[3]?.state).toBe('completed');

    const billing = await getAdvertiserPlanBillingDTOAction();
    expect(billing.is_empty).toBe(false);
    expect(billing.business?.id).toBe('biz-pix-1');
    expect(billing.plan?.payment_method_summary).toBe('PIX');
    expect(billing.invoices[0]?.status).toBe('paid');
  });

  it('Cenário 4b: fatura Pix com status paid e publication_status draft (sem registro em payments) marca etapa 4 como concluída', async () => {
    const biz = {
      id: 'biz-pix-only',
      tenant_id: TENANT_ID,
      owner_id: 'usr-adv-1',
      name: 'Empresa Pix Draft Ltda',
      slug: 'empresa-pix-draft',
      plan_tier: 'acacia',
      commercial_status: 'aguardando_pagamento',
      publication_status: 'draft',
      is_active: true,
    };
    state.ownedBusinesses = [biz];
    state.allBusinesses = [biz];
    state.masonicLink = { status: 'approved' };
    state.contractRes = { contract: { id: 'ctr-2', status: 'signed' }, acceptance: null };
    state.invoices = [
      {
        id: 'inv-pix-only',
        business_id: 'biz-pix-only',
        invoice_number: 'INV-PIX-ONLY',
        amount_due: 1200,
        amount_paid: 1200,
        status: 'paid',
        payment_method: 'pix',
        paid_at: new Date().toISOString(),
      },
    ];
    state.payments = [];

    const contractState = await resolveAdvertiserContractingState();
    expect(contractState?.billingStatus).toBe('paid');
    expect(contractState?.status).toBe('active');
    expect(contractState?.steps[3]?.state).toBe('completed');
    expect(deriveCanonicalBillingStatus({ invoiceStatus: 'open', paymentStatus: 'confirmed', hasInvoices: true }).status).toBe('paid');
  });

  it('preserva a sessão administrativa e oculta o perfil do admin quando falta o responsável', async () => {
    state.authUser = { id: 'admin', email: 'admin@example.test', user_metadata: {} };
    state.profileRole = 'platform_admin';
    state.ownedBusinesses = [{ id: 'draft', owner_id: 'admin', tenant_id: TENANT_ID }];
    const ctx = await resolveAdvertiserPortalContext(mockSupabase, 'admin', 'draft');
    expect(ctx.sessionActor.userId).toBe('admin');
    expect(ctx.advertiserAccount).toMatchObject({
      source: 'none', userId: null, name: null, email: null, phone: null, ownerIsAdminConflict: true,
    });
  });

  it('Cenário 5 & 9: admin em pré-visualização preserva sessão admin e exibe identidade real do anunciante (nunca dados do admin)', async () => {
    state.authUser = { id: 'usr-admin-1', email: 'admin@cm.com', user_metadata: { name: 'Admin Criador' } };
    state.profileRole = 'platform_admin';
    const biz = {
      id: 'biz-client-1',
      tenant_id: TENANT_ID,
      owner_id: 'usr-adv-real',
      name: 'Empresa do Cliente',
      slug: 'empresa-cliente',
      plan_tier: 'compasso',
      commercial_status: 'pagamento_confirmado',
      publication_status: 'published',
      is_active: true,
    };
    state.allBusinesses = [biz];
    state.profilesById['usr-adv-real'] = {
      id: 'usr-adv-real',
      role: 'anunciante',
      name: 'Maria Anunciante',
      email: 'maria@cliente.com',
      phone: '11999998888',
      avatar_url: '/maria.png',
    };
    state.notifications = [
      { id: 'n-admin', recipient_id: 'usr-admin-1', event_type: 'system', title: 'Aviso Admin', body: 'Admin', is_read: false, created_at: new Date().toISOString() },
      { id: 'n-adv', recipient_id: 'usr-adv-real', event_type: 'payment_confirmed', title: 'Pix Confirmado', body: 'Pagamento ok', is_read: false, created_at: new Date().toISOString() },
    ];

    const ctx = await resolveAdvertiserPortalContext(mockSupabase, 'usr-admin-1', 'biz-client-1');
    expect(ctx.isAdminPreview).toBe(true);
    expect(ctx.sessionActor.email).toBe('admin@cm.com');
    expect(ctx.advertiserAccount.name).toBe('Maria Anunciante');
    expect(ctx.advertiserAccount.email).toBe('maria@cliente.com');
    expect(ctx.advertiserAccount.avatarUrl).toBe('/maria.png');

    const notifs = await getAdvertiserNotificationsDTOAction('biz-client-1');
    expect(notifs.isAdminPreview).toBe(true);
    expect(notifs.notifications.map((n) => n.title)).toEqual(['Pix Confirmado']);

    const markRes = await markNotificationAsReadAction('n-adv');
    expect(markRes.success).toBe(false);
  });

  it('Cenário 6: usuário com múltiplas empresas exige seleção explícita em pagamentos', async () => {
    state.ownedBusinesses = [
      { id: 'b1', tenant_id: TENANT_ID, owner_id: 'usr-adv-1', name: 'Empresa A', slug: 'a' },
      { id: 'b2', tenant_id: TENANT_ID, owner_id: 'usr-adv-1', name: 'Empresa B', slug: 'b' },
    ];
    state.allBusinesses = [...state.ownedBusinesses];

    const billing = await getAdvertiserPlanBillingDTOAction();
    expect(billing.requires_selection).toBe(true);
    expect(billing.available_businesses).toHaveLength(2);
  });

  it('Cenário 7: usuário comum não acessa empresa de outro anunciante ou tenant mesmo passando businessId', async () => {
    const foreignBiz = {
      id: 'biz-foreign',
      tenant_id: TENANT_OTHER,
      owner_id: 'usr-other',
      name: 'Empresa Terceiro',
      slug: 'terceiro',
    };
    state.allBusinesses = [foreignBiz];
    state.ownedBusinesses = [];

    const ctx = await resolveAdvertiserPortalContext(mockSupabase, 'usr-adv-1', 'biz-foreign');
    expect(ctx.business).toBeNull();
    expect(ctx.isAdminPreview).toBe(false);
  });

  it('Cenário 8 & 10: normalização de vínculo diferencia approved/active, rejected, pending e none (sem fallback pendente cego)', () => {
    expect(normalizeMasonicLinkStatus('approved')).toBe('verified');
    expect(normalizeMasonicLinkStatus('active')).toBe('verified');
    expect(normalizeMasonicLinkStatus('verified')).toBe('verified');
    expect(normalizeMasonicLinkStatus('rejected')).toBe('rejected');
    expect(normalizeMasonicLinkStatus(null, 'pagamento_confirmado', 'draft')).toBe('verified');
    expect(normalizeMasonicLinkStatus(null, 'pre_cadastro', 'draft')).toBe('none');

    const legacyState = deriveAdvertiserContractingState({
      businessId: 'biz-legacy',
      tenantId: 'ten-1',
      businessName: 'Legado Pedra',
      businessSlug: 'legado',
      planTier: 'acacia',
      publicationStatus: 'published',
      isActive: true,
      hasAdministrativeException: true,
      isPedraFundamental: true,
    });
    expect(legacyState.isPortalActive).toBe(true);
    expect(legacyState.masonicStatus).toBe('verified');
  });

  it('Cenário 12: anunciante em contratação é bloqueado de rotas restritas de edição', () => {
    expect(isRouteAllowedDuringContracting('/anunciante')).toBe(true);
    expect(isRouteAllowedDuringContracting('/anunciante/pagamentos')).toBe(true);
    expect(isRouteAllowedDuringContracting('/anunciante/empresa')).toBe(false);
    expect(isRouteAllowedDuringContracting('/anunciante/conteudo/servicos')).toBe(false);
  });

  it('Cenário 13: buildAdvertiserGuideHref abre modo preview & aprovação quando empresa não está publicada', () => {
    expect(buildAdvertiserGuideHref({ slug: 'minha-empresa', isPublished: false })).toBe(
      '/guia/minha-empresa?preview=true',
    );
    expect(buildAdvertiserGuideHref({ slug: '', businessId: 'biz-uuid-123', isPublished: false })).toBe(
      '/guia/biz-uuid-123?preview=true',
    );
    expect(buildAdvertiserGuideHref({ slug: 'minha-empresa', isPublished: true })).toBe(
      '/guia/minha-empresa',
    );
    expect(buildAdvertiserGuideHref({ slug: 'minha-empresa', publicationStatus: 'draft' })).toBe(
      '/guia/minha-empresa?preview=true',
    );
    expect(buildAdvertiserGuideHref({ slug: 'minha-empresa', publicationStatus: 'published' })).toBe(
      '/guia/minha-empresa',
    );
  });
});

