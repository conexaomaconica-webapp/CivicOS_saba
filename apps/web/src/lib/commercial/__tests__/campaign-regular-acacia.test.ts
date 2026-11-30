import { PGlite } from '@electric-sql/pglite';
import { expect, it, vi } from 'vitest';
import { createAdminAdvertiserAction } from '@/lib/admin/admin-advertiser-create-service';

const mocks = vi.hoisted(() => ({ createClient: vi.fn(), resolveTenant: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }));
vi.mock('@/lib/admin/admin-tenant-context', () => ({ resolveCanonicalAdminTenant: mocks.resolveTenant }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

it('creates a regular Acácia draft and requests membership without touching the paused promotion', async () => {
  const db = new PGlite();
  try {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture-local-only');
    vi.stubEnv('PEDRA_CAMPAIGN_READ_ONLY', 'false');
    await db.exec('CREATE TABLE drafts (plan text, status text); CREATE TABLE campaign (status text, used int); INSERT INTO campaign VALUES (\'paused\',7)');
    const lookup: Record<string, unknown> = {
      tenants: { id: 'tenant' }, categories: { id: 'category', name: 'Categoria fictícia' },
      plan_payment_rules: { plan_code: 'acacia' }, businesses: null, profiles: null,
    };
    const from = vi.fn((table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        or: () => query,
        maybeSingle: async () => ({ data: lookup[table], error: null }),
        upsert: () => ({ throwOnError: async () => ({ error: null }) }),
        insert: (payload: { plan_tier: string; commercial_status: string }) => {
          if (table === 'admin_audit_logs') return Promise.resolve({ error: null });
          expect(table).toBe('businesses');
          return { select: () => ({ single: async () => {
            await db.query('INSERT INTO drafts VALUES ($1,$2)', [payload.plan_tier, payload.commercial_status]);
            return { data: { id: 'draft' }, error: null };
          } }) };
        },
      };
      return query;
    });
    const rpc = vi.fn().mockResolvedValue({ error: null });
    mocks.resolveTenant.mockResolvedValue({ supabase: { from }, user: { id: 'admin' }, tenantId: 'tenant' });
    mocks.createClient.mockReturnValue({
      from, rpc, auth: { admin: { createUser: async () => ({ data: { user: { id: 'owner' } } }) } },
    });

    const result = await createAdminAdvertiserAction({
      tenantId: 'tenant', responsibleName: 'Pessoa Fictícia', responsibleEmail: 'regular@example.test',
      temporaryPassword: 'FixtureAcacia2026!Aa', tradingName: 'Empresa Fictícia',
      legalName: 'Empresa Fictícia Ltda', cnpj: '98765432000100', phone: '',
      categoryId: 'category', planCode: 'acacia',
    });

    expect(result).toMatchObject({ success: true, businessId: 'draft', isLaunchPromo: false });
    expect((await db.query('SELECT * FROM drafts')).rows).toEqual([{ plan: 'acacia', status: 'pre_cadastro' }]);
    expect((await db.query('SELECT * FROM campaign')).rows).toEqual([{ status: 'paused', used: 7 }]);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('provision_authorized_tenant_membership', expect.objectContaining({
      p_user_id: 'owner', p_tenant_id: 'tenant', p_source: 'admin_advertiser_creation',
    }));
    for (const table of ['commercial_campaigns', 'business_recognitions', 'business_commercial_terms']) {
      expect(from).not.toHaveBeenCalledWith(table);
    }
  } finally {
    vi.unstubAllEnvs();
    await db.close();
  }
});
