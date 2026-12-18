import { describe, it, expect, vi } from 'vitest';
import { getAdvertiserNotificationsDTOAction, markNotificationAsReadAction } from '../src/lib/advertiser/advertiser-notifications-service';
import { getAdvertiserPlanBillingDTOAction } from '../src/lib/advertiser/advertiser-billing-service';

vi.mock('@/app/actions/contract-actions', () => ({
  getSignedContractSnapshotAction: vi.fn().mockResolvedValue({
    success: true,
    contract: { snapshot_id: 'signed', sha256_hash: 'a'.repeat(64), ip_address: '192.0.2.1' },
  }),
}));

vi.mock('../src/lib/supabase/server', () => ({
  createServerSideClient: vi.fn().mockImplementation(() => {
    return Promise.resolve({
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'businesses') {
          const business = {
            id: 'biz_001',
            owner_id: 'user_anunciante_1',
            tenant_id: '11111111-1111-4111-8111-111111111111',
            name: 'Comandos - Terceirização e Segurança Eletrônica',
            slug: 'comandos-terceirizacao-e-seguranca-eletronica',
            cnpj: '12.345.678/0001-90',
            plan_code: 'esquadro',
          };
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({ data: [business], error: null }),
            maybeSingle: vi.fn().mockResolvedValue({ data: business, error: null }),
          };
        }
        if (table === 'operational_notifications') {
          const rows = [
            { id: 'n1', event_type: 'payment_confirmed', title: 'Pagamento confirmado', body: 'Recibo disponível.', action_url: '/anunciante/pagamentos', is_read: false, created_at: new Date().toISOString() },
            { id: 'n2', event_type: 'business_milestone', title: 'Você recebeu sua 10ª indicação.', body: 'Veja seus resultados.', action_url: '/anunciante/resultados', is_read: true, created_at: new Date().toISOString() },
          ];
          const chain: any = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({ data: rows, error: null }),
          };
          return chain;
        }
        return {
          in: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          limit: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      }),
      rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: 'user_anunciante_1',
              email: 'anunciante@comandosseguranca.com.br',
              user_metadata: { full_name: 'Carlos Eduardo Silva' },
            },
          },
          error: null,
        }),
      },
    });
  }),
}));

describe('Portal do Anunciante — Etapa 6 & Auditoria Golden Path Completa (/anunciante/*)', () => {
  it('1. Notifications DTO & Read State — Notificações por categoria com contagem não lida', async () => {
    const dto = await getAdvertiserNotificationsDTOAction();
    expect(dto.notifications).toHaveLength(2);
    expect(dto.unreadCount).toBe(1);
    expect(dto.notifications[0]?.category).toBe('billing');
    expect(dto.notifications[1]?.category_label).toBe('Marco da Conexão');

    const markRes = await markNotificationAsReadAction('n1');
    expect(markRes.success).toBe(true);
  });

  it('3. Conceptual Correction — Verificação: Pedra Fundamental NÃO é benefício de upgrade', async () => {
    const dto = await getAdvertiserPlanBillingDTOAction();
    expect(dto.plan?.next_plan?.code).toBe('compasso');
    expect(JSON.stringify(dto.plan?.next_plan)).not.toContain('Pedra Fundamental');
  });

  it('4. Conceptual Correction — Verificação: IP omitido da DTO pública do contrato', async () => {
    const dto = await getAdvertiserPlanBillingDTOAction();
    expect(dto.contract?.ip_address).toBe('');
    expect(dto.contract?.sha256_hash).toBe('a'.repeat(64));
  });
});
