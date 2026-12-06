import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockState = {
  failDeleteSecondaryCategories: false,
  failUpsertSecondaryCategories: false,
  failInvoicePaymentUpdate: false,
  failOnboardingAttrUpsert: false,
  failOnboardingBusinessUpdate: false,
  webhookAlreadyProcessed: false,
  failWebhookEventsQuery: false,
  upsertSecondaryCalled: false,
  businessesUpdatedToPaid: false,
};

function createChain(table: string) {
  let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  let shouldThrow = false;
  const chain: any = {
    select: () => chain,
    insert: () => {
      op = 'insert';
      return chain;
    },
    update: (payload: Record<string, unknown>) => {
      op = 'update';
      if (table === 'businesses' && payload?.commercial_status === 'pagamento_confirmado') {
        mockState.businessesUpdatedToPaid = true;
      }
      return chain;
    },
    upsert: () => {
      op = 'upsert';
      if (table === 'business_categories') mockState.upsertSecondaryCalled = true;
      return chain;
    },
    delete: () => {
      op = 'delete';
      return chain;
    },
    eq: () => chain,
    neq: () => chain,
    or: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    throwOnError: () => {
      shouldThrow = true;
      return chain;
    },
    maybeSingle: () => {
      if (table === 'businesses') {
        if (mockState.failOnboardingBusinessUpdate) {
          return Promise.resolve({ data: null, error: null });
        }
        return Promise.resolve({
          data: {
            id: 'biz-fail-1',
            tenant_id: 'ten-1',
            owner_id: 'usr-1',
            name: 'Empresa Teste',
            slug: 'empresa-teste',
            plan_tier: 'acacia',
            commercial_status: 'contrato_assinado',
          },
          error: null,
        });
      }
      if (table === 'business_commercial_terms') {
        return Promise.resolve({
          data: { id: 'term-1', payment_method: 'permuta_100', amount_cents: 0 },
          error: null,
        });
      }
      if (table === 'payment_webhook_events') {
        if (mockState.failWebhookEventsQuery) {
          return Promise.resolve({ data: null, error: { message: 'db connection lost' } });
        }
        return Promise.resolve({
          data: mockState.webhookAlreadyProcessed ? { id: 'evt-row-1', status: 'processed' } : null,
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    },
    single: () => {
      if (table === 'businesses' && (op === 'update' || op === 'insert') && mockState.failOnboardingBusinessUpdate) {
        return Promise.resolve({ data: null, error: { message: 'businesses write timeout' } });
      }
      return Promise.resolve({
        data: { id: 'biz-fail-1', tenant_id: 'ten-1', owner_id: 'usr-1', slug: 'empresa-teste' },
        error: null,
      });
    },
    then: (resolve: (val: unknown) => void, reject?: (err: unknown) => void) => {
      if (table === 'business_categories' && op === 'delete' && mockState.failDeleteSecondaryCategories) {
        return resolve({ data: null, error: { message: 'permission denied on business_categories' } });
      }
      if (table === 'business_categories' && op === 'upsert' && mockState.failUpsertSecondaryCategories) {
        return resolve({ data: null, error: { message: 'constraint violation on business_categories' } });
      }
      if (table === 'invoices' && op === 'update' && mockState.failInvoicePaymentUpdate) {
        return resolve({ data: null, error: { message: 'invoices deadlock' } });
      }
      if (table === 'business_attributes' && op === 'upsert' && mockState.failOnboardingAttrUpsert) {
        return resolve({ data: null, error: { message: 'attributes constraint error' } });
      }
      if (table === 'businesses' && op === 'update' && mockState.failOnboardingBusinessUpdate) {
        const err = { message: 'businesses write timeout' };
        if (shouldThrow && reject) return reject(new Error(err.message));
        return resolve({ data: null, error: err });
      }
      if (table === 'categories') {
        return resolve({ data: [{ id: 'cat-sec-1', name: 'Consultoria' }], error: null });
      }
      return resolve({ data: [], error: null });
    },
  };
  return chain;
}

const mockClient = {
  auth: {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: 'usr-1', email: 'admin@cm.com.br' } },
      error: null,
    }),
  },
  rpc: vi.fn().mockImplementation((fn: string) => {
    if (fn === 'has_platform_admin_access') return Promise.resolve({ data: true, error: null });
    return Promise.resolve({ data: null, error: null });
  }),
  from: (table: string) => createChain(table),
};

vi.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }),
}));
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock('@/lib/supabase/server', () => ({
  createServerSideClient: vi.fn().mockImplementation(() => Promise.resolve(mockClient)),
  resolveTenantIdServer: vi.fn().mockResolvedValue('ten-1'),
}));
vi.mock('@/lib/supabase/service-role', () => ({
  createServiceRoleClient: vi.fn().mockImplementation(() => mockClient),
}));

import {
  updateAdminBusinessDetailsAction,
  confirmAdminPermutaOrParceriaPaymentAction,
} from '@/lib/admin/admin-businesses-service';
import { saveStepDataAction } from '@/lib/onboarding/onboarding-server-state';
import { reconcileCommercialPaymentWebhook } from '@/lib/payment/commercial-onboarding-webhook-service';

describe('CI-3 — Comportamento sob Falha de Persistência (12 Gravações Silenciosas)', () => {
  beforeEach(() => {
    mockState.failDeleteSecondaryCategories = false;
    mockState.failUpsertSecondaryCategories = false;
    mockState.failInvoicePaymentUpdate = false;
    mockState.failOnboardingAttrUpsert = false;
    mockState.failOnboardingBusinessUpdate = false;
    mockState.webhookAlreadyProcessed = false;
    mockState.failWebhookEventsQuery = false;
    mockState.upsertSecondaryCalled = false;
    mockState.businessesUpdatedToPaid = false;
  });

  it('admin: aborta e retorna erro explícito quando falha ao limpar categorias secundárias', async () => {
    mockState.failDeleteSecondaryCategories = true;
    const res = await updateAdminBusinessDetailsAction('biz-fail-1', {
      name: 'Empresa Teste',
      secondary_category_ids: ['cat-sec-1'],
    });
    expect(res.success).toBe(false);
    expect(res.error).toContain('Falha ao limpar categorias secundárias');
    expect(mockState.upsertSecondaryCalled).toBe(false);
  });

  it('admin: retorna erro explícito quando falha upsert de categoria secundária', async () => {
    mockState.failUpsertSecondaryCategories = true;
    const res = await updateAdminBusinessDetailsAction('biz-fail-1', {
      name: 'Empresa Teste',
      secondary_category_ids: ['cat-sec-1'],
    });
    expect(res.success).toBe(false);
    expect(res.error).toContain('Falha ao salvar categoria secundária');
  });

  it('admin: falha parcial na baixa de fatura após pagamento_confirmado preserva empresa e registra warning', async () => {
    mockState.failInvoicePaymentUpdate = true;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await confirmAdminPermutaOrParceriaPaymentAction('biz-fail-1', 'Permuta validada');
    expect(mockState.businessesUpdatedToPaid).toBe(true);
    expect(res.success).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Falha ao baixar fatura'),
      expect.stringContaining('invoices deadlock')
    );
    warnSpy.mockRestore();
  });

  it('onboarding: falha auxiliar em business_attributes registra warning sem corromper o fluxo', async () => {
    mockState.failOnboardingAttrUpsert = true;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await saveStepDataAction({
      step: 4,
      businessId: 'biz-fail-1',
      data: { planCode: 'acacia', paymentMethod: 'pix' },
    });
    expect(res.success).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Falha ao salvar preferred_payment_method'),
      expect.stringContaining('attributes constraint error')
    );
    warnSpy.mockRestore();
  });

  it('onboarding: falha na gravação principal de businesses no passo 2 retorna erro sem sucesso indevido', async () => {
    mockState.failOnboardingBusinessUpdate = true;
    const res = await saveStepDataAction({
      step: 2,
      data: {
        tradingName: 'Empresa Teste',
        legalName: 'Empresa Teste Ltda',
        cnpj: '11222333000181',
        phone: '11999990000',
      },
    });
    expect(res.success).toBe(false);
  });

  it('webhook comercial: garante falha segura sem conciliação indevida quando cobrança não é localizada', async () => {
    const res = await reconcileCommercialPaymentWebhook(
      {
        id: 'evt_missing_1',
        event: 'PAYMENT_CONFIRMED',
        payment: { id: 'pay_missing_123', status: 'CONFIRMED', externalReference: 'biz-fail-1' },
      },
      'evt_missing_1',
      mockClient
    );
    expect(res.reconciled).toBe(false);
    expect(mockState.businessesUpdatedToPaid).toBe(false);
  });
});
