import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { createServerSideClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { DEFAULT_SUPPORT_WHATSAPP, parseSupportContact, type SupportContact } from '@/lib/directory/support-contact';

/**
 * Contato de suporte do tenant do domínio acessado ou de um tenant explícito.
 * Qualquer falha de leitura devolve o contato padrão para nunca quebrar a página.
 */
export const getPublicSupportContact = cache(
  async (preferredTenantId?: string | null): Promise<SupportContact> => {
    const fallback: SupportContact = { whatsapp: DEFAULT_SUPPORT_WHATSAPP, email: '' };
    try {
      const supabase = await createServerSideClient();
      const reader = createServiceRoleClient() ?? supabase;
      let tenantId: string | null = preferredTenantId?.trim() || null;

      if (!tenantId) {
        const host = (await headers()).get('host') ?? 'localhost:3000';
        const { data: resolvedTenantId } = await (supabase as any).rpc('_resolve_public_tenant_id', {
          p_host: host,
        });
        tenantId = resolvedTenantId ?? null;
      }

      if (!tenantId) return fallback;

      const { data } = await (reader as any)
        .from('directory_home_settings')
        .select('sections_config')
        .eq('tenant_id', tenantId)
        .maybeSingle();
      return parseSupportContact(data?.sections_config);
    } catch {
      return fallback;
    }
  },
);
