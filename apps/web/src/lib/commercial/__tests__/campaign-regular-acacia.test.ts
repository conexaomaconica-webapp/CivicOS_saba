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
    await db.exec('CREATE TABLE responsibles (tenant_id text, business_id text, name text, UNIQUE (tenant_id, business_id))');
    let rejectResponsible = true;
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
        upsert: (row: { tenant_id: string; business_id: string; name: string }, options: unknown) => {
          if (table !== 'business_responsibles') return { throwOnError: async () => ({ error: null }) };
          expect(Object.keys(row).sort()).toEqual(['business_id', 'name', 'tenant_id']);
          expect(options).toEqual({ onConflict: 'tenant_id,business_id', ignoreDuplicates: true });
          if (rejectResponsible) return Promise.resolve({ error: { message: 'private diagnostic' } });
          return db.query('INSERT INTO responsibles VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
            [row.tenant_id, row.business_id, row.name]).then(() => ({ error: null }));
        },
        insert: (payload: { plan_tier: string; commercial_status: string }) => {
          if (table === 'admin_audit_logs') return Promise.resolve({ error: null });
          expect(table).toBe('businesses');
          return { select: () => ({ single: async () => {
            expect(payload).toMatchObject({ owner_id: 'owner', tenant_id: 'tenant' });
            lookup.businesses = { id: 'draft', owner_id: 'owner', plan_tier: 'acacia', publication_status: 'draft', commercial_status: 'pre_cadastro' };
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
      from, rpc, auth: { admin: { getUserById: async () => ({ data: { user: { email: 'regular@example.test' } } }), createUser: async () => ({ data: { user: { id: 'owner' } } }) } },
    });

    const input = {
      tenantId: 'tenant', responsibleName: 'Pessoa Fictícia', responsibleEmail: 'regular@example.test',
      temporaryPassword: 'FixtureAcacia2026!Aa', tradingName: 'Empresa Fictícia',
      legalName: 'Empresa Fictícia Ltda', cnpj: '98765432000100', phone: '',
      categoryId: 'category', planCode: 'acacia',
    };
    expect((await createAdminAdvertiserAction({ ...input, tenantId: 'other' })).success).toBe(false);
    expect(from).not.toHaveBeenCalled();
    const partial = await createAdminAdvertiserAction(input);
    expect(partial).toMatchObject({ success: false, error: expect.stringContaining('Cadastro parcial') });
    expect(partial.error).not.toContain('private diagnostic');
    expect(rpc).not.toHaveBeenCalled();
    expect((await db.query('SELECT * FROM responsibles')).rows).toEqual([]);
    expect((await createAdminAdvertiserAction({ ...input, responsibleEmail: 'other@example.test' })).success).toBe(false);
    rejectResponsible = false;
    const result = await createAdminAdvertiserAction(input);
    lookup.business_responsibles = { id: 'existing' };
    expect((await createAdminAdvertiserAction(input)).success).toBe(false);
    expect((await db.query('SELECT * FROM responsibles')).rows).toEqual([
      { tenant_id: 'tenant', business_id: 'draft', name: input.responsibleName },
    ]);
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
