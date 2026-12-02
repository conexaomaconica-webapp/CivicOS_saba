import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createClientMock, upsertMock, updateMock, auditInsertMock, revalidatePathMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  upsertMock: vi.fn(),
  updateMock: vi.fn(),
  auditInsertMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: createClientMock,
}));

vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}));

import { approveBusinessByClientAction } from '../src/lib/admin/admin-businesses-service';

describe('approveBusinessByClientAction — publicação automática no preview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role-secret');
    upsertMock.mockReturnValue({ throwOnError: vi.fn().mockResolvedValue({ error: null }) });
    auditInsertMock.mockResolvedValue({ error: null });
  });

  function mockDbForBusiness(biz: Record<string, any>) {
    const updateEq2 = vi.fn().mockResolvedValue({ error: null });
    const updateEq1 = vi.fn().mockReturnValue({ eq: updateEq2 });
    updateMock.mockReturnValue({ eq: updateEq1 });

    createClientMock.mockReturnValue({
      from: (table: string) => {
        if (table === 'businesses') {
          return {
            select: () => ({
              eq: () => ({
                single: vi.fn().mockResolvedValue({ data: biz, error: null }),
              }),
            }),
            update: updateMock,
          };
        }
        if (table === 'business_attributes') {
          return { upsert: upsertMock };
        }
        if (table === 'admin_audit_logs') {
          return { insert: auditInsertMock };
        }
        return {};
      },
    });
  }

  it('aprova e publica automaticamente empresa em draft ao confirmar pelo link de preview', async () => {
    mockDbForBusiness({
      id: 'biz-1',
      name: 'Empresa Teste',
      slug: 'empresa-teste',
      tenant_id: 'tenant-1',
      publication_status: 'draft',
      commercial_status: 'pronto_para_publicar',
      is_active: true,
    });

    const res = await approveBusinessByClientAction({
      businessId: 'biz-1',
      approverName: 'João Silva',
      notes: 'Tudo certo',
    });

    expect(res).toMatchObject({ success: true, published: true, publicationStatus: 'published' });
    expect(upsertMock).toHaveBeenCalledTimes(3);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        publication_status: 'published',
        commercial_status: 'publicado',
        is_active: true,
      }),
    );
    expect(auditInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CLIENT_PREVIEW_APPROVAL_AND_PUBLISH',
        entity_id: 'biz-1',
      }),
    );
    expect(revalidatePathMock).toHaveBeenCalledWith('/guia/empresa-teste');
    expect(revalidatePathMock).toHaveBeenCalledWith('/guia');
  });

  it('bloqueia publicação automática se o cadastro estiver suspenso ou rejeitado', async () => {
    mockDbForBusiness({
      id: 'biz-2',
      name: 'Empresa Suspensa',
      slug: 'empresa-suspensa',
      tenant_id: 'tenant-1',
      publication_status: 'suspended',
      commercial_status: 'publicado',
      is_active: false,
    });

    const res = await approveBusinessByClientAction({ businessId: 'biz-2' });

    expect(res.success).toBe(false);
    expect(updateMock).not.toHaveBeenCalled();
    expect(upsertMock).not.toHaveBeenCalled();
  });
});

