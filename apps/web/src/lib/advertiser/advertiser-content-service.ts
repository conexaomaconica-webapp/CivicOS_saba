'use server';

import { createServerSideClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { findOwnBusinessById } from '@/lib/advertiser/advertiser-access';
import { submitBusinessChangeRequest } from '@/lib/advertiser/change-requests';
import { findAdvertiserBusiness } from '@/lib/advertiser/advertiser-access';
import { getNextServiceOrder, moveBusinessService } from '@/lib/business/service-order';
import { detectImageBinaryFormat } from '@/lib/media/image-binary-format';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { cleanRichTextHtml } from '@/lib/text/rich-text-clean';
import { checkAdvertiserQuotaAction, getAdvertiserFeaturesAction } from '@/lib/advertiser/advertiser-entitlements';
import { guardActivePortalMutation } from '@/lib/advertiser/advertiser-contracting-state';

export type ContentStatus = 'published' | 'under_review' | 'draft' | 'inactive' | 'expired';

export interface AdvertiserServiceItem {
  id: string;
  title: string;
  description: string;
  icon_name?: string;
  price_info?: string;
  image_url?: string;
  is_active: boolean;
  status: ContentStatus;
  status_label: string;
}

export interface AdvertiserBenefitItem {
  id: string;
  title: string;
  description: string;
  benefit_type?: string;
  discount_condition?: string;
  expiration_date?: string;
  rules?: string;
  promo_code?: string;
  external_url?: string;
  is_active: boolean;
  status: ContentStatus;
  status_label: string;
}

export interface AdvertiserEventItem {
  id: string;
  title: string;
  description: string;
  event_date: string;
  location: string;
  image_url?: string;
  cta_link?: string;
  is_active: boolean;
  status: ContentStatus;
  status_label: string;
  is_expired?: boolean;
}

export interface AdvertiserPostItem {
  id: string;
  title: string;
  content: string;
  image_url?: string;
  published_at: string;
  is_active: boolean;
  status: ContentStatus;
  status_label: string;
}

export interface DbServiceRow {
  id: string;
  name: string;
  description: string | null;
  icon_name: string | null;
  price_info: string | null;
  image_url?: string | null;
  is_active: boolean | null;
}

export interface DbBenefitRow {
  id: string;
  title: string;
  description: string | null;
  benefit_type: string | null;
  discount_percentage: number | null;
  discount_amount: number | null;
  discount_code: string | null;
  redeem_instructions: string | null;
  valid_until: string | null;
  external_url?: string | null;
  is_active: boolean | null;
  status: string | null;
  archived_at: string | null;
}

export interface DbEventRow {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  location_name: string | null;
  cover_image_url: string | null;
  external_ticket_url: string | null;
  is_active: boolean | null;
  publication_status: string | null;
}

export interface DbPostRow {
  id: string;
  title: string;
  content: string;
  cover_image_url: string | null;
  published_at: string;
  is_active: boolean | null;
  publication_status: string | null;
}

export interface AdvertiserContentDTO {
  business: {
    id: string;
    name: string;
    slug: string | null;
    is_published?: boolean;
    plan_code: string;
    plan_name: string;
  };
  quotas: {
    services_used: number;
    services_limit: number;
    benefits_used: number;
    benefits_limit: number;
    events_used: number;
    events_limit: number;
    posts_used: number;
    posts_limit: number;
  };
  services: AdvertiserServiceItem[];
  benefits: AdvertiserBenefitItem[];
  events: AdvertiserEventItem[];
  posts: AdvertiserPostItem[];
}

/**
 * Carrega todos os conteúdos e cotas reais do anunciante direto do Supabase.
 * Sem mocks, sem fallbacks fictícios em caso de banco vazio.
 */
export async function getAdvertiserContentDataAction(): Promise<AdvertiserContentDTO> {
  const supabase = await createServerSideClient();
  const { data: userRes, error: authError } = await supabase.auth.getUser();

  if (authError || !userRes?.user) {
    throw new Error('Sessão expirada ou usuário não autenticado.');
  }

  // 1. Resolve a empresa do usuário autenticado
  const b = await findAdvertiserBusiness(supabase, userRes.user.id);

  if (!b) {
    throw new Error('Nenhuma empresa encontrada para a conta de anunciante conectada.');
  }

  const businessId = b.id;
  const tenantId = b.tenant_id;

  // Empresa já confirmada como do usuário logado: a leitura do conteúdo dela não depende de políticas por tabela
  // que escondiam registros de donos sem vínculo em business_members.
  const reader: any = createServiceRoleClient() ?? supabase;

  const plan = await getAdvertiserFeaturesAction(businessId);

  // 4. Carrega serviços reais do Postgres
  const { data: dbServices, error: errServices } = await reader
    .from('business_services')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('business_id', businessId)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });

  if (errServices) {
    throw new Error(`Erro ao carregar serviços do banco: ${errServices.message}`);
  }

  // 5. Carrega benefícios reais do Postgres (excluindo arquivados)
  const { data: rawDbBenefits, error: errBenefits } = await reader
    .from('business_benefits')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('business_id', businessId)
    .order('created_at', { ascending: false });

  const dbBenefits = (rawDbBenefits || []).filter((b: any) => !b.archived_at);

  if (errBenefits) {
    throw new Error(`Erro ao carregar benefícios do banco: ${errBenefits.message}`);
  }

  // 6. Carrega eventos reais do Postgres
  const { data: dbEvents, error: errEvents } = await reader
    .from('business_events')
    .select('id, title, description, starts_at, location_name, cover_image_url, external_ticket_url, is_active, publication_status')
    .eq('tenant_id', tenantId)
    .eq('business_id', businessId)
    .order('created_at', { ascending: false });

  if (errEvents) {
    throw new Error(`Erro ao carregar eventos do banco: ${errEvents.message}`);
  }

  // 7. Carrega posts reais do Postgres
  const { data: dbPosts, error: errPosts } = await reader
    .from('business_posts')
    .select('id, title, content, cover_image_url, published_at, is_active, publication_status')
    .eq('tenant_id', tenantId)
    .eq('business_id', businessId)
    .order('created_at', { ascending: false });

  if (errPosts) {
    throw new Error(`Erro ao carregar publicações do banco: ${errPosts.message}`);
  }

  // Mapeamento estrito sem mocks
  const services: AdvertiserServiceItem[] = ((dbServices as DbServiceRow[]) || []).map((s: DbServiceRow) => ({
    id: s.id,
    title: s.name,
    description: s.description || '',
    icon_name: s.icon_name || undefined,
    price_info: s.price_info || undefined,
    image_url: s.image_url || undefined,
    is_active: Boolean(s.is_active),
    status: s.is_active ? 'published' : 'inactive',
    status_label: s.is_active ? 'Publicado' : 'Inativo',
  }));

  const BENEFIT_STATUS_LABELS: Record<string, string> = {
    draft: 'Rascunho',
    scheduled: 'Agendado',
    active: 'Publicado',
    paused: 'Pausado',
    expired: 'Expirado',
    exhausted: 'Esgotado',
    archived: 'Arquivado',
  };

  const benefits: AdvertiserBenefitItem[] = ((dbBenefits as DbBenefitRow[]) || []).map((ben: DbBenefitRow) => {
    const canonicalStatus = ben.status || (ben.is_active ? 'active' : 'draft');
    const hasValidPct = ben.discount_percentage != null && Number(ben.discount_percentage) > 0;
    return {
      id: ben.id,
      title: ben.title,
      description: ben.description || '',
      benefit_type: ben.benefit_type || undefined,
      discount_condition: hasValidPct ? `${ben.discount_percentage}% Desconto` : 'Condição Especial',
      expiration_date: ben.valid_until ? new Date(ben.valid_until).toLocaleDateString('pt-BR') : undefined,
      rules: ben.redeem_instructions || undefined,
      promo_code: ben.discount_code || undefined,
      external_url: ben.external_url || undefined,
      is_active: canonicalStatus === 'active',
      status: canonicalStatus === 'active' ? 'published' : 'inactive' as ContentStatus,
      status_label: BENEFIT_STATUS_LABELS[canonicalStatus] || canonicalStatus,
    };
  });

  const events: AdvertiserEventItem[] = ((dbEvents as DbEventRow[]) || []).map((e: DbEventRow) => {
    const isPast = new Date(e.starts_at) < new Date();
    return {
      id: e.id,
      title: e.title,
      description: e.description || '',
      event_date: new Date(e.starts_at).toLocaleString('pt-BR'),
      location: e.location_name || 'A definir',
      image_url: e.cover_image_url || undefined,
      cta_link: e.external_ticket_url || undefined,
      is_active: Boolean(e.is_active),
      status: isPast ? 'expired' : (e.is_active ? 'published' : 'inactive'),
      status_label: isPast ? 'Encerrado' : (e.is_active ? 'Publicado' : 'Inativo'),
      is_expired: isPast,
    };
  });

  const posts: AdvertiserPostItem[] = ((dbPosts as DbPostRow[]) || []).map((p: DbPostRow) => ({
    id: p.id,
    title: p.title,
    content: p.content,
    image_url: p.cover_image_url || undefined,
    published_at: new Date(p.published_at).toLocaleDateString('pt-BR'),
    is_active: Boolean(p.is_active),
    status: p.is_active ? 'published' : 'inactive',
    status_label: p.is_active ? 'Publicado' : 'Inativo',
  }));

  return {
    business: {
      id: businessId,
      name: b.name,
      slug: b.slug,
      is_published: b.publication_status === 'published',
      plan_code: plan?.planCode ?? '',
      plan_name: plan ? `Plano ${plan.planName}` : 'Plano não identificado',
    },
    quotas: {
      services_used: services.filter((s) => s.is_active).length,
      services_limit: plan?.limits.services ?? 0,
      benefits_used: benefits.filter((b) => b.is_active).length,
      benefits_limit: plan?.limits.benefits ?? 0,
      events_used: events.filter((e) => e.is_active).length,
      events_limit: plan?.limits.events ?? 0,
      posts_used: posts.filter((p) => p.is_active).length,
      posts_limit: plan?.limits.posts ?? 0,
    },
    services,
    benefits,
    events,
    posts,
  };
}

// ----------------------------------------------------------------------
// SERVER ACTIONS: SERVIÇOS
// ----------------------------------------------------------------------
/** Troca mensagens técnicas do banco por um texto que o anunciante entende. */
function friendlyDbError(message: string): string {
  if (/row-level security|permission denied/i.test(message)) {
    return 'Sem permissão para salvar nesta empresa. Entre com a conta responsável pela empresa ou fale com o suporte.';
  }
  return message || 'Não foi possível salvar agora. Tente novamente.';
}

export async function saveAdvertiserServiceAction(
  service: Partial<AdvertiserServiceItem> & { business_id: string },
  imageForm?: FormData,
): Promise<{ success: boolean; message: string }> {
  let orphan: { storage: ReturnType<SupabaseClient<Database>['storage']['from']>; path: string } | undefined;
  try {
    const supabase = await createServerSideClient();
    // Autorização explícita (dono/equipe da empresa) e escrita com a chave de serviço, sem depender de políticas por tabela.
    const biz = await findOwnBusinessById(supabase, service.business_id);
    if (!biz) {
      return { success: false, message: 'Empresa não encontrada.' };
    }
    const portalGuard = await guardActivePortalMutation(service.business_id);
    if (!portalGuard.ok) {
      return { success: false, message: portalGuard.message };
    }
    const writer = createServiceRoleClient() ?? supabase;

    // Plano: o recurso precisa estar incluído e a cota não pode estar esgotada (vale também fora da interface).
    if (!service.id) {
      const { count: activeCount } = await writer.from('business_services').select('id', { count: 'exact', head: true }).eq('business_id', service.business_id).eq('is_active', true);
      const quotaError = await checkAdvertiserQuotaAction('services', activeCount ?? 0);
      if (quotaError) return { success: false, message: quotaError };
    }

    let imageUrl = service.image_url;
    const image = imageForm?.get('file');
    if (image != null) {
      if (!(image instanceof File) || image.size > 5 * 1024 * 1024) {
        return { success: false, message: 'Escolha uma imagem de até 5 MB.' };
      }
      const bytes = new Uint8Array(await image.arrayBuffer());
      const format = detectImageBinaryFormat(bytes);
      if (!format || format.extension === 'gif') {
        return { success: false, message: 'Envie uma imagem válida em JPG, PNG ou WebP.' };
      }
      const storage = writer.storage.from('business-assets');
      const path = biz.tenant_id + '/' + service.business_id + '/services/' + crypto.randomUUID() + '.' + format.extension;
      const { error } = await storage.upload(path, bytes, { contentType: format.mimeType, upsert: false });
      if (error) return { success: false, message: 'Não foi possível enviar a imagem do serviço.' };
      orphan = { storage, path };
      imageUrl = storage.getPublicUrl(path).data.publicUrl;
    }

    if (!service.id) {
      const { error } = await writer
        .from('business_services')
        .insert({
          business_id: service.business_id,
          tenant_id: biz.tenant_id,
          name: (service.title || '').trim(),
          description: cleanRichTextHtml(service.description) || null,
          icon_name: service.icon_name || null,
          price_info: service.price_info || null,
          image_url: imageUrl?.trim() || null,
          is_active: true,
          display_order: await getNextServiceOrder(writer, service.business_id),
        })
        .select()
        .single();

      if (error) {
        return { success: false, message: friendlyDbError(error.message) };
      }

      orphan = undefined;
      return {
        success: true,
        message: 'Novo serviço cadastrado e publicado com sucesso no Guia!',
      };
    }

    const { data: updated, error } = await writer
      .from('business_services')
      .update({
        name: (service.title || '').trim(),
        description: cleanRichTextHtml(service.description) || null,
        icon_name: service.icon_name || null,
        price_info: service.price_info || null,
        image_url: imageUrl !== undefined ? (imageUrl?.trim() || null) : undefined,
        updated_at: new Date().toISOString(),
      })
      .eq('id', service.id)
      .eq('business_id', service.business_id)
      .select('id')
      .maybeSingle();

    if (error) {
      return { success: false, message: friendlyDbError(error.message) };
    }

    if (!updated) return { success: false, message: 'Serviço não encontrado.' };
    orphan = undefined;
    return {
      success: true,
      message: 'Serviço atualizado com sucesso!',
    };
  } catch (err: unknown) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Erro interno ao salvar serviço.',
    };
  } finally {
    if (orphan) {
      try {
        const { error } = await orphan.storage.remove([orphan.path]);
        if (error) console.error('Falha ao limpar imagem não vinculada ao serviço:', error.message);
      } catch (error) {
        console.error('Falha ao limpar imagem não vinculada ao serviço:', error);
      }
    }
  }
}

export async function moveServiceAction(
  serviceId: string,
  direction: 'up' | 'down'
): Promise<{ success: boolean; message: string }> {
  try {
    const supabase = await createServerSideClient();
    const { data: userRes } = await supabase.auth.getUser();
    const own = userRes?.user ? await findAdvertiserBusiness(supabase, userRes.user.id) : null;
    if (!own) return { success: false, message: 'Empresa do anunciante não localizada.' };
    const portalGuard = await guardActivePortalMutation(own.id);
    if (!portalGuard.ok) return { success: false, message: portalGuard.message };
    const writer: any = createServiceRoleClient() ?? supabase;

    const res = await moveBusinessService(writer, own.id, serviceId, direction);
    if (!res.success) return { success: false, message: friendlyDbError(res.error || 'Erro ao reordenar serviço.') };
    return { success: true, message: 'Ordem dos serviços atualizada.' };
  } catch (err: unknown) {
    return { success: false, message: err instanceof Error ? err.message : 'Erro interno ao reordenar serviço.' };
  }
}

export async function toggleServiceActiveAction(
  serviceId: string,
  isActive: boolean
): Promise<{ success: boolean; message: string }> {
  try {
    const supabase = await createServerSideClient();
    const { data: userRes } = await supabase.auth.getUser();
    const own = userRes?.user ? await findAdvertiserBusiness(supabase, userRes.user.id) : null;
    if (!own) return { success: false, message: 'Empresa do anunciante não localizada.' };
    const portalGuard = await guardActivePortalMutation(own.id);
    if (!portalGuard.ok) return { success: false, message: portalGuard.message };
    const writer: any = createServiceRoleClient() ?? supabase;

    // Só serviços da própria empresa; reativar também respeita a cota do plano.
    if (isActive) {
      const { count: activeCount } = await writer
        .from('business_services')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', own.id)
        .eq('is_active', true);
      const quotaError = await checkAdvertiserQuotaAction('services', activeCount ?? 0);
      if (quotaError) return { success: false, message: quotaError };
    }

    const { error } = await writer
      .from('business_services')
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq('id', serviceId)
      .eq('business_id', own.id);

    if (error) {
      return { success: false, message: friendlyDbError(error.message) };
    }

    return {
      success: true,
      message: isActive ? 'Serviço reativado e publicado no Guia.' : 'Serviço inativado temporariamente.',
    };
  } catch (err: unknown) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Erro ao alterar status do serviço.',
    };
  }
}

// ----------------------------------------------------------------------
// SERVER ACTIONS: BENEFÍCIOS
// ----------------------------------------------------------------------
export async function saveAdvertiserBenefitAction(
  benefit: Partial<AdvertiserBenefitItem> & { business_id: string }
): Promise<{ success: boolean; message: string }> {
  try {
    const supabase = await createServerSideClient();
    const { data: biz, error: bizErr } = await supabase
      .from('businesses')
      .select('tenant_id')
      .eq('id', benefit.business_id)
      .single();

    if (bizErr || !biz) {
      return { success: false, message: 'Empresa não encontrada.' };
    }
    const portalGuard = await guardActivePortalMutation(benefit.business_id);
    if (!portalGuard.ok) {
      return { success: false, message: portalGuard.message };
    }

    // Plano: o recurso precisa estar incluído e a cota não pode estar esgotada (vale também fora da interface).
    if (!benefit.id) {
      const { count: activeCount } = await (supabase as any).from('business_benefits').select('id', { count: 'exact', head: true }).eq('business_id', benefit.business_id).is('archived_at', null).in('status', ['scheduled', 'active', 'paused', 'exhausted']);
      const quotaError = await checkAdvertiserQuotaAction('benefits', activeCount ?? 0);
      if (quotaError) return { success: false, message: quotaError };
    }

    // Benefícios e ofertas passam por validação da plataforma: a oferta só entra no Guia depois da aprovação,
    // e a versão publicada de uma oferta existente continua no ar enquanto a alteração é analisada.
    const title = (benefit.title || '').trim();
    if (title.length < 3) return { success: false, message: 'Informe o título da oferta (mínimo de 3 caracteres).' };
    const payload = {
      title,
      description: (benefit.description || '').trim(),
      benefit_type: benefit.benefit_type || 'special_condition',
      discount_code: (benefit.promo_code || '').trim() || null,
      redeem_instructions: (benefit.rules || '').trim() || null,
      external_url: (benefit.external_url || '').trim() || null,
    };

    let previous: Record<string, unknown> | null = null;
    if (benefit.id) {
      const { data: current } = await (supabase as any)
        .from('business_benefits')
        .select('title, description, benefit_type, discount_code, redeem_instructions')
        .eq('id', benefit.id)
        .eq('business_id', benefit.business_id)
        .maybeSingle();
      previous = current ?? null;
    }

    const submitted = await submitBusinessChangeRequest(supabase, {
      businessId: benefit.business_id,
      entityType: 'benefit',
      entityId: benefit.id ?? null,
      action: benefit.id ? 'update' : 'create',
      payload,
      previous,
    });
    if (!submitted.ok) return { success: false, message: submitted.message };

    return {
      success: true,
      message: benefit.id
        ? 'Alteração da oferta enviada para validação da plataforma. A versão atual continua publicada até a aprovação.'
        : 'Oferta enviada para validação da plataforma. Ela aparece no Guia assim que for aprovada.',
    };
  } catch (err: unknown) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Erro interno ao salvar benefício.',
    };
  }
}

import {
  createBusinessEventAction,
  createBusinessPostAction,
} from '@/app/actions/events-and-posts';

// ----------------------------------------------------------------------
// SERVER ACTIONS: EVENTOS & POSTS (Delegando para autoridade canônica)
// ----------------------------------------------------------------------
export async function saveAdvertiserEventAction(
  event: Partial<AdvertiserEventItem> & { business_id: string }
): Promise<{ success: boolean; message: string }> {
  try {
    const supabase = await createServerSideClient();
    const { data: biz, error: bizErr } = await supabase
      .from('businesses')
      .select('tenant_id')
      .eq('id', event.business_id)
      .single();

    if (bizErr || !biz) {
      return { success: false, message: 'Empresa não encontrada.' };
    }
    const portalGuard = await guardActivePortalMutation(event.business_id);
    if (!portalGuard.ok) {
      return { success: false, message: portalGuard.message };
    }


    const res = await createBusinessEventAction({
      id: event.id,
      tenantId: biz.tenant_id,
      businessId: event.business_id,
      title: (event.title || '').trim(),
      description: event.description?.trim() || undefined,
      startsAt: event.event_date || new Date().toISOString(),
      locationName: event.location || undefined,
      externalTicketUrl: event.cta_link || undefined,
      coverImageUrl: event.image_url || undefined,
    });

    if (!res.success) {
      return { success: false, message: res.error || 'Erro ao salvar evento.' };
    }

    return {
      success: true,
      message: 'Evento salvo com sucesso!',
    };
  } catch (err: unknown) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Erro ao salvar evento.',
    };
  }
}

export async function saveAdvertiserPostAction(
  post: Partial<AdvertiserPostItem> & { business_id: string }
): Promise<{ success: boolean; message: string }> {
  try {
    const supabase = await createServerSideClient();
    const { data: biz, error: bizErr } = await supabase
      .from('businesses')
      .select('tenant_id')
      .eq('id', post.business_id)
      .single();

    if (bizErr || !biz) {
      return { success: false, message: 'Empresa não encontrada.' };
    }
    const portalGuard = await guardActivePortalMutation(post.business_id);
    if (!portalGuard.ok) {
      return { success: false, message: portalGuard.message };
    }


    const res = await createBusinessPostAction({
      id: post.id,
      tenantId: biz.tenant_id,
      businessId: post.business_id,
      title: (post.title || '').trim(),
      content: (post.content || '').trim(),
      publishedAt: post.published_at || new Date().toISOString(),
      coverImageUrl: post.image_url || undefined,
    });

    if (!res.success) {
      return { success: false, message: res.error || 'Erro ao salvar publicação.' };
    }

    return {
      success: true,
      message: 'Publicação registrada com sucesso!',
    };
  } catch (err: unknown) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Erro ao salvar publicação.',
    };
  }
}
