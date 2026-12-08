import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockDb = {
  rpc: vi.fn(),
  from: vi.fn(),
};

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => mockDb),
}));

import { resolveMobileTenantId } from '@/lib/mobile/mobile-api-auth';
import { GET as getBrand } from '../route';

describe('mobile brand API & resolveMobileTenantId', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
  });

  it('resolveMobileTenantId resolves via _resolve_verified_tenant_domain RPC and falls back to slug lookup without custom_domain', async () => {
    mockDb.rpc.mockResolvedValueOnce({ data: '00000000-0000-0000-0000-000000000000', error: null });

    const resolvedViaRpc = await resolveMobileTenantId(mockDb as never, 'www.conexaomaconica.com.br:443');
    expect(resolvedViaRpc).toBe('00000000-0000-0000-0000-000000000000');
    expect(mockDb.rpc).toHaveBeenCalledWith('_resolve_verified_tenant_domain', {
      p_host: 'www.conexaomaconica.com.br',
    });

    mockDb.rpc.mockResolvedValue({ data: null, error: { message: 'not found' } });
    const maybeSingle = vi.fn().mockResolvedValue({ data: { id: 'tenant-slug-fallback' } });
    const limit = vi.fn(() => ({ maybeSingle }));
    const inFn = vi.fn(() => ({ limit }));
    const select = vi.fn(() => ({ in: inFn }));
    mockDb.from.mockReturnValue({ select });

    const fallbackId = await resolveMobileTenantId(mockDb as never, 'unknown.example.com');
    expect(fallbackId).toBe('tenant-slug-fallback');
    expect(inFn).toHaveBeenCalledWith('slug', ['conexaomaconica', 'conexao-maconica']);
  });

  it('GET /api/mobile/brand returns launchVideoMobileUrl, launchVideoDesktopUrl and launchAnimationEnabled', async () => {
    mockDb.rpc.mockResolvedValueOnce({ data: '00000000-0000-0000-0000-000000000000', error: null });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        name: 'Conexão Maçônica',
        settings: {
          branding: {
            appName: 'Conexão Maçônica',
            logoUrl: 'https://cdn.example.com/logo.png',
            launchVideoMobileUrl: 'https://cdn.example.com/mobile.mp4',
            launchVideoDesktopUrl: 'https://cdn.example.com/desktop.mp4',
            launchAnimationEnabled: true,
          },
        },
      },
    });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    mockDb.from.mockReturnValue({ select });

    const req = new Request('https://www.conexaomaconica.com.br/api/mobile/brand', {
      headers: { host: 'www.conexaomaconica.com.br' },
    });
    const res = await getBrand(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.brand).toEqual({
      appName: 'Conexão Maçônica',
      logoUrl: 'https://cdn.example.com/logo.png',
      primaryColor: null,
      accentColor: null,
      launchVideoMobileUrl: 'https://cdn.example.com/mobile.mp4',
      launchVideoDesktopUrl: 'https://cdn.example.com/desktop.mp4',
      launchAnimationEnabled: true,
    });
  });
});

