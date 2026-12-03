import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deriveAdvertiserContractingState } from '../src/lib/advertiser/advertiser-contracting-state';

const mockCreateCommercialOnboardingChargeAction = vi.fn();
const mockGetUser = vi.fn();
const mockFindAdvertiserBusiness = vi.fn();

const stateStore = {
  invoices: [] as Array<{ id: string; business_id: string; status: string; payment_url?: string; pix_copia_e_cola?: string }>,
  acceptances: [] as Array<{ id: string; contract_id: string; accepted_at: string }>,
  contractStatus: 'awaiting_signature',
  commercialStatus: 'contrato_enviado',
  notifications: [] as Array<{ type: string }>,
};

function makeStatefulDb() {
  return {
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const chain: any = {
        select: () => chain,
        eq: (k: string, v: unknown) => {
          filters[k] = v;
          return chain;
        },
        in: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          if (table === 'business_masonic_links') return { data: { status: 'verified' }, error: null };
          if (table === 'contracts') {
            return {
              data: { id: 'contract-1', business_id: 'biz-1', tenant_id: 'tenant-1', status: stateStore.contractStatus },
              error: null,
            };
          }
          if (table === 'contract_acceptances') {
            return { data: stateStore.acceptances[0] ?? null, error: null };
          }
          if (table === 'contract_snapshots') {
            return { data: { id: 'snap-1' }, error: null };
          }
          if (table === 'invoices') {
            return { data: stateStore.invoices[0] ?? null, error: null };
          }
          return { data: null, error: null };
        },
        insert: async (payload: any) => {
          if (table === 'contract_acceptances') {
            stateStore.acceptances.push({ id: 'acc-1', contract_id: payload.contract_id, accepted_at: payload.accepted_at });
          }
          if (table === 'advertiser_notifications') {
            stateStore.notifications.push({ type: payload.type });
          }
          return { error: null };
        },
        update: (payload: any) => {
          if (table === 'contracts' && payload.status) stateStore.contractStatus = payload.status;
          if (table === 'businesses' && payload.commercial_status) stateStore.commercialStatus = payload.commercial_status;
          return chain;
        },
      };
      return chain;
    },
  };
}

vi.mock('../src/lib/supabase/server', () => ({
  createServerSideClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    ...makeStatefulDb(),
  })),
}));

vi.mock('../src/lib/supabase/service-role', () => ({
  createServiceRoleClient: () => makeStatefulDb(),
}));

vi.mock('../src/lib/advertiser/advertiser-access', () => ({
  findAdvertiserBusiness: (...args: unknown[]) => mockFindAdvertiserBusiness(...args),
}));

vi.mock('../src/lib/payment/commercial-onboarding-charge-service', () => ({
  createCommercialOnboardingChargeAction: (...args: unknown[]) =>
    mockCreateCommercialOnboardingChargeAction(...args),
}));

import { signAdvertiserContractFromPortalAction } from '../src/lib/advertiser/advertiser-contract-service';
import { ensurePostSignatureCheckoutAction } from '../src/lib/advertiser/advertiser-portal-checkout';

describe('PORTAL-9 — Fluxos completos A/B, geração automática de checkout, idempotência e recuperação', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stateStore.invoices = [];
    stateStore.acceptances = [];
    stateStore.contractStatus = 'awaiting_signature';
    stateStore.commercialStatus = 'contrato_enviado';
    stateStore.notifications = [];
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockFindAdvertiserBusiness.mockResolvedValue({
      id: 'biz-1',
      tenant_id: 'tenant-1',
      name: 'Empresa Teste',
      commercial_status: 'contrato_enviado',
      preferred_payment_method: 'pix',
    });
  });

  it('Cenário A + Idempotência: assinatura pelo portal gera cobrança automática sem visitar /pagamentos e evita duplicidade', async () => {
    mockCreateCommercialOnboardingChargeAction.mockImplementation(async () => {
      stateStore.invoices.push({
        id: 'inv-auto-1',
        business_id: 'biz-1',
        status: 'pending',
        pix_copia_e_cola: '000201...',
      });
      return {
        success: true,
        data: { invoice_id: 'inv-auto-1', status: 'pending', pix_copia_e_cola: '000201...' },
      };
    });

    const firstSign = await signAdvertiserContractFromPortalAction('contract-1');
    expect(firstSign.success).toBe(true);
    expect(stateStore.contractStatus).toBe('signed');
    expect(stateStore.commercialStatus).toBe('aguardando_pagamento');
    expect(mockCreateCommercialOnboardingChargeAction).toHaveBeenCalledTimes(1);
    expect(stateStore.invoices).toHaveLength(1);

    // Assinatura simultânea / repetida não duplica aceite nem cobrança
    const secondSign = await signAdvertiserContractFromPortalAction('contract-1');
    expect(secondSign.success).toBe(true);
    expect(secondSign.alreadySigned).toBe(true);
    expect(stateStore.acceptances).toHaveLength(1);
    expect(mockCreateCommercialOnboardingChargeAction).toHaveBeenCalledTimes(1);

    // Após confirmação de pagamento pelo servidor, o portal é liberado automaticamente
    const activeAfterPaid = deriveAdvertiserContractingState({
      businessId: 'biz-1',
      tenantId: 'tenant-1',
      businessName: 'Empresa Teste',
      businessSlug: 'empresa-teste',
      masonicStatus: 'verified',
      hasContractDraft: true,
      hasSignedContract: true,
      billingStatus: 'paid',
    });
    expect(activeAfterPaid.isPortalActive).toBe(true);
  });

  it('Recuperação de falha temporária Asaas e reutilização em chamadas concorrentes', async () => {
    mockCreateCommercialOnboardingChargeAction.mockRejectedValueOnce(new Error('Asaas timeout'));

    const failedAttempt = await ensurePostSignatureCheckoutAction({
      businessId: 'biz-1',
      tenantId: 'tenant-1',
      contractId: 'contract-1',
      preferredMethod: 'pix',
    });
    expect(failedAttempt.ok).toBe(false);
    expect(failedAttempt.deferred).toBe(true);

    // Segunda tentativa recupera e gera cobrança única
    mockCreateCommercialOnboardingChargeAction.mockResolvedValueOnce({
      success: true,
      data: { invoice_id: 'inv-rec-1', status: 'pending', pix_copia_e_cola: '000201...' },
    });
    const recovered = await ensurePostSignatureCheckoutAction({
      businessId: 'biz-1',
      tenantId: 'tenant-1',
      contractId: 'contract-1',
      preferredMethod: 'pix',
    });
    expect(recovered.ok).toBe(true);
    expect(recovered.invoiceId).toBe('inv-rec-1');

    // Chamada subsequente com fatura já existente reutiliza sem chamar Asaas
    stateStore.invoices.push({ id: 'inv-rec-1', business_id: 'biz-1', status: 'pending' });
    const reused = await ensurePostSignatureCheckoutAction({
      businessId: 'biz-1',
      tenantId: 'tenant-1',
      contractId: 'contract-1',
      preferredMethod: 'pix',
    });
    expect(reused.ok).toBe(true);
    expect(reused.reused).toBe(true);
    expect(mockCreateCommercialOnboardingChargeAction).toHaveBeenCalledTimes(2);
  });

  it('Multi-empresa: empresa ativa do mesmo usuário NÃO libera outra empresa pendente', () => {
    const activeBiz = deriveAdvertiserContractingState({
      businessId: 'biz-ativa',
      tenantId: 'tenant-1',
      businessName: 'Empresa Ativa',
      businessSlug: 'empresa-ativa',
      masonicStatus: 'verified',
      hasContractDraft: true,
      hasSignedContract: true,
      billingStatus: 'paid',
    });
    const pendingBiz = deriveAdvertiserContractingState({
      businessId: 'biz-pendente',
      tenantId: 'tenant-1',
      businessName: 'Empresa Pendente',
      businessSlug: 'empresa-pendente',
      masonicStatus: 'pending',
      hasContractDraft: false,
      hasSignedContract: false,
      billingStatus: 'not_started',
    });

    expect(activeBiz.isPortalActive).toBe(true);
    expect(pendingBiz.isPortalActive).toBe(false);
  });
});

