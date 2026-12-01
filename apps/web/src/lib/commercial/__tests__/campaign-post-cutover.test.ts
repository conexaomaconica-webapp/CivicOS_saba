import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAdminAdvertiserAction } from '@/lib/admin/admin-advertiser-create-service';
import { getPedraFundamentalCampaignAdminStateAction } from '@/app/actions/commercial-campaigns';
import { getCommercialCampaignByCode, isCampaignWindowOpen } from '../campaign-availability-service';

const { resolveTenant, serviceClient } = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  serviceClient: vi.fn(),
}));
vi.mock('@/lib/admin/admin-tenant-context', () => ({ resolveCanonicalAdminTenant: resolveTenant }));
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: serviceClient }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('FEATURE_PEDRA_CAMPAIGN_ADMIN_ENABLED', undefined);
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('PEDRA_CAMPAIGN_READ_ONLY', undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe('Web after the campaign cutover', () => {
  it('does not present a failed campaign read as active', async () => {
    const campaign = await getCommercialCampaignByCode({ from: () => { throw new Error('unavailable'); } }, 'tenant');
    expect(campaign.source).toBe('fallback');
    expect(isCampaignWindowOpen(campaign)).toBe(false);
  });

  it('uses elevated reads only after admin and tenant verification', async () => {
    resolveTenant.mockRejectedValueOnce(new Error('FORBIDDEN')).mockResolvedValueOnce({ tenantId: 'tenant' });
    const query = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      maybeSingle: async () => ({ data: { id: 'campaign', tenant_id: 'tenant', status: 'paused' }, error: null }),
      limit: async () => ({ data: [], error: null }),
    };
    serviceClient.mockReturnValue({ from: () => query });

    expect(await getPedraFundamentalCampaignAdminStateAction()).toMatchObject({ success: false });
    expect(serviceClient).not.toHaveBeenCalled();
    expect(await getPedraFundamentalCampaignAdminStateAction()).toMatchObject({
      success: true, campaign: { source: 'database', status: 'paused' },
    });
    expect(query.eq).toHaveBeenCalledWith('tenant_id', 'tenant');
  });

  it('rejects a legacy promotional submission before database writes', async () => {
    const from = vi.fn();
    resolveTenant.mockResolvedValue({ tenantId: 'tenant', user: { id: 'admin' }, supabase: { from } });
    const result = await createAdminAdvertiserAction({
      tenantId: 'tenant', responsibleName: '', responsibleEmail: '', temporaryPassword: '',
      tradingName: '', legalName: '', cnpj: '', phone: '', categoryId: '',
      planCode: 'acacia_pedra_fundamental',
    });
    expect(result).toMatchObject({ success: false, error: expect.stringContaining('Plano Acácia regular') });
    expect(from).not.toHaveBeenCalled();
  });
});
