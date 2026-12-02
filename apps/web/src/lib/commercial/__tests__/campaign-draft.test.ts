import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCampaignDraftAction, publishCampaignDraftAction, updateCampaignStatusAdminAction } from '@/app/actions/commercial-campaigns';

const { admin, client, rpc, insert, from } = vi.hoisted(() => ({
  admin: vi.fn(), client: vi.fn(), rpc: vi.fn(), insert: vi.fn(), from: vi.fn(),
}));
vi.mock('@/lib/admin/admin-tenant-context', () => ({ resolveCanonicalAdminTenant: admin }));
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: client }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

function form() {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    name: 'Campanha fictícia', planCode: 'acacia', payInFull: '1200,50', installmentTotal: '1300',
    installments: '4', durationMonths: '12', maxRedemptions: '20', startsAt: '2027-01-01',
    endsAt: '2027-01-31', tenant_id: 'outro-tenant', status: 'active', recognition_key: 'pedra_fundamental',
  })) form.set(key, value);
  return form;
}

const submit = (data = form()) => createCampaignDraftAction({ success: false, message: '' }, data);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('FEATURE_PEDRA_CAMPAIGN_ADMIN_ENABLED', 'true');
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('PEDRA_CAMPAIGN_READ_ONLY', undefined);
  admin.mockResolvedValue({ user: { id: 'admin' }, tenantId: 'tenant-verificado' });
  client.mockReturnValue({ rpc, from });
  from.mockReturnValue({ insert });
  rpc.mockResolvedValue({ data: true, error: null });
  insert.mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe('criação administrativa de campanhas', () => {
  it('publica um rascunho no canal escolhido com proteção contra edição concorrente', async () => {
    const id = '1150cf2f-82e5-41bd-b5f2-06f49d885dce';
    const updatedAt = new Date().toISOString();
    const query = {
      eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      gt: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({
          data: {
            starts_at: updatedAt, ends_at: '2099-01-01', updated_at: updatedAt,
            pay_in_full_cents: 10000, installment_total_cents: 12000, max_redemptions: 10, redeemed_count: 0,
          },
          error: null,
        })
        .mockResolvedValueOnce({ data: { id }, error: null }),
    };
    const update = vi.fn().mockReturnValue(query);
    from.mockReturnValue({ select: vi.fn().mockReturnValue(query), update });
    const data = new FormData();
    data.set('draftId', id);
    data.set('visibility', 'private_link');

    expect(await publishCampaignDraftAction({ success: false, message: '' }, data)).toMatchObject({ success: true });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: 'active', visibility: 'private_link' }));
    expect(query.eq).toHaveBeenCalledWith('updated_at', updatedAt);
    expect(query.neq).toHaveBeenCalledWith('code', 'PEDRA_FUNDAMENTAL');
  });

  it('edita apenas um rascunho geral do tenant atual', async () => {
    const id = '1150cf2f-82e5-41bd-b5f2-06f49d885dce';
    const data = form();
    data.set('draftId', id);
    const query = {
      eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id }, error: null }),
    };
    const update = vi.fn().mockReturnValue(query);
    from.mockReturnValue({ update, insert });

    expect(await submit(data)).toMatchObject({ success: true });
    expect(query.eq).toHaveBeenCalledWith('id', id);
    expect(query.eq).toHaveBeenCalledWith('status', 'draft');
    expect(query.eq.mock.calls.some(([column]) => column === 'tenant_id')).toBe(true);
    expect(query.neq).toHaveBeenCalledWith('code', 'PEDRA_FUNDAMENTAL');
    expect(update).toHaveBeenCalledWith(expect.not.objectContaining({ visibility: expect.anything() }));
    expect(insert).not.toHaveBeenCalled();
  });

  it('salva apenas um rascunho privado no tenant verificado, ignorando campos extras', async () => {
    expect(await submit()).toMatchObject({ success: true });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      tenant_id: 'tenant-verificado', status: 'draft', visibility: 'admin_only', recognition_key: null,
      plan_code: 'acacia', pay_in_full_cents: 120050, created_by: 'admin', updated_by: 'admin',
      allow_pending_completion: false, allow_admin_exception: false,
    }));
  });

  it.each([['planCode', 'ouro'], ['payInFull', '1e3'], ['startsAt', '2027-02-30'], ['endsAt', '2026-01-01']])(
    'rejeita %s inválido antes de escrever', async (name, value) => {
      const data = form();
      data.set(name, value);
      expect(await submit(data)).toMatchObject({ success: false });
      expect(insert).not.toHaveBeenCalled();
    },
  );

  it('bloqueia sessão sem autorização antes de construir cliente privilegiado', async () => {
    admin.mockRejectedValue(new Error('FORBIDDEN'));
    expect(await submit()).toMatchObject({ success: false });
    expect(client).not.toHaveBeenCalled();
  });

  it('bloqueia Preview e banco ainda fora do corte', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(await submit()).toMatchObject({ success: false });
    vi.stubEnv('VERCEL_ENV', 'production');
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await submit()).toMatchObject({ success: false });
    expect(insert).not.toHaveBeenCalled();
  });
});

it('requires explicit confirmation to reactivate a paused campaign', async () => {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'pedra', status: 'paused' }, error: null }),
  };
  from.mockReturnValue(query);
  expect(await updateCampaignStatusAdminAction({ status: 'active' })).toMatchObject({ success: false });
  expect(rpc).not.toHaveBeenCalledWith('set_pedra_campaign_status', expect.anything());

  expect(await updateCampaignStatusAdminAction({ status: 'active', confirmed: true })).toMatchObject({ success: true });
  expect(rpc).toHaveBeenCalledWith('set_pedra_campaign_status', expect.objectContaining({
    p_expected: 'paused', p_status: 'active', p_confirmed: true, p_tenant_id: 'tenant-verificado',
  }));
});
