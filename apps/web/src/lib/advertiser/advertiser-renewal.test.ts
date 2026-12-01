import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '@/types/database.types';
import { formatAdvertiserRenewalDate, resolveAdvertiserRenewalDate } from './advertiser-renewal';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/service-role', () => ({ createServiceRoleClient: () => null }));

function clientWithTerms(data: { contract_start_date: string; billing_cycle: string } | null) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data }),
  };
  const from = vi.fn().mockReturnValue(query);
  return { client: { from } as unknown as SupabaseClient<Database>, from, query };
}

describe('vigência no portal do anunciante', () => {
  it('usa o fim do período da assinatura quando registrado', async () => {
    const { client, from } = clientWithTerms(null);
    const end = await resolveAdvertiserRenewalDate(client, 'business', 'tenant', {
      current_period_end: '2027-08-20T12:00:00Z',
      current_period_start: '2026-08-20T12:00:00Z',
      contract_term: 'annual',
    });
    expect(formatAdvertiserRenewalDate(end)).toBe('20/08/2027');
    expect(from).not.toHaveBeenCalled();
  });

  it('usa início e ciclo do contrato legado, inclusive vigência bienal', async () => {
    const { client, query } = clientWithTerms({ contract_start_date: '2024-02-29', billing_cycle: 'biennial' });
    const end = await resolveAdvertiserRenewalDate(client, 'business', 'tenant');
    expect(formatAdvertiserRenewalDate(end)).toBe('28/02/2026');
    expect(query.eq).toHaveBeenCalledWith('business_id', 'business');
    expect(query.eq).toHaveBeenCalledWith('tenant_id', 'tenant');
  });

  it('mantém a data vazia quando não há vigência registrada', async () => {
    const { client } = clientWithTerms(null);
    expect(await resolveAdvertiserRenewalDate(client, 'business', 'tenant')).toBeNull();
  });
});
