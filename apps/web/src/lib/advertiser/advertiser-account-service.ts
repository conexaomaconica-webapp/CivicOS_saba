'use server';

import { createServerSideClient } from '@/lib/supabase/server';
import { resolveAdvertiserPortalContext } from '@/lib/advertiser/advertiser-access';

export interface AdvertiserAccountDTO {
  isAdminPreview: boolean;
  businessId: string | null;
  businessName: string | null;
  user: {
    id: string | null;
    email: string;
    full_name: string;
    phone?: string;
    lodge_name?: string;
    avatar_url?: string | null;
    source: 'owner_profile' | 'business_responsible' | 'none';
  };
  security: {
    two_factor_enabled: boolean;
    last_password_change?: string;
    active_sessions_count: number;
  };
  sessionActor: {
    email: string | null;
    isPlatformAdmin: boolean;
  };
}

export async function getAdvertiserAccountDTOAction(
  preferredBusinessId?: string | null
): Promise<AdvertiserAccountDTO> {
  const supabase = await createServerSideClient();
  const { data: userRes } = await supabase.auth.getUser();
  const u = userRes?.user;

  if (!u) {
    return {
      isAdminPreview: false,
      businessId: null,
      businessName: null,
      user: {
        id: null,
        email: '',
        full_name: '',
        source: 'none',
      },
      security: {
        two_factor_enabled: false,
        active_sessions_count: 0,
      },
      sessionActor: {
        email: null,
        isPlatformAdmin: false,
      },
    };
  }

  const ctx = await resolveAdvertiserPortalContext(supabase, u.id, preferredBusinessId);

  return {
    isAdminPreview: ctx.isAdminPreview,
    businessId: ctx.business?.id ?? null,
    businessName: ctx.business?.name ?? null,
    user: {
      id: ctx.advertiserAccount.userId,
      email: ctx.advertiserAccount.email || (!ctx.isAdminPreview ? u.email || '' : ''),
      full_name:
        ctx.advertiserAccount.name ||
        (!ctx.isAdminPreview ? String(u.user_metadata?.full_name || u.user_metadata?.name || '') : ''),
      phone: ctx.advertiserAccount.phone || '',
      avatar_url: ctx.advertiserAccount.avatarUrl,
      source: ctx.advertiserAccount.source,
    },
    security: {
      two_factor_enabled: false,
      active_sessions_count: 1,
    },
    sessionActor: {
      email: ctx.sessionActor.email,
      isPlatformAdmin: ctx.sessionActor.isPlatformAdmin,
    },
  };
}

export async function updateAdvertiserAccountAction(payload: {
  full_name: string;
  phone: string;
}): Promise<{ success: boolean; message: string }> {
  const supabase = await createServerSideClient();
  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user) {
    return { success: false, message: 'Sessão expirada.' };
  }
  const ctx = await resolveAdvertiserPortalContext(supabase, userRes.user.id);
  if (ctx.isAdminPreview) {
    return { success: false, message: 'Edição bloqueada em modo de pré-visualização administrativa.' };
  }
  const { error } = await (supabase as any)
    .from('profiles')
    .update({ name: payload.full_name.trim(), phone: payload.phone.trim(), updated_at: new Date().toISOString() })
    .eq('id', userRes.user.id);
  if (error) {
    return { success: false, message: error.message };
  }
  return { success: true, message: 'Dados pessoais atualizados com sucesso.' };
}
