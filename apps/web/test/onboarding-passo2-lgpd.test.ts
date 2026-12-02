import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createServerSideClient: vi.fn(),
  resolveRequestTenantId: vi.fn(),
  getAccountAdminClient: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSideClient: mocks.createServerSideClient,
}));

vi.mock('@/lib/tenant/tenant-resolver', () => ({
  resolveRequestTenantId: mocks.resolveRequestTenantId,
}));

vi.mock('@/lib/auth/account-temp-password-admin', () => ({
  getAccountAdminClient: mocks.getAccountAdminClient,
}));

import { recordPasso2LgpdConsentAction } from '../src/app/anunciar/passo-2/actions';

describe('recordPasso2LgpdConsentAction (fallback de tenant no Passo 2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resolve tenant no servidor e grava consent_records/acceptance_records quando JWT não tem tenant_id', async () => {
    const insertConsent = vi.fn().mockResolvedValue({ error: null });
    const insertAcceptance = vi.fn().mockResolvedValue({ error: null });
    const updateUserById = vi.fn().mockResolvedValue({ error: null });

    mocks.createServerSideClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'user-1', app_metadata: {} } },
        }),
      },
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'Tenant não resolvido — entre novamente' },
      }),
    });

    mocks.resolveRequestTenantId.mockResolvedValue('tenant-principal');

    mocks.getAccountAdminClient.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === 'legal_documents') {
          return {
            select: () => ({
              eq: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: { id: 'doc-1' }, error: null }),
                }),
              }),
            }),
          };
        }
        if (table === 'legal_document_versions') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({
                      data: { id: 'ver-1', content_hash: 'hash-1' },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'consent_records') return { insert: insertConsent };
        if (table === 'acceptance_records') return { insert: insertAcceptance };
        return {};
      }),
      auth: {
        admin: { updateUserById },
      },
    });

    const result = await recordPasso2LgpdConsentAction();

    expect(result).toEqual({ success: true });
    expect(insertConsent).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant_id: 'tenant-principal',
        user_id: 'user-1',
        purpose: 'masonic_affiliation_publication',
        granted: true,
        document_version_id: 'ver-1',
      }),
    );
    expect(insertAcceptance).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant_id: 'tenant-principal',
        user_id: 'user-1',
        document_version_id: 'ver-1',
      }),
    );
    expect(updateUserById).toHaveBeenCalledWith('user-1', {
      app_metadata: { tenant_id: 'tenant-principal' },
    });
  });
});

