import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { MAX_BUSINESS_CERTIFICATIONS, normalizeCertificationZoom, planAllowsCertifications } from '@/lib/business/certifications';
import { fetchMainHomeCategories } from '@/lib/directory/home-main-categories';
import { isSafeImageCoverUrl, resolveCoverUrlFromMediaList, sortMediaImagesFirst } from '@/lib/business/cover-url-guard';
import {
  resolveCanonicalViewsCountsMap,
  resolveSingleBusinessCanonicalViewsCount,
} from '@/lib/analytics/canonical-views-reader';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Version',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

function canonicalHost() {
  const configured = process.env.MOBILE_CANONICAL_HOST?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV !== 'production') return 'localhost:3000';
  return 'conexaomaconica.com.br';
}

export async function GET(request: Request) {
  const host = canonicalHost();
  if (!host) {
    return NextResponse.json(
      { error: 'MOBILE_CANONICAL_HOST não configurado' },
      { status: 503, headers: { 'Cache-Control': 'no-store', ...corsHeaders } }
    );
  }

  const params = new URL(request.url).searchParams;
  const slugParam = params.get('slug')?.trim() || null;
  const slugsRaw = params.get('slugs')?.trim() || '';
  const slugsFilter = slugsRaw
    ? Array.from(new Set(slugsRaw.split(',').map((s) => s.trim()).filter(Boolean))).slice(0, 100)
    : null;
  const hasBenefitsParam = params.get('has_benefits') === 'true' ? true : null;
  const city = params.get('city')?.trim() || null;
  const query = params.get('q')?.trim() || null;
  const category = params.get('category')?.trim() || null;
  const page = Math.max(1, Number(params.get('page') || 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(params.get('page_size') || 12) || 12));
  if (city && city.length > 120) return NextResponse.json({ error: 'Cidade inválida' }, { status: 400 });

  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !supabaseKey) return NextResponse.json({ error: 'Supabase público não configurado' }, { status: 503 });
    const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const dbReader = serviceRoleKey
      ? createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
      : supabase;
    const db = supabase as any;
    const adminDb = dbReader as any;

    if (slugParam) {
      const { data: detailRows } = await db.rpc('public_business_detail', { p_host: host, p_business_slug: slugParam });
      const detail = Array.isArray(detailRows) && detailRows[0] ? { ...detailRows[0] } : null;
      if (!detail) {
        return NextResponse.json({ error: 'Empresa não encontrada' }, { status: 404, headers: { 'Cache-Control': 'no-store', ...corsHeaders } });
      }
      const bizId = detail.business_id || detail.id;
      if (bizId) {
        const [vCount, { data: attrRows }, { data: recRows }, { data: certRows }, { data: svcRows }, { data: benRows }, { data: eventsRows }, { data: postsRows }] = await Promise.all([
          resolveSingleBusinessCanonicalViewsCount(bizId, adminDb).catch(() => 0),
          adminDb
            .from('business_attributes')
            .select('attribute_key, attribute_value')
            .eq('business_id', bizId)
            .then((r: any) => r, () => ({ data: [] })),
          db
            .from('institutional_recognitions')
            .select('key, title, description, seal_url, compact_seal_url, header_display, header_scale, card_display, is_active, priority_order')
            .in('key', ['pedra_fundamental', 'selo_ouro', 'selo_prata', 'selo_bronze', 'coluna_de_honra'])
            .order('priority_order', { ascending: true })
            .then((r: any) => r, () => ({ data: [] })),
          adminDb
            .from('business_certifications')
            .select('id, image_url, display_order, zoom_percent')
            .eq('business_id', bizId)
            .order('display_order', { ascending: true })
            .order('created_at', { ascending: true })
            .then((r: any) => r, () => ({ data: [] })),
          adminDb
            .from('business_services')
            .select('id, image_url, action_url')
            .eq('business_id', bizId)
            .eq('is_active', true)
            .then((r: any) => r, () => ({ data: [] })),
          adminDb
            .from('business_benefits')
            .select('id, external_url, discount_percentage')
            .eq('business_id', bizId)
            .eq('is_active', true)
            .then((r: any) => r, () => ({ data: [] })),
          adminDb
            .from('business_events')
            .select('id, title, description, starts_at, ends_at, location_name, address, cover_image_url, external_ticket_url, publication_status, is_active')
            .eq('business_id', bizId)
            .eq('is_active', true)
            .eq('publication_status', 'published')
            .order('starts_at', { ascending: false })
            .then((r: any) => r, () => ({ data: [] })),
          adminDb
            .from('business_posts')
            .select('id, title, summary, content, cover_image_url, published_at, created_at, publication_status, is_active')
            .eq('business_id', bizId)
            .eq('is_active', true)
            .eq('publication_status', 'published')
            .order('published_at', { ascending: false })
            .order('created_at', { ascending: false })
            .then((r: any) => r, () => ({ data: [] })),
        ]);
        if (Array.isArray(eventsRows)) {
          detail.events = eventsRows;
        }
        if (Array.isArray(postsRows)) {
          detail.posts = postsRows;
        }
        if (Array.isArray(detail.services)) {
          const serviceExtras = new Map<string, { image_url?: string; action_url?: string }>(
            (Array.isArray(svcRows) ? svcRows : []).map((s: any) => [String(s.id), s])
          );
          detail.services = detail.services.map((s: any) => ({
            ...s,
            action_url: serviceExtras.get(String(s.id))?.action_url ?? null,
              image_url: s.image_url ?? serviceExtras.get(String(s.id))?.image_url ?? null,
          }));
        }
        if (Array.isArray(detail.benefits)) {
          const benMap = new Map<string, any>(
            (Array.isArray(benRows) ? benRows : []).map((b: any) => [String(b.id), b])
          );
          detail.benefits = detail.benefits.map((b: any) => {
            const extra: any = benMap.get(String(b.id));
            const rawPct = b.discount_percentage ?? extra?.discount_percentage ?? null;
            const numPct = rawPct != null ? Number(rawPct) : null;
            return {
              ...b,
              discount_percentage: numPct !== null && numPct > 0 ? numPct : null,
              external_url: b.external_url ?? extra?.external_url ?? null,
            };
          });
        }
        detail.views_count = typeof vCount === 'number' ? vCount : 0;
        // Certificações de mercado (ISO etc.): exclusivas do Plano Acácia.
        detail.certifications = planAllowsCertifications(detail.effective_plan_code || detail.plan_code || detail.plan_tier)
          ? (Array.isArray(certRows) ? certRows : [])
              .filter((c: any) => c?.image_url)
              .slice(0, MAX_BUSINESS_CERTIFICATIONS)
              .map((c: any) => ({ id: String(c.id), url: String(c.image_url), zoom_percent: normalizeCertificationZoom(c.zoom_percent) }))
          : [];
        if (Array.isArray(recRows) && recRows.length > 0) {
          detail.recognitions = recRows;
        }
        if (Array.isArray(attrRows)) {
          for (const attr of attrRows) {
            if (attr.attribute_key === 'cover_offset_y') detail.cover_offset_y = Number(attr.attribute_value);
            if (attr.attribute_key === 'cover_zoom') detail.cover_zoom = Number(attr.attribute_value);
            if (attr.attribute_key === 'cover_fit_mode') detail.cover_fit_mode = attr.attribute_value;
            if (attr.attribute_key === 'cover_background_color') detail.cover_background_color = attr.attribute_value;
            if (attr.attribute_key === 'logo_background_color' || attr.attribute_key === 'logo_bg_color') detail.logo_background_color = attr.attribute_value;
          }
        }
        if (Array.isArray(detail.media)) {
          detail.media = sortMediaImagesFirst(detail.media);
        }
        detail.cover_url = resolveCoverUrlFromMediaList(detail.media, detail.cover_url);
      }
      return NextResponse.json({ detail }, { headers: { 'Cache-Control': 'no-store', ...corsHeaders } });
    }

    const [{ data: settings, error: settingsError }, { data: homeData, error: homeError }, { data: activeCategories }, { data: recognitions }] = await Promise.all([
      db
        .rpc('_resolve_public_tenant_id', { p_host: host })
        .then(async ({ data: tenantId, error }: { data: string | null; error: Error | null }) => {
          if (error || !tenantId) return { data: null, error: error ?? new Error('Tenant não resolvido') };
          return adminDb
            .from('directory_home_settings')
            .select('hero_title, hero_subtitle, hero_search_placeholder, sections_config')
            .eq('tenant_id', tenantId)
            .maybeSingle();
        }),
      db.rpc('public_directory_home_data', { p_host: host, p_city: city }),
      db.rpc('public_directory_categories', { p_host: host }).then((r: any) => r, () => ({ data: null })),
      db
        .from('institutional_recognitions')
        .select('key, title, description, seal_url, compact_seal_url, header_display, header_scale, card_display, is_active, priority_order')
        .in('key', ['pedra_fundamental', 'selo_ouro', 'selo_prata', 'selo_bronze', 'coluna_de_honra'])
        .order('priority_order', { ascending: true })
        .then((r: any) => r, () => ({ data: [] })),
    ]);

    if (settingsError || homeError) {
      return NextResponse.json(
        { error: 'Guia indisponível' },
        { status: 503, headers: { 'Cache-Control': 'no-store', ...corsHeaders } }
      );
    }
    const payload = (homeData && typeof homeData === 'object' ? homeData : {}) as Record<string, unknown>;
    const clientPlatformRaw = (request.headers.get('x-client-platform') || request.headers.get('user-agent') || '').toLowerCase();
    const detectedPlatform = /ios|iphone|ipad/.test(clientPlatformRaw)
      ? 'ios'
      : /android/.test(clientPlatformRaw)
        ? 'android'
        : 'web_mobile';
    const cycleParam = params.get('cycle')?.trim() || null;
    const validCycle = cycleParam && /^[0-9a-f-]{36}$/i.test(cycleParam) ? cycleParam : null;

    const searchRpcParams: Record<string, unknown> = {
      p_host: host,
      p_query: query,
      p_city: city,
      p_category_slug: category,
      p_verified: null,
      p_has_benefits: hasBenefitsParam,
      p_sort: 'relevance',
      p_page: slugsFilter && slugsFilter.length > 0 ? 1 : page,
      p_page_size: slugsFilter && slugsFilter.length > 0 ? Math.max(slugsFilter.length, 50) : pageSize,
      p_rotation_cycle_id: validCycle,
      p_origin: 'home',
      p_platform: detectedPlatform,
    };
    if (slugsFilter && slugsFilter.length > 0) {
      searchRpcParams.p_slugs = slugsFilter;
    }
    const { data: searchData, error: searchError } = await db.rpc('public_businesses_search', searchRpcParams);
    if (searchError) {
      return NextResponse.json(
        { error: 'Empresas indisponíveis' },
        { status: 503, headers: { 'Cache-Control': 'no-store', ...corsHeaders } }
      );
    }

    const rawBusinesses: any[] = Array.isArray(searchData?.items) ? searchData.items : [];
    const rawSponsored: any[] = Array.isArray(payload.sponsored) ? payload.sponsored : [];
    const allBizIds = Array.from(
      new Set(
        [...rawBusinesses, ...rawSponsored]
          .map((b: any) => b?.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    );

    const viewsMap = new Map<string, number>();
    const attrsMap = new Map<string, Record<string, any>>();
    const validCoverMap = new Map<string, string>();

    for (const b of [...rawBusinesses, ...rawSponsored]) {
      if (b && typeof b.id === 'string' && !validCoverMap.has(b.id) && isSafeImageCoverUrl(b.cover_url)) {
        validCoverMap.set(b.id, b.cover_url.trim());
      }
    }

    if (allBizIds.length > 0) {
      const missingCoverBizIds = allBizIds.filter((id) => !validCoverMap.has(id));
      const [canonicalCountsMap, { data: attrRows }, { data: coverMediaRows }] = await Promise.all([
        resolveCanonicalViewsCountsMap(allBizIds, adminDb).catch(() => ({} as Record<string, number>)),
        adminDb
          .from('business_attributes')
          .select('business_id, attribute_key, attribute_value')
          .in('business_id', allBizIds)
          .in('attribute_key', ['cover_offset_y', 'cover_zoom', 'cover_fit_mode', 'cover_background_color', 'logo_background_color', 'logo_bg_color'])
          .then((r: any) => r, () => ({ data: [] })),
        missingCoverBizIds.length > 0
          ? adminDb
              .from('business_media')
              .select('business_id, url, media_type, display_order')
              .in('business_id', missingCoverBizIds)
              .in('media_type', ['cover', 'image'])
              .order('display_order', { ascending: true })
              .order('created_at', { ascending: true })
              .then((r: any) => r, () => ({ data: [] }))
          : Promise.resolve({ data: [] }),
      ]);

      if (Array.isArray(coverMediaRows)) {
        for (const row of coverMediaRows) {
          if (row?.business_id && !validCoverMap.has(row.business_id) && isSafeImageCoverUrl(row.url)) {
            validCoverMap.set(row.business_id, row.url.trim());
          }
        }
      }

      for (const [bId, cnt] of Object.entries(canonicalCountsMap)) {
        viewsMap.set(bId, cnt);
      }

      if (Array.isArray(attrRows)) {
        for (const row of attrRows) {
          if (!row?.business_id) continue;
          const current = attrsMap.get(row.business_id) || {};
          if (row.attribute_key === 'cover_offset_y') current.cover_offset_y = Number(row.attribute_value);
          if (row.attribute_key === 'cover_zoom') current.cover_zoom = Number(row.attribute_value);
          if (row.attribute_key === 'cover_fit_mode') current.cover_fit_mode = row.attribute_value;
          if (row.attribute_key === 'cover_background_color') current.cover_background_color = row.attribute_value;
          if (row.attribute_key === 'logo_background_color' || row.attribute_key === 'logo_bg_color') current.logo_background_color = row.attribute_value;
          attrsMap.set(row.business_id, current);
        }
      }
    }

    const enrichBiz = (b: any) => {
      if (!b || typeof b !== 'object') return b;
      const extra = attrsMap.get(b.id) || {};
      const resolvedCover = isSafeImageCoverUrl(b.cover_url)
        ? b.cover_url.trim()
        : (validCoverMap.get(b.id) ?? null);
      const publicBusiness = { ...b };
      delete publicBusiness.matched_by_sql;
      delete publicBusiness.sql_rank;
      delete publicBusiness.relevance_score;
      return {
        ...publicBusiness,
        cover_url: resolvedCover,
        views_count: viewsMap.get(b.id) ?? b.views_count ?? 0,
        ...extra,
      };
    };

    const activeCatsArray = Array.isArray(activeCategories) ? activeCategories : [];
    const homeCatsArray = Array.isArray(payload.categories) ? payload.categories : [];
    const seenSlugs = new Set<string>();
    const mergedCats: any[] = [];
    for (const c of activeCatsArray) {
      if (c?.slug && !seenSlugs.has(c.slug)) {
        seenSlugs.add(c.slug);
        mergedCats.push(c);
      }
    }
    for (const c of homeCatsArray) {
      if (c?.slug && !seenSlugs.has(c.slug)) {
        seenSlugs.add(c.slug);
        mergedCats.push(c);
      }
    }

    // Categorias principais da home (mesma regra da home web): destaques do painel; sem destaque, as principais do prontuário 360 (máx. 10).
    let homeCategories: unknown[] = [];
    try {
      const { data: tenantIdForHome } = await db.rpc('_resolve_public_tenant_id', { p_host: host });
      if (typeof tenantIdForHome === 'string' && tenantIdForHome) {
        homeCategories = await fetchMainHomeCategories(adminDb, tenantIdForHome, activeCatsArray);
      }
    } catch {
      homeCategories = [];
    }

    const rawBanners = Array.isArray(payload.banners) ? payload.banners : [];
    let enrichedBanners = rawBanners;
    if (rawBanners.length > 0) {
      try {
        const bannerIds = rawBanners
          .map((b: any) => b?.id)
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);
        if (bannerIds.length > 0) {
          const { data: extraRows } = await adminDb
            .from('directory_banners')
            .select('id, action_type, target_image_url, target_pdf_url')
            .in('id', bannerIds);
          if (Array.isArray(extraRows) && extraRows.length > 0) {
            const extraMap = new Map<string, any>(extraRows.map((r: any) => [r.id, r]));
            enrichedBanners = rawBanners.map((b: any) => {
              const extra = extraMap.get(b?.id);
              return extra
                ? {
                    ...b,
                    action_type: extra.action_type ?? null,
                    target_image_url: extra.target_image_url ?? null,
                    target_pdf_url: extra.target_pdf_url ?? null,
                  }
                : b;
            });
          }
        }
      } catch {
        // Retrocompatível se colunas ainda não existirem
      }
    }

    const rpcSettings = (payload.settings && typeof payload.settings === 'object' ? payload.settings : {}) as Record<string, unknown>;
    return NextResponse.json({
      settings: settings ?? rpcSettings,
      banners: enrichedBanners,
      categories: mergedCats,
      home_categories: homeCategories,
      sponsored: rawSponsored.map(enrichBiz),
      businesses: rawBusinesses.map(enrichBiz),
      recognitions: Array.isArray(recognitions) ? recognitions : [],
      pagination: { page, page_size: pageSize, total: Number(searchData?.total || 0), total_pages: Number(searchData?.total_pages || 0) },
      available_cities: Array.isArray(payload.available_cities) ? payload.available_cities : [],
    }, { headers: { 'Cache-Control': 'no-store', Vary: 'Accept, X-Client-Version', ...corsHeaders } });
  } catch {
    return NextResponse.json(
      { error: 'Guia indisponível' },
      { status: 503, headers: { 'Cache-Control': 'no-store', ...corsHeaders } }
    );
  }
}
