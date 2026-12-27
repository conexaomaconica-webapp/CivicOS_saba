import { beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({
  master: true,
  moduleEnabled: true,
  membership: true,
  territory: true,
  enabled: true,
  expired: false,
  writes: 0,
}));
vi.mock('server-only', () => ({}));
vi.mock('../feature-flag', () => ({ isComCrmPortfolioEnvEnabled: () => f.enabled }));
vi.mock('@/lib/tenant/tenant-policy', () => ({
  getRequestHost: () => Promise.resolve('test.invalid'),
  resolveStrictDomainTenantId: () => Promise.resolve('tenant-test'),
}));
vi.mock('@/lib/supabase/server', () => ({
  createServerSideClient: () => Promise.resolve({
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'current-user' } }, error: null }) },
    rpc: () => Promise.resolve({ data: f.master, error: null }),
  }),
}));
vi.mock('@/lib/supabase/service-role', () => ({
  createServiceRoleClient: () => ({
    from: (table: string) => {
      const result = table === 'commercial_settings' ? { module_enabled: f.moduleEnabled }
        : table === 'commercial_territory_memberships'
        ? (f.membership ? [{ territory_id: 'hq', ends_at: f.expired ? '2000-01-01T00:00:00Z' : null, can_log_for_other_partner: true }] : [])
        : table === 'commercial_territories' ? (f.territory ? [{ id: 'hq' }] : [])
        : [];
      const q = { select: () => q, eq: () => q, is: () => q, lte: () => q, in: () => q,
        maybeSingle: () => Promise.resolve({ data: result, error: null }),
        then: (cb: (r: unknown) => unknown) => Promise.resolve(cb({ data: result, error: null })),
        insert: () => { f.writes++; throw new Error('unexpected write'); },
      };
      return q;
    },
  }),
}));
import { requireCrmPilotActor } from '../crm-pilot-access';

describe('COM-MVP-05.1 - fechamento de acesso ao piloto', () => {
  beforeEach(() => { Object.assign(f, { master: true, moduleEnabled: true, membership: true, territory: true, enabled: true, expired: false, writes: 0 }); });
  it('permite Master com vínculo ativo à sede compartilhada', async () => {
    expect(await requireCrmPilotActor()).toMatchObject({ userId: 'current-user', tenantId: 'tenant-test', authorizedTerritoryIds: ['hq'] });
    expect(f.writes).toBe(0);
  });
  it('nega representante mesmo autenticado e vinculado', async () => {
    f.master = false;
    await expect(requireCrmPilotActor()).rejects.toThrow('FORBIDDEN');
  });
  it('nega Master sem vínculo, vencido, sede inativa e módulo desligado', async () => {
    f.membership = false;
    await expect(requireCrmPilotActor()).rejects.toThrow('FORBIDDEN');
    f.membership = true; f.expired = true;
    await expect(requireCrmPilotActor()).rejects.toThrow('FORBIDDEN');
    f.expired = false; f.territory = false;
    await expect(requireCrmPilotActor()).rejects.toThrow('FORBIDDEN');
    f.territory = true; f.moduleEnabled = false;
    await expect(requireCrmPilotActor()).rejects.toThrow('FEATURE_DISABLED');
    f.enabled = false;
    await expect(requireCrmPilotActor()).rejects.toThrow('FEATURE_DISABLED');
    expect(f.writes).toBe(0);
  });
});
