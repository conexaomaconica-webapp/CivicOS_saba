import { afterEach, describe, expect, it, vi } from 'vitest';
import { getApprovalDossierAction } from '@/lib/admin/admin-approval-service';

const { tenant, service, rpc } = vi.hoisted(() => ({ tenant: vi.fn(), service: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/admin/admin-tenant-context', () => ({ resolveCanonicalAdminTenant: tenant }));
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: service }));
vi.mock('@/lib/supabase/server', () => ({ createServerSideClient: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

afterEach(() => vi.resetAllMocks());

describe('tenant-scoped approval dossier', () => {
  it('verifies the session before obtaining a service client', async () => {
    tenant.mockRejectedValue(new Error('FORBIDDEN'));
    expect(await getApprovalDossierAction('empresa-fictícia')).toEqual({ success: false, error: 'FORBIDDEN' });
    expect(service).not.toHaveBeenCalled();
  });

  it('supplies verified server context and does not retry the one-argument signature', async () => {
    tenant.mockResolvedValue({ tenantId: 'tenant-verificado', user: { id: 'ator-verificado' } });
    service.mockReturnValue({ rpc });
    rpc.mockResolvedValue({ data: null, error: { code: '42501' } });
    expect(await getApprovalDossierAction('empresa-fictícia')).toMatchObject({ success: false });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('get_admin_approval_dossier_360', {
      p_business_id: 'empresa-fictícia', p_tenant_id: 'tenant-verificado', p_actor_id: 'ator-verificado',
    });
  });
});
