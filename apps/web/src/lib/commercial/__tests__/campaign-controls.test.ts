import { afterEach, describe, expect, it, vi } from 'vitest';
import { canWriteCampaignControls, isCampaignAdminEnabled, isCampaignCutoverReady } from '../campaign-controls';

afterEach(() => vi.unstubAllEnvs());

describe('campaign rollout controls', () => {
  it('is off by default and refuses writes in Vercel Preview or explicit read-only mode', () => {
    vi.stubEnv('FEATURE_PEDRA_CAMPAIGN_ADMIN_ENABLED', undefined);
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('PEDRA_CAMPAIGN_READ_ONLY', undefined);
    expect(isCampaignAdminEnabled()).toBe(false);
    expect(canWriteCampaignControls()).toBe(false);
    vi.stubEnv('FEATURE_PEDRA_CAMPAIGN_ADMIN_ENABLED', 'true');
    expect(canWriteCampaignControls()).toBe(true);
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(canWriteCampaignControls()).toBe(false);
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('PEDRA_CAMPAIGN_READ_ONLY', 'true');
    expect(canWriteCampaignControls()).toBe(false);
  });

  it('fails closed before contraction and if the readiness RPC is unavailable', async () => {
    await expect(isCampaignCutoverReady({ rpc: async () => ({ data: false, error: null }) })).resolves.toBe(false);
    await expect(isCampaignCutoverReady({ rpc: async () => ({ data: null, error: {} }) })).resolves.toBe(false);
    await expect(isCampaignCutoverReady({ rpc: async () => ({ data: true, error: null }) })).resolves.toBe(true);
  });
});
