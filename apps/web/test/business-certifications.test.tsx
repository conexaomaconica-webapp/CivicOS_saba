/** @vitest-environment jsdom */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const {
  mockAssertPlatformAdminAccess,
  mockCreateServiceRoleClient,
  mockCreateSupabaseAdminClient,
  mockRevalidatePath,
} = vi.hoisted(() => ({
  mockAssertPlatformAdminAccess: vi.fn(),
  mockCreateServiceRoleClient: vi.fn(),
  mockCreateSupabaseAdminClient: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock('@/lib/admin/admin-auth-helper', () => ({
  assertPlatformAdminAccess: mockAssertPlatformAdminAccess,
}));

vi.mock('@/lib/supabase/service-role', () => ({
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: mockCreateSupabaseAdminClient,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSideClient: vi.fn(),
}));

import {
  uploadAdminBusinessCertificationAction,
  replaceAdminBusinessCertificationAction,
  deleteAdminBusinessCertificationAction,
  updateAdminBusinessCertificationZoomAction,
} from '@/lib/admin/admin-businesses-service';
import { CertificationBadges } from '@/components/public/business/shared/CertificationBadges';

function makePngFile(name = 'iso9001.png', content = 'png-bytes-1'): File {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...Buffer.from(content)]);
  return new File([bytes], name, { type: 'image/png' });
}

describe('Certificações de Mercado — persistência, deduplicação e zoom', () => {
  const tenantId = '00000000-0000-0000-0000-000000000000';
  const businessId = '0023391c-798b-47e7-9f90-efa8bcf1a819';

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
    mockAssertPlatformAdminAccess.mockResolvedValue({
      supabase: {},
      user: { id: 'admin-1' },
    });
  });

  it('impede duplicidade por hash SHA-256 sem consumir o limite de 3 certificações', async () => {
    const existingCert = {
      id: 'cert-existing-1',
      image_url: 'https://cdn.example/cert-1.png',
      display_order: 1,
      zoom_percent: 170,
    };

    const mockStorageRemove = vi.fn().mockResolvedValue({ error: null });
    const mockStorageUpload = vi.fn().mockResolvedValue({ error: null });

    const adminClient = {
      storage: {
        from: () => ({
          upload: mockStorageUpload,
          remove: mockStorageRemove,
          getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn.example/${p}` } }),
        }),
      },
      from: (table: string) => {
        if (table === 'businesses') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: businessId, tenant_id: tenantId, plan_tier: 'acacia' },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'subscriptions') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  in: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({ data: null, error: null }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'business_certifications') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({ data: existingCert, error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    mockCreateSupabaseAdminClient.mockReturnValue(adminClient);

    const formData = new FormData();
    formData.append('businessId', businessId);
    formData.append('file', makePngFile('iso.png', 'same-image'));
    formData.append('zoom', '170');

    const res = await uploadAdminBusinessCertificationAction(formData);
    expect(res.success).toBe(true);
    expect(res.deduplicated).toBe(true);
    expect(res.item?.id).toBe('cert-existing-1');
    expect(mockStorageUpload).not.toHaveBeenCalled();
  });

  it('trata corrida concorrente (23505) de forma idempotente e remove arquivo órfão do Storage', async () => {
    const existingCert = {
      id: 'cert-race-1',
      image_url: 'https://cdn.example/cert-race.png',
      display_order: 1,
      zoom_percent: 120,
    };

    const mockStorageRemove = vi.fn().mockResolvedValue({ error: null });
    const mockStorageUpload = vi.fn().mockResolvedValue({ error: null });
    let hashLookupCount = 0;

    const adminClient = {
      storage: {
        from: () => ({
          upload: mockStorageUpload,
          remove: mockStorageRemove,
          getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn.example/${p}` } }),
        }),
      },
      from: (table: string) => {
        if (table === 'businesses') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: businessId, tenant_id: tenantId, plan_tier: 'acacia' },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'subscriptions') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  in: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({ data: null, error: null }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'business_certifications') {
          return {
            select: (cols: string) => {
              if (cols === 'id, display_order') {
                return {
                  eq: () => ({
                    eq: async () => ({ data: [], error: null }),
                  }),
                };
              }
              return {
                eq: () => ({
                  eq: () => ({
                    eq: () => ({
                      maybeSingle: async () => {
                        hashLookupCount += 1;
                        return hashLookupCount === 1
                          ? { data: null, error: null }
                          : { data: existingCert, error: null };
                      },
                    }),
                  }),
                }),
              };
            },
            insert: () => ({
              select: () => ({
                single: async () => ({
                  data: null,
                  error: { code: '23505', message: 'duplicate key value violates unique constraint' },
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    mockCreateSupabaseAdminClient.mockReturnValue(adminClient);

    const formData = new FormData();
    formData.append('businessId', businessId);
    formData.append('file', makePngFile('iso.png', 'concurrent-image'));
    formData.append('zoom', '120');

    const res = await uploadAdminBusinessCertificationAction(formData);
    expect(res.success).toBe(true);
    expect(res.deduplicated).toBe(true);
    expect(res.item?.id).toBe('cert-race-1');
    expect(mockStorageRemove).toHaveBeenCalledTimes(1);
  });

  it('bloqueia a 4ª certificação distinta respeitando o limite máximo de 3', async () => {
    const adminClient = {
      storage: { from: () => ({ upload: vi.fn(), remove: vi.fn(), getPublicUrl: vi.fn() }) },
      from: (table: string) => {
        if (table === 'businesses') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: businessId, tenant_id: tenantId, plan_tier: 'acacia' },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'subscriptions') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  in: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({ data: null, error: null }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'business_certifications') {
          return {
            select: (cols: string) => {
              if (cols === 'id, display_order') {
                return {
                  eq: () => ({
                    eq: async () => ({
                      data: [
                        { id: 'c1', display_order: 1 },
                        { id: 'c2', display_order: 2 },
                        { id: 'c3', display_order: 3 },
                      ],
                      error: null,
                    }),
                  }),
                };
              }
              return {
                eq: () => ({
                  eq: () => ({
                    eq: () => ({
                      maybeSingle: async () => ({ data: null, error: null }),
                    }),
                  }),
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    mockCreateSupabaseAdminClient.mockReturnValue(adminClient);

    const formData = new FormData();
    formData.append('businessId', businessId);
    formData.append('file', makePngFile('iso4.png', 'fourth-cert'));

    const res = await uploadAdminBusinessCertificationAction(formData);
    expect(res.success).toBe(false);
    expect(res.error).toContain('Limite de 3 certificações atingido');
  });

  it('atualiza certificação existente no lugar ao trocar logo e ajustar zoom, e permite exclusão', async () => {
    const mockStorageRemove = vi.fn().mockResolvedValue({ error: null });
    const mockStorageUpload = vi.fn().mockResolvedValue({ error: null });
    const mockUpdate = vi.fn().mockReturnValue({
      eq: () => ({
        eq: () => ({
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: {
                  id: 'cert-1',
                  image_url: 'https://cdn.example/new-logo.png',
                  display_order: 1,
                  zoom_percent: 150,
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });

    const adminClient = {
      storage: {
        from: () => ({
          upload: mockStorageUpload,
          remove: mockStorageRemove,
          getPublicUrl: () => ({ data: { publicUrl: 'https://cdn.example/new-logo.png' } }),
        }),
      },
      from: () => ({
        select: (cols: string) => {
          if (cols === 'id') {
            return {
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    neq: () => ({
                      maybeSingle: async () => ({ data: null, error: null }),
                    }),
                  }),
                }),
              }),
            };
          }
          return {
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: 'cert-1',
                    tenant_id: tenantId,
                    storage_path: 'old/path.png',
                    display_order: 1,
                    zoom_percent: 150,
                  },
                  error: null,
                }),
              }),
            }),
          };
        },
        update: (payload: Record<string, unknown>) => {
          if ('zoom_percent' in payload && !('image_url' in payload)) {
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            };
          }
          return mockUpdate(payload);
        },
        delete: () => ({
          eq: () => ({
            eq: async () => ({ error: null }),
          }),
        }),
      }),
    };

    mockCreateSupabaseAdminClient.mockReturnValue(adminClient);

    const replaceForm = new FormData();
    replaceForm.append('businessId', businessId);
    replaceForm.append('certificationId', 'cert-1');
    replaceForm.append('file', makePngFile('updated.png', 'updated-bytes'));

    const replaceRes = await replaceAdminBusinessCertificationAction(replaceForm);
    expect(replaceRes.success).toBe(true);
    expect(replaceRes.item?.id).toBe('cert-1');
    expect(mockStorageRemove).toHaveBeenCalledWith(['old/path.png']);

    const zoomRes = await updateAdminBusinessCertificationZoomAction(businessId, 'cert-1', 210);
    expect(zoomRes.success).toBe(true);
    expect(zoomRes.zoom_percent).toBe(210);

    const delRes = await deleteAdminBusinessCertificationAction(businessId, 'cert-1');
    expect(delRes.success).toBe(true);
  });

  it('abre o modal de ampliação da certificação com fundo bordô (#3B0B14) em vez de fundo branco', () => {
    render(
      <CertificationBadges
        variant="card"
        businessName="BayPro Proteção Veicular"
        certifications={[{ id: 'c1', url: 'https://cdn.example/cert-white.png', zoom_percent: 170 }]}
      />
    );

    const trigger = screen.getByRole('button', { name: /Ampliar Certificação de BayPro Proteção Veicular/i });
    fireEvent.click(trigger);

    const closeBtn = screen.getByRole('button', { name: 'Fechar' });
    const modalBox = closeBtn.parentElement;
    expect(modalBox?.style.backgroundColor).toBe('rgb(59, 11, 20)');
  });
});