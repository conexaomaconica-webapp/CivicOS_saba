import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildLodgeTrackingUrl,
  normalizeTrackingCode,
} from '../src/lib/expansion/admin-expansion-service';

const mockResolveCanonicalAdminTenant = vi.fn();
const mockCreateServiceRoleClient = vi.fn();

vi.mock('../src/lib/admin/admin-tenant-context', () => ({
  resolveCanonicalAdminTenant: () => mockResolveCanonicalAdminTenant(),
}));

vi.mock('../src/lib/supabase/service-role', () => ({
  createServiceRoleClient: () => mockCreateServiceRoleClient(),
}));

import {
  getExpansionAdminOverview,
  updateExpansionLeadStage,
  upsertExpansionLodge,
} from '../src/lib/expansion/admin-expansion-service';

describe('EXP-4 & EXP-5 — Painel administrativo de expansão, permissões, links e QR tracking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('bloqueia acesso se resolveCanonicalAdminTenant falhar (não autenticado / não admin)', async () => {
    mockResolveCanonicalAdminTenant.mockRejectedValue(
      new Error('FORBIDDEN: Requer acesso de admin de plataforma.'),
    );

    await expect(getExpansionAdminOverview()).rejects.toThrow(/FORBIDDEN/);
    await expect(updateExpansionLeadStage('lead-1', 'qualified')).rejects.toThrow(/FORBIDDEN/);
    await expect(
      upsertExpansionLodge({
        lodgeName: 'ARLS Teste',
        city: 'Feira de Santana',
        contactStatus: 'identified',
      }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it('gera tracking_code normalizado e URL identificada com UTM para QR Code por Loja (EXP-5)', () => {
    expect(normalizeTrackingCode('ARLS Luz & Fraternidade Nº 12')).toBe(
      'arls-luz-fraternidade-n-12',
    );
    const url = buildLodgeTrackingUrl('https://www.conexaomaconica.com.br/', 'ARLS Luz e União');
    expect(url).toBe(
      'https://www.conexaomaconica.com.br/expansao?loja=arls-luz-e-uniao&utm_source=loja&utm_medium=qrcode&utm_campaign=expansao_bahia',
    );
  });

  it('escopa leitura e atualização de estágio estritamente ao tenantId resolvido e registra evento de auditoria', async () => {
    const eqCalls: Array<[string, unknown]> = [];
    const insertedEvents: unknown[] = [];

    const leadsChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn((col: string, val: unknown) => {
        eqCalls.push([col, val]);
        return leadsChain;
      }),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: 'lead-1', pipeline_stage: 'new' },
      }),
      update: vi.fn().mockReturnThis(),
    };

    const eventsChain = {
      insert: vi.fn((payload: unknown) => {
        insertedEvents.push(payload);
        return Promise.resolve({ error: null });
      }),
    };

    mockResolveCanonicalAdminTenant.mockResolvedValue({
      supabase: {},
      user: { id: 'admin-1' },
      tenantId: 'tenant-oficial-123',
      host: 'www.conexaomaconica.com.br',
    });

    mockCreateServiceRoleClient.mockReturnValue({
      from: (table: string) => (table === 'expansion_leads' ? leadsChain : eventsChain),
    });

    const res = await updateExpansionLeadStage('lead-1', 'qualified', 'Perfil validado');
    expect(res.ok).toBe(true);
    expect(res.nextStage).toBe('qualified');
    expect(eqCalls).toContainEqual(['tenant_id', 'tenant-oficial-123']);
    expect(insertedEvents).toHaveLength(1);
  });
});

