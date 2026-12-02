import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  getClientIpAddress: vi.fn(),
  getAccountAdminClient: vi.fn(),
  createServerSideClient: vi.fn(),
}));

vi.mock('@/lib/security/rate-limiter', () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIpAddress: mocks.getClientIpAddress,
}));

vi.mock('@/lib/auth/account-temp-password-admin', () => ({
  getAccountAdminClient: mocks.getAccountAdminClient,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSideClient: mocks.createServerSideClient,
}));

import { createAdvertiserOnboardingAccountAction } from '../src/app/anunciar/passo-1/actions';

describe('createAdvertiserOnboardingAccountAction (Passo 1 -> Passo 2 direto)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClientIpAddress.mockResolvedValue('127.0.0.1');
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
  });

  it('valida senha, confirmação e aceite de termos antes de chamar Supabase', async () => {
    const res = await createAdvertiserOnboardingAccountAction({
      name: 'Carlos Silva',
      email: 'carlos@empresa.com.br',
      phone: '(75) 99999-8888',
      password: '123',
      confirmPassword: '123',
      acceptedTerms: true,
    });

    expect(res.success).toBe(false);
    expect(res.error).toContain('8 caracteres');
    expect(mocks.getAccountAdminClient).not.toHaveBeenCalled();
  });

  it('retorna erro amigável quando o e-mail já está cadastrado', async () => {
    mocks.getAccountAdminClient.mockReturnValue({
      auth: {
        admin: {
          createUser: vi.fn().mockResolvedValue({
            data: { user: null },
            error: { message: 'User already registered', status: 422 },
          }),
        },
      },
    });

    const res = await createAdvertiserOnboardingAccountAction({
      name: 'Carlos Silva',
      email: 'carlos@empresa.com.br',
      phone: '(75) 99999-8888',
      password: 'Password123',
      confirmPassword: 'Password123',
      acceptedTerms: true,
    });

    expect(res.success).toBe(false);
    expect(res.alreadyExists).toBe(true);
    expect(res.error).toContain('Já tenho conta');
  });

  it('cria a conta com email_confirm=true, grava profile e inicia sessão para avançar ao Passo 2', async () => {
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    const createUserMock = vi.fn().mockResolvedValue({
      data: { user: { id: 'user-123' } },
      error: null,
    });
    const signInWithPasswordMock = vi.fn().mockResolvedValue({ error: null });

    mocks.getAccountAdminClient.mockReturnValue({
      auth: { admin: { createUser: createUserMock } },
      from: vi.fn(() => ({ upsert: upsertMock })),
    });
    mocks.createServerSideClient.mockResolvedValue({
      auth: { signInWithPassword: signInWithPasswordMock },
    });

    const res = await createAdvertiserOnboardingAccountAction({
      name: 'Carlos   Silva',
      email: 'CARLOS@EMPRESA.COM.BR',
      phone: '(75) 99999-8888',
      password: 'Password123',
      confirmPassword: 'Password123',
      acceptedTerms: true,
      tenantId: 'tenant-1',
    });

    expect(res).toEqual({ success: true });
    expect(createUserMock).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'carlos@empresa.com.br',
        password: 'Password123',
        email_confirm: true,
      }),
    );
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'user-123',
        email: 'carlos@empresa.com.br',
        name: 'Carlos Silva',
        status: 'active',
      }),
      { onConflict: 'id' },
    );
    expect(signInWithPasswordMock).toHaveBeenCalledWith({
      email: 'carlos@empresa.com.br',
      password: 'Password123',
    });
  });
});

