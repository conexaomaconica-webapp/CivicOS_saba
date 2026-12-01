'use server';

import { createServerSideClient } from '@/lib/supabase/server';
import { resolveLogoUrl, resolveCoverUrl } from '@/lib/business/business-media-helpers';
import { findAdvertiserBusiness } from '@/lib/advertiser/advertiser-access';
import { getCommercialPlanName } from '@/lib/billing/plans-service';
import { resolveAdvertiserRenewalDate, formatAdvertiserRenewalDate } from '@/lib/advertiser/advertiser-renewal';
import { getAdvertiserProfileDataAction } from '@/lib/advertiser/advertiser-profile-service';
import { visibleTextLength } from '@/lib/text/rich-text-clean';
import { getAdvertiserFeaturesAction } from '@/lib/advertiser/advertiser-entitlements';
import { resolveSingleBusinessCanonicalViewsCount } from '@/lib/analytics/canonical-views-reader';

export interface AdvertiserDashboardDTO {
  business: {
    id: string;
    name: string;
    slug: string;
    publication_status_label: string;
    is_published: boolean;
    payment_status_label: string;
    is_payment_up_to_date: boolean;
    plan_code: string;
    plan_name: string;
    expiration_date: string;
    completeness_percent: number;
    missing_fields: string[];
    logo_url?: string;
    cover_url?: string;
  };
  results30d: {
    total_views: number;
    views: number;
    interactions: number;
    whatsapp_clicks: number;
    route_clicks: number;
    website_clicks: number;
    growth_percent: number;
  };
  quotas: {
    photos_used: number;
    photos_limit: number;
    services_used: number;
    services_limit: number;
    benefits_used: number;
    benefits_limit: number;
    events_used: number;
    events_limit: number;
  };
  attention_alerts: Array<{
    id: string;
    type: 'warning' | 'info' | 'critical';
    title: string;
    description: string;
    action_label?: string;
    action_url?: string;
  }>;
}

function previousViewsCountFallback(count: unknown): number {
  return typeof count === 'number' && Number.isFinite(count) ? Math.max(0, count) : 0;
}

export async function getAdvertiserDashboardDTOAction(_userId?: string): Promise<AdvertiserDashboardDTO> {
  try {
    const supabase = await createServerSideClient();
    const { data: userRes } = await supabase.auth.getUser();

    let businessData: any = null;

    if (userRes?.user) {
      // Dono da empresa ou membro da equipe (co-dono, gestor...).
      businessData = await findAdvertiserBusiness(supabase, userRes.user.id);
    }

    if (!userRes?.user || !businessData) throw new Error('Empresa do anunciante não localizada.');

    const b = businessData;

    const [planFeatures, profile] = await Promise.all([getAdvertiserFeaturesAction(b.id), getAdvertiserProfileDataAction()]);
    const logoUrl = profile.business.logo_url || resolveLogoUrl(b.logo_url);
    const coverUrl = profile.business.cover_url || resolveCoverUrl(b.cover_url);
    const hasCover = coverUrl !== resolveCoverUrl(null);
    const activePlanCode = planFeatures?.planCode || b.plan_tier || b.plan_code || 'bronze';

    // Contagem real de registros ativos
    const bizId = b?.id || '';
    const photosCount = profile.gallery_photos.length;
    const { count: servicesCount } = await (supabase as any)
      .from('business_services')
      .select('*', { count: 'exact', head: true })
      .eq('business_id', bizId)
      .eq('is_active', true);
    const { count: benefitsCount } = await (supabase as any)
      .from('business_benefits')
      .select('*', { count: 'exact', head: true })
      .eq('business_id', bizId)
      .is('archived_at', null)
      .in('status', ['scheduled', 'active', 'paused', 'exhausted']);
    const { count: eventsCount } = await (supabase as any)
      .from('business_events')
      .select('*', { count: 'exact', head: true })
      .eq('business_id', bizId)
      .eq('is_active', true);

    const [{ data: locationRows }, { count: pendingConnections }] = await Promise.all([
      (supabase as any).from('business_locations').select('latitude, longitude').eq('business_id', bizId),
      (supabase as any).from('business_connections').select('id', { count: 'exact', head: true }).eq('business_id', bizId).eq('status', 'pendente'),
    ]);
    const hasMapLocation = (locationRows || []).some((l: any) => l.latitude != null && l.longitude != null);

    const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const sixtyDaysAgoIso = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
    const [
      totalViewsOfficial,
      { count: views30dCount },
      { count: prevViews30dCount },
      { count: whatsapp30dCount },
      { count: route30dCount },
      { count: website30dCount },
      { count: interactions30dCount },
      { data: subscription },
    ] = await Promise.all([
      resolveSingleBusinessCanonicalViewsCount(bizId, supabase),
      (supabase as any)
        .from('analytics_events')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', bizId)
        .eq('event_name', 'view')
        .gte('created_at', thirtyDaysAgoIso),
      (supabase as any)
        .from('analytics_events')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', bizId)
        .eq('event_name', 'view')
        .gte('created_at', sixtyDaysAgoIso)
        .lt('created_at', thirtyDaysAgoIso),
      (supabase as any)
        .from('analytics_events')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', bizId)
        .eq('event_name', 'whatsapp_click')
        .gte('created_at', thirtyDaysAgoIso),
      (supabase as any)
        .from('analytics_events')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', bizId)
        .in('event_name', ['route_click', 'directions_click'])
        .gte('created_at', thirtyDaysAgoIso),
      (supabase as any)
        .from('analytics_events')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', bizId)
        .eq('event_name', 'website_click')
        .gte('created_at', thirtyDaysAgoIso),
      (supabase as any)
        .from('analytics_events')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', bizId)
        .in('event_name', [
          'whatsapp_click',
          'phone_click',
          'website_click',
          'route_click',
          'directions_click',
          'benefit_click',
          'social_click',
          'instagram_click',
          'share',
        ])
        .gte('created_at', thirtyDaysAgoIso),
      (supabase as any)
        .from('subscriptions')
        .select('status, current_period_end, current_period_start, contract_term')
        .eq('business_id', bizId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    const previousViews = previousViewsCountFallback(prevViews30dCount);
    const views = previousViewsCountFallback(views30dCount);
    const whatsappClicks = previousViewsCountFallback(whatsapp30dCount);
    const routeClicks = previousViewsCountFallback(route30dCount);
    const websiteClicks = previousViewsCountFallback(website30dCount);
    const interactions = previousViewsCountFallback(interactions30dCount);
    const growthPercent = previousViews > 0 ? Math.round(((views - previousViews) / previousViews) * 100) : 0;
    const isPaymentUpToDate = subscription?.status === 'active';

    // Completude real do anúncio (cada item vale o mesmo peso) e as pendências que o anunciante pode resolver.
    const completenessChecks: Array<{ ok: boolean; label: string }> = [
      { ok: logoUrl !== resolveLogoUrl(null), label: 'Logomarca da empresa' },
      { ok: hasCover, label: 'Imagem de capa' },
      { ok: visibleTextLength(b.description) >= 60, label: 'Descrição da empresa (pelo menos 60 caracteres)' },
      { ok: Boolean(profile.business.phone || profile.business.whatsapp), label: 'Telefone ou WhatsApp de contato' },
      { ok: profile.business.hours?.some((row) => row.open_time && row.close_time) ?? false, label: 'Horário de funcionamento' },
      { ok: hasMapLocation, label: 'Endereço com localização no mapa' },
      { ok: (servicesCount || 0) > 0, label: 'Pelo menos um serviço cadastrado' },
      { ok: photosCount > 0, label: 'Fotos na galeria' },
    ];
    const completenessPercent = Math.round((completenessChecks.filter((c) => c.ok).length / completenessChecks.length) * 100);
    const missingFields = completenessChecks.filter((c) => !c.ok).map((c) => c.label);

    const photosLimit = planFeatures?.limits.photos ?? 0;
    const periodEnd = await resolveAdvertiserRenewalDate(supabase, b.id, b.tenant_id, subscription);
    const daysToRenew = periodEnd ? Math.ceil((periodEnd.getTime() - Date.now()) / 86_400_000) : null;
    const alerts: AdvertiserDashboardDTO['attention_alerts'] = [];
    if ((pendingConnections || 0) > 0) {
      alerts.push({
        id: 'pending-connections',
        type: 'warning',
        title: `${pendingConnections} ${pendingConnections === 1 ? 'conexão aguarda' : 'conexões aguardam'} a sua confirmação`,
        description: 'Confirmar o atendimento mostra o resultado da rede para a sua empresa e libera o registro no Mural.',
        action_label: 'Responder agora',
        action_url: '/anunciante/conexoes',
      });
    }
    if (!isPaymentUpToDate) {
      alerts.push({
        id: 'payment-pending',
        type: 'critical',
        title: 'Pagamento pendente',
        description: 'Regularize a assinatura para manter o anúncio ativo no Guia.',
        action_label: 'Ver faturas',
        action_url: '/anunciante/pagamentos',
      });
    }
    if (!hasCover) {
      alerts.push({
        id: 'cover-missing',
        type: 'info',
        title: 'Imagem de capa ainda não cadastrada',
        description: 'Uma capa aumenta a atração de clientes na página da empresa.',
        action_label: 'Adicionar capa',
        action_url: '/anunciante/empresa/midias',
      });
    }
    if (photosLimit > 0 && photosCount / photosLimit >= 0.8) {
      alerts.push({
        id: 'photos-quota',
        type: 'warning',
        title: `Cota de fotos quase esgotada (${photosCount} de ${photosLimit})`,
        description: 'Para publicar mais fotos, remova alguma ou conheça um plano superior.',
        action_label: 'Gerenciar fotos',
        action_url: '/anunciante/empresa/midias',
      });
    }
    if (daysToRenew !== null && daysToRenew >= 0 && daysToRenew <= 30) {
      alerts.push({
        id: 'renewal-near',
        type: 'info',
        title: `Renovação em ${daysToRenew} ${daysToRenew === 1 ? 'dia' : 'dias'}`,
        description: `A assinatura vigora até ${formatAdvertiserRenewalDate(periodEnd)}.`,
        action_label: 'Ver plano',
        action_url: '/anunciante/plano',
      });
    }

    const dto: AdvertiserDashboardDTO = {
      business: {
        id: b?.id || '',
        name: b?.name || '',
        slug: b?.slug || '',
        publication_status_label: b?.publication_status === 'published' ? 'Anúncio publicado' : 'Aguardando análise',
        is_published: b?.publication_status === 'published',
        payment_status_label: isPaymentUpToDate ? 'Pagamento em dia' : 'Pagamento pendente',
        is_payment_up_to_date: isPaymentUpToDate,
        plan_code: activePlanCode,
        plan_name: getCommercialPlanName(activePlanCode),
        expiration_date: formatAdvertiserRenewalDate(periodEnd),
        completeness_percent: completenessPercent,
        missing_fields: missingFields,
        logo_url: logoUrl,
        cover_url: coverUrl,
      },
      results30d: {
        total_views: totalViewsOfficial,
        views,
        interactions,
        whatsapp_clicks: whatsappClicks,
        route_clicks: routeClicks,
        website_clicks: websiteClicks,
        growth_percent: growthPercent,
      },
      quotas: {
        photos_used: photosCount,
        photos_limit: planFeatures?.limits.photos ?? 0,
        services_used: servicesCount || 0,
        services_limit: planFeatures?.limits.services ?? 0,
        benefits_used: benefitsCount || 0,
        benefits_limit: planFeatures?.limits.benefits ?? 0,
        events_used: eventsCount || 0,
        events_limit: planFeatures?.limits.events ?? 0,
      },
      attention_alerts: alerts,
    };

    return dto;
  } catch (err: any) {
    console.error('Erro ao carregar dashboard do anunciante:', err);
    return {
      business: {
        id: '',
        name: '',
        slug: '',
        publication_status_label: '',
        is_published: false,
        payment_status_label: '',
        is_payment_up_to_date: false,
        plan_code: '',
        plan_name: '',
        expiration_date: '',
        completeness_percent: 0,
        missing_fields: [],
        logo_url: '/logoconexao_red_vert.png',
        cover_url: '/capa-padrao.jpg',
      },
      results30d: {
        total_views: 0,
        views: 0,
        interactions: 0,
        whatsapp_clicks: 0,
        route_clicks: 0,
        website_clicks: 0,
        growth_percent: 0,
      },
      quotas: {
        photos_used: 0,
        photos_limit: 0,
        services_used: 0,
        services_limit: 0,
        benefits_used: 0,
        benefits_limit: 0,
        events_used: 0,
        events_limit: 0,
      },
      attention_alerts: [],
    };
  }
}
