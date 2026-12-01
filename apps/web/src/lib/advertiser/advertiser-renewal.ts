import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import type { Database } from '@/types/database.types';

type SubscriptionTerm = Pick<Database['public']['Tables']['subscriptions']['Row'], 'current_period_end' | 'current_period_start' | 'contract_term'>;

export async function resolveAdvertiserRenewalDate(
  client: SupabaseClient<Database>,
  businessId: string,
  tenantId: string,
  subscription?: SubscriptionTerm | null,
  signedAt?: string,
): Promise<Date | null> {
  if (subscription?.current_period_end) {
    const end = new Date(subscription.current_period_end);
    if (Number.isFinite(end.getTime())) return end;
  }

  // Ambos os chamadores já autorizaram a empresa. A leitura fica restrita à vigência dela.
  const reader = createServiceRoleClient() ?? client;
  const { data: terms } = await reader.from('business_commercial_terms')
    .select('contract_start_date, billing_cycle')
    .eq('business_id', businessId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  const start = terms?.contract_start_date || subscription?.current_period_start || signedAt;
  const term = terms?.billing_cycle || subscription?.contract_term;
  if (!start || (term !== 'annual' && term !== 'biennial')) return null;

  const end = new Date(start.length === 10 ? start + 'T12:00:00Z' : start);
  if (!Number.isFinite(end.getTime())) return null;
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCFullYear(end.getUTCFullYear() + (term === 'biennial' ? 2 : 1));
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end;
}

export function formatAdvertiserRenewalDate(date: Date | null): string {
  return date?.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) ?? '';
}
