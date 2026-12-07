import { createServerSideClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { getProfileAuthorization } from '@/lib/member/profile-access-service';
import { isPlatformAdminRole } from '@/lib/auth/admin-roles';

export interface AdvertiserAccountIdentity {
  userId: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  city: string | null;
  state: string | null;
  source: 'owner_profile' | 'business_responsible' | 'none';
  ownerIsAdminConflict?: boolean;
}

export interface AdvertiserPortalContext {
  business: any | null;
  availableBusinesses: Array<{
    id: string;
    name: string;
    slug: string;
    commercial_status?: string | null;
    publication_status?: string | null;
  }>;
  requiresSelection: boolean;
  isAdminPreview: boolean;
  sessionActor: {
    userId: string;
    email: string | null;
    role: string | null;
    isPlatformAdmin: boolean;
  };
  advertiserAccount: AdvertiserAccountIdentity;
}

/**
 * Para onde mandar quem abriu o Portal do Anunciante sem ter uma empresa:
 * - sem sessão: login, voltando ao portal;
 * - perfil master/admin da plataforma: painel administrativo de empresas;
 * - perfil "anunciante" que ainda não cadastrou a empresa: início do cadastro;
 * - membro comum: a própria conta.
 */
export async function resolveNoBusinessRedirectPath(): Promise<string> {
  try {
    const supabase = await createServerSideClient();
    const { data } = await supabase.auth.getUser();
    if (!data?.user) return '/login?redirect=%2Fanunciante';

    const profile = await getProfileAuthorization(supabase, data.user.id);
    if (isPlatformAdminRole(profile?.role)) {
      return '/admin/empresas';
    }
    return profile?.role === 'anunciante' ? '/anunciar/passo-1' : '/minha-conta';
  } catch {
    return '/minha-conta';
  }
}

async function resolveAdvertiserIdentityForBusiness(
  reader: any,
  business: any,
  sessionUserId: string,
  sessionIsAdmin: boolean
): Promise<AdvertiserAccountIdentity> {
  if (!business?.id) {
    return {
      userId: null,
      name: null,
      email: null,
      phone: null,
      avatarUrl: null,
      city: null,
      state: null,
      source: 'none',
    };
  }

  let responsibleRow: any = null;
  try {
    const { data } = await reader
      .from('business_responsibles')
      .select('name, email, phone, avatar_url')
      .eq('business_id', business.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    responsibleRow = data ?? null;
  } catch {
    responsibleRow = null;
  }

  const ownerId: string | null = business.owner_id ?? null;
  if (ownerId) {
    let ownerProfile: any = null;
    try {
      const { data } = await reader
        .from('profiles')
        .select('id, name, full_name, email, phone, city, state, avatar_url, role')
        .eq('id', ownerId)
        .maybeSingle();
      ownerProfile = data ?? null;
    } catch {
      ownerProfile = null;
    }

    const ownerIsAdmin =
      isPlatformAdminRole(ownerProfile?.role) ||
      (sessionIsAdmin && ownerId === sessionUserId);

    // Se o owner_id da empresa aponta para um administrador mas há um responsável real distinto,
    // prioriza os dados do responsável real e sinaliza o conflito de titularidade.
    if (ownerIsAdmin && responsibleRow && (!ownerProfile?.email || responsibleRow.email !== ownerProfile?.email)) {
      return {
        userId: null,
        name: responsibleRow.name || null,
        email: responsibleRow.email || null,
        phone: responsibleRow.phone || null,
        avatarUrl: responsibleRow.avatar_url || null,
        city: null,
        state: null,
        source: 'business_responsible',
        ownerIsAdminConflict: true,
      };
    }

    if (ownerProfile) {
      return {
        userId: ownerProfile.id,
        name: ownerProfile.name || ownerProfile.full_name || responsibleRow?.name || null,
        email: ownerProfile.email || responsibleRow?.email || null,
        phone: ownerProfile.phone || responsibleRow?.phone || null,
        avatarUrl: ownerProfile.avatar_url || responsibleRow?.avatar_url || null,
        city: ownerProfile.city || null,
        state: ownerProfile.state || null,
        source: 'owner_profile',
        ownerIsAdminConflict: ownerIsAdmin,
      };
    }
  }

  if (responsibleRow) {
    return {
      userId: null,
      name: responsibleRow.name || null,
      email: responsibleRow.email || null,
      phone: responsibleRow.phone || null,
      avatarUrl: responsibleRow.avatar_url || null,
      city: null,
      state: null,
      source: 'business_responsible',
    };
  }

  return {
    userId: ownerId,
    name: null,
    email: null,
    phone: null,
    avatarUrl: null,
    city: null,
    state: null,
    source: 'none',
  };
}

/**
 * Resolução canônica de contexto do Portal do Anunciante.
 * Separa explicitamente:
 * - quem está autenticado (sessionActor)
 * - quem é o anunciante titular da empresa (advertiserAccount)
 * - se o acesso é pré-visualização administrativa (isAdminPreview)
 * Nunca realiza fallback arbitrário para empresas de terceiros para usuários comuns.
 */
export async function resolveAdvertiserPortalContext(
  supabase: any,
  userId: string,
  preferredBusinessId?: string | null
): Promise<AdvertiserPortalContext> {
  const [{ data: userData }, profile] = await Promise.all([
    supabase.auth.getUser().catch(() => ({ data: { user: null } })),
    getProfileAuthorization(supabase, userId).catch(() => null),
  ]);

  const isPlatformAdmin = isPlatformAdminRole(profile?.role);
  const sessionActor = {
    userId,
    email: userData?.user?.email ?? null,
    role: profile?.role ?? null,
    isPlatformAdmin,
  };

  const reader: any = isPlatformAdmin ? (createServiceRoleClient() ?? supabase) : supabase;

  // 1. Empresas diretamente vinculadas ao usuário (dono ou membro ativo)
  const [{ data: ownedRows }, { data: memberRows }] = await Promise.all([
    reader
      .from('businesses')
      .select('*')
      .eq('owner_id', userId)
      .order('created_at', { ascending: false }),
    reader
      .from('business_members')
      .select('business_id, status, businesses!inner(*)')
      .eq('user_id', userId),
  ]);

  const authorizedMap = new Map<string, any>();
  for (const b of ownedRows || []) {
    if (b?.id) authorizedMap.set(b.id, b);
  }
  for (const m of memberRows || []) {
    const memberStatus = String(m?.status || 'active').toLowerCase();
    if (memberStatus === 'revoked' || memberStatus === 'rejected') continue;
    const biz = m?.businesses;
    if (biz?.id && !authorizedMap.has(biz.id)) {
      authorizedMap.set(biz.id, biz);
    }
  }

  const authorizedBusinesses = Array.from(authorizedMap.values());
  const normalizedPreferred = preferredBusinessId?.trim() || null;

  // 2. Se informou businessId explícito
  if (normalizedPreferred) {
    if (authorizedMap.has(normalizedPreferred)) {
      const selected = authorizedMap.get(normalizedPreferred);
      const isAdminPreview = isPlatformAdmin && selected.owner_id !== userId;
      const advertiserAccount = await resolveAdvertiserIdentityForBusiness(reader, selected, userId, isPlatformAdmin);
      return {
        business: selected,
        availableBusinesses: authorizedBusinesses.map((b) => ({
          id: b.id,
          name: b.name,
          slug: b.slug || '',
          commercial_status: b.commercial_status ?? null,
          publication_status: b.publication_status ?? null,
        })),
        requiresSelection: false,
        isAdminPreview,
        sessionActor,
        advertiserAccount,
      };
    }

    if (isPlatformAdmin) {
      const { data: previewBiz } = await reader
        .from('businesses')
        .select('*')
        .eq('id', normalizedPreferred)
        .maybeSingle();

      if (previewBiz) {
        const advertiserAccount = await resolveAdvertiserIdentityForBusiness(reader, previewBiz, userId, true);
        return {
          business: previewBiz,
          availableBusinesses: [{
            id: previewBiz.id,
            name: previewBiz.name,
            slug: previewBiz.slug || '',
            commercial_status: previewBiz.commercial_status ?? null,
            publication_status: previewBiz.publication_status ?? null,
          }],
          requiresSelection: false,
          isAdminPreview: true,
          sessionActor,
          advertiserAccount,
        };
      }
    }

    // Usuário comum tentou acessar empresa que não lhe pertence -> bloqueia sem fallback
    return {
      business: null,
      availableBusinesses: authorizedBusinesses.map((b) => ({
        id: b.id,
        name: b.name,
        slug: b.slug || '',
        commercial_status: b.commercial_status ?? null,
        publication_status: b.publication_status ?? null,
      })),
      requiresSelection: false,
      isAdminPreview: false,
      sessionActor,
      advertiserAccount: {
        userId: null,
        name: null,
        email: null,
        phone: null,
        avatarUrl: null,
        city: null,
        state: null,
        source: 'none',
      },
    };
  }

  // 3. Sem businessId explícito: usuário comum com 1+ empresas autorizadas
  if (authorizedBusinesses.length > 0 && !isPlatformAdmin) {
    const primary = authorizedBusinesses[0];
    const advertiserAccount = await resolveAdvertiserIdentityForBusiness(reader, primary, userId, false);
    return {
      business: primary,
      availableBusinesses: authorizedBusinesses.map((b) => ({
        id: b.id,
        name: b.name,
        slug: b.slug || '',
        commercial_status: b.commercial_status ?? null,
        publication_status: b.publication_status ?? null,
      })),
      requiresSelection: authorizedBusinesses.length > 1,
      isAdminPreview: false,
      sessionActor,
      advertiserAccount,
    };
  }

  // 4. Administrador de plataforma em pré-visualização:
  //    Nunca confunde a sessão administrativa com a titularidade do anunciante.
  if (isPlatformAdmin) {
    let query = reader.from('businesses').select('*');
    if (profile?.tenant_id) {
      query = query.eq('tenant_id', profile.tenant_id);
    }
    const { data: activeFallback } = await query
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const targetBiz =
      activeFallback ??
      (await reader.from('businesses').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle())?.data ??
      null;

    if (targetBiz) {
      const advertiserAccount = await resolveAdvertiserIdentityForBusiness(reader, targetBiz, userId, true);
      return {
        business: targetBiz,
        availableBusinesses: [{
          id: targetBiz.id,
          name: targetBiz.name,
          slug: targetBiz.slug || '',
          commercial_status: targetBiz.commercial_status ?? null,
          publication_status: targetBiz.publication_status ?? null,
        }],
        requiresSelection: false,
        isAdminPreview: true,
        sessionActor,
        advertiserAccount,
      };
    }
  }

  return {
    business: null,
    availableBusinesses: [],
    requiresSelection: false,
    isAdminPreview: false,
    sessionActor,
    advertiserAccount: {
      userId: null,
      name: null,
      email: null,
      phone: null,
      avatarUrl: null,
      city: null,
      state: null,
      source: 'none',
    },
  };
}

/**
 * Empresa do anunciante:
 * Mantida para compatibilidade com chamadores existentes, delegando à resolução canônica.
 */
export async function findAdvertiserBusiness(
  supabase: any,
  userId: string,
  preferredBusinessId?: string | null
): Promise<any | null> {
  const ctx = await resolveAdvertiserPortalContext(supabase, userId, preferredBusinessId);
  return ctx.business;
}

/**
 * A empresa informada, somente se for do usuário logado (dono ou equipe) ou se o usuário for master/admin.
 */
export async function findOwnBusinessById(supabase: any, businessId: string): Promise<any | null> {
  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user || !businessId) return null;

  const ctx = await resolveAdvertiserPortalContext(supabase, userRes.user.id, businessId);
  return ctx.business && ctx.business.id === businessId ? ctx.business : null;
}
