import { Capacitor } from '@capacitor/core';

export function serviceActionUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const link = value.trim();
  if (/\s|\\/.test(link) || link.startsWith('//')) return null;
  if (link.startsWith('/')) return link;
  if (!/^https?:\/\//i.test(link)) return null;
  try {
    return new URL(link).href;
  } catch {
    return null;
  }
}

export type MobileGuideSection = {
  id: string;
  enabled: boolean;
  order: number;
};

export type MobileGuideSettings = {
  hero_title: string | null;
  hero_subtitle: string | null;
  hero_search_placeholder: string | null;
  sections_config: MobileGuideSection[];
};

export type MobileGuideBannerActionType =
  | 'none'
  | 'internal_link'
  | 'external_link'
  | 'image_modal'
  | 'pdf_document';

export type MobileGuideBanner = {
  id: string;
  title: string | null;
  subtitle: string | null;
  cta_text: string | null;
  cta_url: string | null;
  action_type?: MobileGuideBannerActionType | null;
  target_image_url?: string | null;
  target_pdf_url?: string | null;
  image_mobile_url: string | null;
  image_desktop_url: string | null;
};
export type MobileGuideCategory = { id: string; name: string; slug: string; icon_name: string | null; business_count?: number };
export type MobileGuideSponsoredBusiness = {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  state: string | null;
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  logo_url: string | null;
  cover_url: string | null;
  description: string | null;
  category_name: string | null;
  category_slug: string | null;
  plan_tier: string | null;
  is_featured: boolean;
  is_pedra_fundamental?: boolean;
  views_count?: number;
  cover_offset_y?: number | null;
  cover_zoom?: number | null;
  cover_fit_mode?: 'cover' | 'contain' | null;
  cover_background_color?: string | null;
  logo_background_color?: string | null;
};

/** Máximo de categorias exibidas na home do app quando o servidor não informa as principais. */
export const MOBILE_MAIN_CATEGORIES_MAX = 10;

const VIDEO_HOST_PATTERNS = [
  /(^|\.)youtube\.com$/i,
  /(^|\.)youtu\.be$/i,
  /(^|\.)youtube-nocookie\.com$/i,
  /(^|\.)vimeo\.com$/i,
  /(^|\.)dailymotion\.com$/i,
  /(^|\.)dai\.ly$/i,
  /(^|\.)tiktok\.com$/i,
  /(^|\.)loom\.com$/i,
  /(^|\.)fb\.watch$/i,
];

const VIDEO_PATH_OR_EXT_REGEX =
  /\.(mp4|webm|mov|m4v|avi|mkv|m3u8|mp3|wav|ogg)(?:[?#]|$)/i;

const SOCIAL_VIDEO_PATH_REGEX =
  /\/(shorts|watch|embed|reel|reels)\b/i;

/**
 * Verifica se uma URL é segura para ser usada como imagem de capa (rejeita links do YouTube, Vimeo, Reels, MP4 etc.,
 * aceitando qualquer formato de imagem válido como .webp, .png, .jpg, .jpeg, .avif, .svg ou URL de imagem de CDN).
 */
export function isSafeImageCoverUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (VIDEO_PATH_OR_EXT_REGEX.test(trimmed)) return false;
  if (trimmed.startsWith('/')) return true;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (VIDEO_HOST_PATTERNS.some((pattern) => pattern.test(host))) return false;
    if (
      (host.includes('instagram.com') || host.includes('facebook.com')) &&
      SOCIAL_VIDEO_PATH_REGEX.test(parsed.pathname)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Mescla registros de empresas preservando todos os atributos enriquecidos (sponsored / BFF),
 * mas nunca permitindo que uma URL de vídeo ou nula sobrescreva uma URL de imagem de capa válida.
 */
export function mergeBusinessRecords(
  baseRow: Record<string, unknown>,
  extraRow?: Record<string, unknown>,
): Record<string, unknown> {
  if (!extraRow) return baseRow;
  const baseCover = isSafeImageCoverUrl(baseRow.cover_url) ? baseRow.cover_url.trim() : null;
  const extraCover = isSafeImageCoverUrl(extraRow.cover_url) ? extraRow.cover_url.trim() : null;
  return {
    ...baseRow,
    ...extraRow,
    cover_url: baseCover ?? extraCover ?? null,
  };
}

/**
 * Categorias principais para a home do app (topo e "Explore por Categoria").
 * Usa a lista do servidor (destaques do painel ou principais do prontuário 360, mesma regra da home web);
 * se ela não vier (BFF indisponível/versão antiga), cai nas primeiras com empresas — nunca todas.
 */
export function pickMainCategories<T extends { business_count?: number }>(
  allCategories: T[],
  serverMain: T[] | undefined,
  max: number = MOBILE_MAIN_CATEGORIES_MAX,
): T[] {
  if (serverMain && serverMain.length > 0) return serverMain;
  const withBusinesses = allCategories.filter((c) => (c.business_count ?? 0) > 0);
  return (withBusinesses.length > 0 ? withBusinesses : allCategories).slice(0, Math.max(1, max));
}

export type MobileGuideHomeData = {
  settings: MobileGuideSettings;
  banners: MobileGuideBanner[];
  categories: MobileGuideCategory[];
  /** Categorias principais da home (regra do servidor, com reserva local). */
  main_categories: MobileGuideCategory[];
  sponsored: MobileGuideSponsoredBusiness[];
  rotation_cycle_id?: string | null;
  businesses: MobileGuideSponsoredBusiness[];
  available_cities: string[];
};

export class MobileGuideServiceError extends Error {}

function normalizeSectionConfig(value: unknown): MobileGuideSection[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .filter((item) => typeof item.id === 'string')
    .map((item, index) => ({
      id: String(item.id),
      enabled: item.enabled !== false,
      order: Number.isFinite(Number(item.order)) ? Number(item.order) : index + 1,
    }))
    .sort((a, b) => a.order - b.order);
}

function normalizeBannerAction(raw: unknown): MobileGuideBannerActionType | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim() as MobileGuideBannerActionType;
  return v === 'none' || v === 'internal_link' || v === 'external_link' || v === 'image_modal' || v === 'pdf_document'
    ? v
    : null;
}

function parseHomeData(value: unknown, activeCategoriesList?: unknown[]): MobileGuideHomeData {
  if (!value || typeof value !== 'object') throw new MobileGuideServiceError('Resposta inválida do Guia');
  const payload = value as Record<string, unknown>;
  const rawSettings = (payload.settings && typeof payload.settings === 'object' ? payload.settings : {}) as Record<string, unknown>;
  const asRecord = (item: unknown) => item && typeof item === 'object' ? item as Record<string, unknown> : {};
  const banners = (Array.isArray(payload.banners) ? payload.banners : [])
    .map((item) => {
      const row = asRecord(item);
      return {
        id: String(row.id ?? ''),
        title: typeof row.title === 'string' ? row.title : null,
        subtitle: typeof row.subtitle === 'string' ? row.subtitle : null,
        cta_text: typeof row.cta_text === 'string' ? row.cta_text : null,
        cta_url: typeof row.cta_url === 'string' ? row.cta_url : null,
        action_type: normalizeBannerAction(row.action_type),
        target_image_url: typeof row.target_image_url === 'string' ? row.target_image_url : null,
        target_pdf_url: typeof row.target_pdf_url === 'string' ? row.target_pdf_url : null,
        image_mobile_url: typeof row.image_mobile_url === 'string' ? row.image_mobile_url : null,
        image_desktop_url: typeof row.image_desktop_url === 'string' ? row.image_desktop_url : null,
      };
    })
    .filter((item) => item.id);

  const rawActiveCats = (Array.isArray(activeCategoriesList) ? activeCategoriesList : [])
    .map((item) => {
      const row = asRecord(item);
      return {
        id: String(row.id ?? ''),
        name: String(row.name ?? ''),
        slug: String(row.slug ?? ''),
        icon_name: typeof row.icon_name === 'string' ? row.icon_name : null,
        business_count: Number(row.business_count) || 0,
      };
    })
    .filter((item) => item.id && item.name && item.slug);

  const rawHomeCats = (Array.isArray(payload.categories) ? payload.categories : [])
    .map((item) => {
      const row = asRecord(item);
      return {
        id: String(row.id ?? ''),
        name: String(row.name ?? ''),
        slug: String(row.slug ?? ''),
        icon_name: typeof row.icon_name === 'string' ? row.icon_name : null,
        business_count: Number(row.business_count) || 0,
      };
    })
    .filter((item) => item.id && item.name && item.slug);

  const rawMainCats = (Array.isArray(payload.home_categories) ? payload.home_categories : [])
    .map((item) => {
      const row = asRecord(item);
      return {
        id: String(row.id ?? ''),
        name: String(row.name ?? ''),
        slug: String(row.slug ?? ''),
        icon_name: typeof row.icon_name === 'string' ? row.icon_name : null,
        business_count: Number(row.business_count) || 0,
      };
    })
    .filter((item) => item.id && item.name && item.slug);

  const seenSlugs = new Set<string>();
  const categories: MobileGuideCategory[] = [];

  for (const cat of rawActiveCats) {
    if (!seenSlugs.has(cat.slug)) {
      seenSlugs.add(cat.slug);
      categories.push(cat);
    }
  }
  for (const cat of rawHomeCats) {
    if (!seenSlugs.has(cat.slug)) {
      seenSlugs.add(cat.slug);
      categories.push(cat);
    }
  }

  categories.sort((a, b) => {
    const aCount = a.business_count ?? 0;
    const bCount = b.business_count ?? 0;
    if (aCount > 0 && bCount === 0) return -1;
    if (aCount === 0 && bCount > 0) return 1;
    if (aCount > 0 && bCount > 0) return bCount - aCount;
    return 0;
  });
  const parseBusinesses = (items: unknown[]): MobileGuideSponsoredBusiness[] =>
    items
      .map((item): MobileGuideSponsoredBusiness => {
        const row = asRecord(item);
        return {
          id: String(row.id ?? ''),
          name: String(row.name ?? ''),
          slug: String(row.slug ?? ''),
          city: typeof row.city === 'string' ? row.city : null,
          state: typeof row.state === 'string' ? row.state : null,
          logo_url: typeof row.logo_url === 'string' ? row.logo_url : null,
          cover_url: isSafeImageCoverUrl(row.cover_url) ? row.cover_url.trim() : null,
          description:
            typeof row.description === 'string'
              ? row.description
              : typeof row.short_description === 'string'
                ? row.short_description
                : null,
          category_name: typeof row.category_name === 'string' ? row.category_name : null,
          category_slug: typeof row.category_slug === 'string' ? row.category_slug : null,
          plan_tier:
            typeof row.plan_tier === 'string'
              ? row.plan_tier
              : typeof row.plan_code === 'string'
                ? row.plan_code
                : null,
          latitude:
            typeof row.latitude === 'number'
              ? row.latitude
              : typeof row.latitude === 'string' && !isNaN(Number(row.latitude))
                ? Number(row.latitude)
                : null,
          longitude:
            typeof row.longitude === 'number'
              ? row.longitude
              : typeof row.longitude === 'string' && !isNaN(Number(row.longitude))
                ? Number(row.longitude)
                : null,
          address: typeof row.address === 'string' ? row.address : null,
          is_featured: row.is_featured === true,
          is_pedra_fundamental: row.is_pedra_fundamental === true,
          views_count: typeof row.views_count === 'number' ? row.views_count : undefined,
          cover_offset_y:
            typeof row.cover_offset_y === 'number'
              ? row.cover_offset_y
              : typeof row.cover_offset_y === 'string' && !isNaN(Number(row.cover_offset_y))
                ? Number(row.cover_offset_y)
                : null,
          cover_zoom:
            typeof row.cover_zoom === 'number'
              ? row.cover_zoom
              : typeof row.cover_zoom === 'string' && !isNaN(Number(row.cover_zoom))
                ? Number(row.cover_zoom)
                : null,
          cover_fit_mode:
            row.cover_fit_mode === 'contain' || row.cover_fit_mode === 'cover'
              ? row.cover_fit_mode
              : null,
          cover_background_color:
            typeof row.cover_background_color === 'string' ? row.cover_background_color : null,
          logo_background_color:
            typeof row.logo_background_color === 'string' ? row.logo_background_color : null,
        };
      })
      .filter((item) => item.id && item.name);

  return {
    settings: {
      hero_title: typeof rawSettings.hero_title === 'string' ? rawSettings.hero_title : null,
      hero_subtitle: typeof rawSettings.hero_subtitle === 'string' ? rawSettings.hero_subtitle : null,
      hero_search_placeholder: typeof rawSettings.hero_search_placeholder === 'string' ? rawSettings.hero_search_placeholder : null,
      sections_config: normalizeSectionConfig(rawSettings.sections_config),
    },
    banners,
    categories,
    main_categories: pickMainCategories(categories, rawMainCats),
    sponsored: parseBusinesses(Array.isArray(payload.sponsored) ? payload.sponsored : []),
    rotation_cycle_id: typeof payload.rotation_cycle_id === 'string' ? payload.rotation_cycle_id : null,
    businesses: parseBusinesses(Array.isArray(payload.businesses) ? payload.businesses : []),
    available_cities: Array.isArray(payload.available_cities)
      ? payload.available_cities.filter((city): city is string => typeof city === 'string')
      : [],
  };
}

async function loadFromDirectSupabase(
  fetchImpl: typeof fetch,
  filters?: GuideFilters | string,
): Promise<MobileGuideHomeData> {
  const supabaseUrl = 'https://rwvztwsjcjljphqttiws.supabase.co';
  const anonKey =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ3dnp0d3NqY2psanBocXR0aXdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3ODk4MTIsImV4cCI6MjEwMTM2NTgxMn0.1p7e82BNjYQBKkOdbSlXZ0WLiV-Hl8T-IGicUTn9GHc';
  const host = 'localhost:3000';

  const origin = typeof filters === 'object' ? filters.origin ?? 'home' : 'home';
  let cityParam: string | null = null;
  let queryParam: string | null = null;
  let categoryParam: string | null = null;
  let hasBenefitsParam: boolean | null = null;

  if (typeof filters === 'string') {
    cityParam = filters.trim() || null;
  } else if (filters) {
    cityParam = filters.city?.trim() || null;
    queryParam = filters.query?.trim() || null;
    categoryParam = filters.category?.trim() || null;
    hasBenefitsParam = filters.hasBenefits === true ? true : null;
  }

  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    'Content-Type': 'application/json',
  };

  const bffUrl = new URL('https://www.conexaomaconica.com.br/api/mobile/guide');
  bffUrl.searchParams.set('origin', origin);
  if (cityParam) bffUrl.searchParams.set('city', cityParam);
  if (queryParam) bffUrl.searchParams.set('q', queryParam);
  if (categoryParam) bffUrl.searchParams.set('category', categoryParam);
  if (hasBenefitsParam) bffUrl.searchParams.set('has_benefits', 'true');
  bffUrl.searchParams.set('page_size', '100');
  bffUrl.searchParams.set('_t', String(Date.now()));

  const [homeRes, searchRes, categoriesRes, bffRes] = await Promise.all([
    fetchImpl(`${supabaseUrl}/rest/v1/rpc/public_directory_home_data`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_host: host, p_city: cityParam }),
    }),
    fetchImpl(`${supabaseUrl}/rest/v1/rpc/public_businesses_search`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        p_host: host,
        p_query: queryParam,
        p_city: cityParam,
        p_category_slug: categoryParam,
        p_verified: null,
        p_has_benefits: hasBenefitsParam,
        p_origin: origin,
        p_platform: Capacitor.getPlatform(),
        p_sort: 'relevance',
        p_page: 1,
        p_page_size: 100,
      }),
    }),
    fetchImpl(`${supabaseUrl}/rest/v1/rpc/public_directory_categories`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_host: host }),
    }).catch(() => null),
    fetchWithTimeout(
      fetchImpl,
      bffUrl.toString(),
      {
        headers: {
          Accept: 'application/json',
          'x-client-platform': Capacitor.getPlatform(),
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
        cache: 'no-store',
      },
      8000,
    ).catch(() => null),
  ]);

  if (!homeRes.ok) throw new MobileGuideServiceError(`Guia indisponível (${homeRes.status})`);
  const homePayload = await homeRes.json();
  const searchPayload = searchRes.ok ? await searchRes.json() : { items: [] };
  const categoriesPayload = categoriesRes && categoriesRes.ok ? await categoriesRes.json() : [];
  const bffPayload = bffRes && bffRes.ok ? await bffRes.json().catch(() => null) : null;

  const directoryPayload = searchRes.ok ? searchPayload : { items: bffPayload?.businesses, rotation_cycle_id: bffPayload?.rotation_cycle_id };
  const extraById = new Map<string, Record<string, unknown>>();
  const validCoverById = new Map<string, string>();

  const registerCoverCandidate = (item: unknown) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    if (typeof rec.id === 'string' && !validCoverById.has(rec.id) && isSafeImageCoverUrl(rec.cover_url)) {
      validCoverById.set(rec.id, rec.cover_url.trim());
    }
  };

  if (Array.isArray(searchPayload?.items)) {
    for (const item of searchPayload.items) registerCoverCandidate(item);
  }
  if (Array.isArray(homePayload?.sponsored)) {
    for (const item of homePayload.sponsored) registerCoverCandidate(item);
  }

  if (bffPayload && typeof bffPayload === 'object') {
    const bffBizs = [
      ...(Array.isArray(bffPayload.sponsored) ? bffPayload.sponsored : []),
      ...(Array.isArray(bffPayload.businesses) ? bffPayload.businesses : []),
    ];
    for (const item of bffBizs) {
      registerCoverCandidate(item);
      if (item && typeof item === 'object' && typeof item.id === 'string') {
        const current = extraById.get(item.id);
        extraById.set(
          item.id,
          current
            ? mergeBusinessRecords(current, item as Record<string, unknown>)
            : (item as Record<string, unknown>),
        );
      }
    }
  }

  const mergeExtra = (list: unknown[]) =>
    list.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const row = item as Record<string, unknown>;
      const id = typeof row.id === 'string' ? row.id : '';
      const extra = id ? extraById.get(id) : undefined;
      const merged = mergeBusinessRecords(row, extra);
      if (!isSafeImageCoverUrl(merged.cover_url) && id && validCoverById.has(id)) {
        merged.cover_url = validCoverById.get(id)!;
      }
      return merged;
    });

  const rawHomeBanners: unknown[] = Array.isArray(homePayload?.banners) ? homePayload.banners : [];
  const bffBanners = bffPayload && Array.isArray((bffPayload as Record<string, unknown>).banners)
    ? ((bffPayload as Record<string, unknown>).banners as unknown[])
    : [];
  const bffBannerById = new Map<string, Record<string, unknown>>();
  for (const item of bffBanners) {
    if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).id === 'string') {
      bffBannerById.set(String((item as Record<string, unknown>).id), item as Record<string, unknown>);
    }
  }
  const mergedBanners = (rawHomeBanners.length > 0 ? rawHomeBanners : bffBanners).map((item: unknown) => {
    if (!item || typeof item !== 'object') return item;
    const row = item as Record<string, unknown>;
    const extra = typeof row.id === 'string' ? bffBannerById.get(row.id) : undefined;
    if (!extra) return row;
    return {
      ...row,
      action_type: row.action_type ?? extra.action_type ?? null,
      target_image_url: row.target_image_url ?? extra.target_image_url ?? null,
      target_pdf_url: row.target_pdf_url ?? extra.target_pdf_url ?? null,
      cta_url: row.cta_url ?? extra.cta_url ?? null,
    };
  });

  return parseHomeData(
    {
      ...homePayload,
      banners: mergedBanners,
      sponsored: mergeExtra(Array.isArray(homePayload?.sponsored) ? homePayload.sponsored : []),
      rotation_cycle_id: directoryPayload?.rotation_cycle_id,
      businesses: mergeExtra(Array.isArray(directoryPayload?.items) ? directoryPayload.items : []),
      home_categories: bffPayload && Array.isArray((bffPayload as Record<string, unknown>).home_categories) ? (bffPayload as Record<string, unknown>).home_categories : [],
    },
    Array.isArray(categoriesPayload) ? categoriesPayload : [],
  );
}

export type GuideFilters = {
  origin?: 'home' | 'directory';
  city?: string;
  query?: string;
  category?: string;
  hasBenefits?: boolean;
};

export type MobileBusinessBenefit = {
  id: string;
  title: string;
  description?: string;
  discount_percentage?: number | null;
  discount_amount?: number | null;
  discount_code?: string | null;
  benefit_type?: string | null;
  badge_text?: string | null;
  valid_until?: string | null;
  external_url?: string | null;
  rules?: string | null;
};

export type MobileInstitutionalRecognition = {
  key: string;
  title: string;
  description: string;
  seal_url: string;
  compact_seal_url: string;
  header_display?: 'badge' | 'horizontal_seal';
  header_scale?: number;
  card_display?: 'circular_seal' | 'horizontal_seal' | 'badge_text';
  is_active?: boolean;
  priority_order?: number;
};

export type MobileBusinessEvent = {
  id: string;
  title: string;
  description?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  location_name?: string | null;
  cover_image_url?: string | null;
  external_ticket_url?: string | null;
};

export type MobileBusinessPost = {
  id: string;
  title: string;
  summary?: string | null;
  content?: string | null;
  published_at?: string | null;
  cover_image_url?: string | null;
};

export type MobileBusinessDetail = {
  business_id: string;
  business_name: string;
  business_slug: string;
  effective_plan_code: string;
  primary_category_name: string | null;
  city: string | null;
  state: string | null;
  address: string | null;
  description: string | null;
  logo_url: string | null;
  cover_url?: string | null;
  cover_offset_y?: number | null;
  cover_zoom?: number | null;
  cover_fit_mode?: 'cover' | 'contain' | null;
  cover_background_color?: string | null;
  logo_background_color?: string | null;
  logo_offset_y?: number | null;
  logo_zoom?: number | null;
  logo_fit_mode?: 'cover' | 'contain' | null;
  views_count?: number;
  is_pedra_fundamental: boolean;
  is_coluna_honra: boolean;
  is_founder: boolean;
  is_verified: boolean;
  rating_average: number;
  rating_count: number;
  lodge_name: string | null;
  responsible: {
    name?: string;
    business_role?: string;
    community_label?: string;
    whatsapp?: string;
    avatar_url?: string;
  } | null;
  contacts: Array<{ id: string; type: string; label: string | null; value: string }>;
  media: Array<{
    id: string;
    url: string;
    title: string | null;
    media_type: 'image' | 'video';
    display_order: number;
  }>;
  services: Array<{
    id: string;
    title: string;
    name?: string;
    description?: string;
    price?: number;
    action_url?: string | null;
    price_info?: string | null;
    image_url?: string | null;
  }>;
  benefits: MobileBusinessBenefit[];
  events?: MobileBusinessEvent[];
  posts?: MobileBusinessPost[];
  recognitions?: MobileInstitutionalRecognition[];
  certifications?: Array<{ id: string; url: string; zoom_percent?: number }>;
};

export type MobileLodgeMeetingData = {
  day?: string | null;
  time?: string | null;
  label?: string | null;
};

export type MobileLodgeCardData = {
  id: string;
  slug: string;
  name: string;
  code_number?: number | null;
  potency?: string | null;
  potency_name?: string | null;
  rite?: string | null;
  city?: string | null;
  state?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  distance_km?: number | null;
  logo_url?: string | null;
  cover_url?: string | null;
  worshipful_master_name?: string | null;
  primary_meeting?: MobileLodgeMeetingData | null;
  is_featured?: boolean;
};

export type MobileLodgeDetail = {
  id: string;
  slug: string;
  name: string;
  code_number?: number | null;
  potency?: string | null;
  potency_name?: string | null;
  rite?: string | null;
  foundation_date?: string | null;
  city?: string | null;
  state?: string | null;
  cep?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  logo_url?: string | null;
  cover_url?: string | null;
  worshipful_master_name?: string | null;
  show_worshipful_master?: boolean;
  show_address?: boolean;
  contacts: Array<{ id: string; type: string; value: string; label?: string | null }>;
  meetings: Array<{ id: string; day?: string | null; time?: string | null; label?: string | null }>;
  gallery: Array<{ id: string; url: string; alt?: string | null; type?: string | null }>;
};

export type MobileLodgeFilterState = {
  state?: string;
  city?: string;
  potency?: string;
  rite?: string;
  meetingDay?: string;
  query?: string;
};

export type MobileEventItem = {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  summary: string | null;
  description?: string | null;
  event_date: string | null;
  raw_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  location_label: string | null;
  address?: string | null;
  city: string | null;
  state: string | null;
  organizer_name: string | null;
  organizer_type: 'business' | 'lodge' | 'social_action' | 'platform';
  organizer_slug?: string | null;
  organizer_whatsapp?: string | null;
  cover_url: string | null;
  cta_url: string | null;
  external_ticket_url?: string | null;
  capacity?: number | null;
  is_past?: boolean;
  category_id?: string;
  category_label?: string;
  category_short_label?: string;
  category_icon?: string;
  badge_text?: string;
  price_info?: string;
  registration_enabled?: boolean;
  footer_information?: string | null;
};

export type MobileEventRSVPAttendeeType = 'macom' | 'cunhada' | 'familiar' | 'convidado';
export type MobileEventRSVPAttendanceStatus = 'confirmed' | 'declined';

export type MobileEventRSVPPayload = {
  eventId: string;
  fullName: string;
  whatsapp: string;
  email?: string;
  attendeeType: MobileEventRSVPAttendeeType;
  masonicOrganization?: string;
  companyName?: string;
  city?: string;
  attendanceStatus: MobileEventRSVPAttendanceStatus;
  source?: string;
};

export type MobileEventRSVPResult = {
  registrationId: string;
  confirmationCode: string;
  isNew: boolean;
  fullName: string;
  attendanceStatus: MobileEventRSVPAttendanceStatus;
  checkinToken?: string;
};

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = 1500,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(input, { ...init, signal: controller.signal });
    clearTimeout(timeoutId);
    return res;
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

export async function loadBusinessDetailFromDirectSupabase(
  fetchImpl: typeof fetch,
  slug: string,
  bustCache = true,
): Promise<MobileBusinessDetail | null> {
  const supabaseUrl = 'https://rwvztwsjcjljphqttiws.supabase.co';
  const anonKey =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ3dnp0d3NqY2psanBocXR0aXdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3ODk4MTIsImV4cCI6MjEwMTM2NTgxMn0.1p7e82BNjYQBKkOdbSlXZ0WLiV-Hl8T-IGicUTn9GHc';
  const host = 'localhost:3000';

  try {
    const bffDetailUrl = `https://www.conexaomaconica.com.br/api/mobile/guide?slug=${encodeURIComponent(slug)}${bustCache ? `&_t=${Date.now()}` : ''}`;
    const [res, bffRes, recsRes] = await Promise.all([
      fetchImpl(`${supabaseUrl}/rest/v1/rpc/public_business_detail`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_host: host, p_business_slug: slug }),
      }),
      fetchWithTimeout(
        fetchImpl,
        bffDetailUrl,
        {
          headers: {
            Accept: 'application/json',
            'Cache-Control': 'no-cache',
            Pragma: 'no-cache',
          },
          cache: 'no-store',
        },
        8000,
      ).catch(() => null),
      fetchWithTimeout(
        fetchImpl,
        `${supabaseUrl}/rest/v1/institutional_recognitions?select=key,title,description,seal_url,compact_seal_url,header_display,header_scale,card_display,is_active,priority_order&is_active=eq.true&order=priority_order.asc`,
        { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` } },
        3500,
      ).catch(() => null),
    ]);

    const bffJson = bffRes && bffRes.ok ? await bffRes.json().catch(() => null) : null;
    const list = res.ok ? await res.json().catch(() => null) : null;
    const supabaseRow = Array.isArray(list) && list[0] ? list[0] : null;
    const bffDetail = bffJson?.detail && typeof bffJson.detail === 'object' ? bffJson.detail : null;
    if (!supabaseRow && !bffDetail) return null;
    const recsJson = recsRes && recsRes.ok ? await recsRes.json().catch(() => null) : null;
    const b = {
      ...(supabaseRow || {}),
      ...(bffDetail || {}),
    };
    const rawServices = Array.isArray(b.services) ? b.services : [];
    const normalizedServices = rawServices.map((s: Record<string, unknown>) => ({
      id: String(s?.id || ''),
      title: String(s?.title || s?.name || ''),
      name: String(s?.name || s?.title || ''),
      description: typeof s?.description === 'string' ? s.description : undefined,
      price: typeof s?.price === 'number' ? s.price : undefined,
      action_url: serviceActionUrl(s?.action_url),
      price_info: typeof s?.price_info === 'string' ? s.price_info : null,
      image_url:
        typeof s?.image_url === 'string' && s.image_url.trim()
          ? s.image_url.trim()
          : null,
    }));

    const rawMediaList = Array.isArray(b.media) ? b.media : [];
    const fallbackCoverMedia = rawMediaList.find(
      (m: Record<string, unknown>) =>
        String(m?.media_type ?? '').toLowerCase() !== 'video' && isSafeImageCoverUrl(m?.url),
    );
    const resolvedDetailCoverUrl = isSafeImageCoverUrl(b.cover_url)
      ? b.cover_url.trim()
      : isSafeImageCoverUrl(fallbackCoverMedia?.url)
        ? String(fallbackCoverMedia.url).trim()
        : null;

    return {
      business_id: String(b.business_id || ''),
      business_name: String(b.business_name || ''),
      business_slug: String(b.business_slug || slug),
      effective_plan_code: String(b.effective_plan_code || 'bronze').toLowerCase(),
      primary_category_name: typeof b.primary_category_name === 'string' ? b.primary_category_name : null,
      city: typeof b.city === 'string' ? b.city : null,
      state: typeof b.state === 'string' ? b.state : null,
      address: typeof b.address === 'string' ? b.address : null,
      description: typeof b.description === 'string' ? b.description : null,
      logo_url: typeof b.logo_url === 'string' ? b.logo_url : null,
      cover_url: resolvedDetailCoverUrl,
      cover_offset_y:
        typeof b.cover_offset_y === 'number'
          ? b.cover_offset_y
          : typeof b.cover_offset_y === 'string' && !isNaN(Number(b.cover_offset_y))
            ? Number(b.cover_offset_y)
            : null,
      cover_zoom:
        typeof b.cover_zoom === 'number'
          ? b.cover_zoom
          : typeof b.cover_zoom === 'string' && !isNaN(Number(b.cover_zoom))
            ? Number(b.cover_zoom)
            : null,
      cover_fit_mode:
        b.cover_fit_mode === 'contain' || b.cover_fit_mode === 'cover' ? b.cover_fit_mode : null,
      cover_background_color:
        typeof b.cover_background_color === 'string' ? b.cover_background_color : null,
      logo_background_color:
        typeof b.logo_background_color === 'string' ? b.logo_background_color : null,
      logo_offset_y:
        typeof b.logo_offset_y === 'number'
          ? b.logo_offset_y
          : typeof b.logo_offset_y === 'string' && !isNaN(Number(b.logo_offset_y))
            ? Number(b.logo_offset_y)
            : null,
      logo_zoom:
        typeof b.logo_zoom === 'number'
          ? b.logo_zoom
          : typeof b.logo_zoom === 'string' && !isNaN(Number(b.logo_zoom))
            ? Number(b.logo_zoom)
            : null,
      logo_fit_mode:
        b.logo_fit_mode === 'contain' || b.logo_fit_mode === 'cover' ? b.logo_fit_mode : null,
      views_count: typeof b.views_count === 'number' ? b.views_count : undefined,
      is_pedra_fundamental: b.is_pedra_fundamental === true,
      is_coluna_honra: b.is_coluna_honra === true,
      is_founder: b.is_founder === true,
      is_verified: b.is_verified === true,
      rating_average: Number(b.rating_average) || 5,
      rating_count: Number(b.rating_count) || 0,
      lodge_name: typeof b.lodge_name === 'string' ? b.lodge_name : null,
      responsible: b.responsible && typeof b.responsible === 'object' ? b.responsible : null,
      contacts: Array.isArray(b.contacts) ? b.contacts : [],
      media: Array.isArray(b.media) ? b.media : [],
      services: normalizedServices,
      benefits: Array.isArray(b.benefits)
        ? b.benefits.map((ben: Record<string, unknown>) => {
            const rawPct = ben?.discount_percentage != null ? Number(ben.discount_percentage) : null;
            return {
              ...ben,
              id: String(ben?.id || ''),
              title: String(ben?.title || 'Benefício Exclusivo'),
              discount_percentage: rawPct !== null && !Number.isNaN(rawPct) && rawPct > 0 ? rawPct : null,
              external_url:
                typeof ben?.external_url === 'string' && ben.external_url.trim()
                  ? ben.external_url.trim()
                  : null,
            } as MobileBusinessBenefit;
          })
        : [],
      events: Array.isArray(b.events)
        ? b.events
            .filter((ev: Record<string, unknown>) => Boolean(ev && (ev.title || ev.name)))
            .map((ev: Record<string, unknown>) => ({
              id: String(ev?.id || ''),
              title: String(ev?.title || ev?.name || 'Evento'),
              description: typeof ev?.description === 'string' ? ev.description : null,
              starts_at:
                typeof ev?.starts_at === 'string'
                  ? ev.starts_at
                  : typeof ev?.start_date === 'string'
                    ? ev.start_date
                    : null,
              ends_at:
                typeof ev?.ends_at === 'string'
                  ? ev.ends_at
                  : typeof ev?.end_date === 'string'
                    ? ev.end_date
                    : null,
              location_name:
                typeof ev?.location_name === 'string'
                  ? ev.location_name
                  : typeof ev?.location === 'string'
                    ? ev.location
                    : typeof ev?.address === 'string'
                      ? ev.address
                      : null,
              cover_image_url:
                typeof ev?.cover_image_url === 'string'
                  ? ev.cover_image_url
                  : typeof ev?.image_url === 'string'
                    ? ev.image_url
                    : null,
              external_ticket_url:
                typeof ev?.external_ticket_url === 'string'
                  ? ev.external_ticket_url
                  : typeof ev?.external_url === 'string'
                    ? ev.external_url
                    : null,
            }))
        : [],
      posts: Array.isArray(b.posts)
        ? b.posts
            .filter((p: Record<string, unknown>) => Boolean(p && p.title))
            .map((p: Record<string, unknown>) => ({
              id: String(p?.id || ''),
              title: String(p?.title || 'Publicação'),
              summary: typeof p?.summary === 'string' ? p.summary : null,
              content: typeof p?.content === 'string' ? p.content : null,
              published_at:
                typeof p?.published_at === 'string'
                  ? p.published_at
                  : typeof p?.created_at === 'string'
                    ? p.created_at
                    : null,
              cover_image_url:
                typeof p?.cover_image_url === 'string'
                  ? p.cover_image_url
                  : typeof p?.image_url === 'string'
                    ? p.image_url
                    : null,
            }))
        : [],
      certifications: Array.isArray(b.certifications)
        ? b.certifications.filter((c: Record<string, unknown>) => typeof c?.url === 'string' && c.url)
        : [],
      recognitions: Array.isArray(b.recognitions)
        ? b.recognitions
        : Array.isArray(recsJson)
          ? recsJson
          : undefined,
    };
  } catch {
    return null;
  }
}

function resolveDbPotency(code?: string | null): string | null {
  const c = String(code ?? '').trim().toUpperCase();
  if (!c) return null;
  if (c === 'CMSB' || c === 'GLEB' || c === 'GLMMG' || c === 'GLESP' || c === 'GLMERJ' || c === 'GLSC') {
    return 'GRANDE LOJA - CMSB';
  }
  if (c === 'GOB') return 'GRANDE ORIENTE DO BRASIL – GOB';
  if (c === 'COMAB' || c === 'GOP') return 'GRANDE ORIENTE - COMAB';
  if (c === 'GOSP') return 'GRANDE ORIENTE DE SÃO PAULO - GOSP';
  return code?.trim() || null;
}

export async function loadLodgesFromDirectSupabase(
  fetchImpl: typeof fetch,
  filters?: MobileLodgeFilterState,
  page = 1,
  pageSize = 12,
): Promise<{ items: MobileLodgeCardData[]; total: number }> {
  const supabaseUrl = 'https://rwvztwsjcjljphqttiws.supabase.co';
  const anonKey =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ3dnp0d3NqY2psanBocXR0aXdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3ODk4MTIsImV4cCI6MjEwMTM2NTgxMn0.1p7e82BNjYQBKkOdbSlXZ0WLiV-Hl8T-IGicUTn9GHc';
  const host = 'localhost:3000';

  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      `${supabaseUrl}/rest/v1/rpc/public_lodges_search`,
      {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_host: host,
          p_query: filters?.query?.trim() || null,
          p_state: filters?.state?.trim() || null,
          p_city: filters?.city?.trim() || null,
          p_potency: resolveDbPotency(filters?.potency),
          p_rite: filters?.rite?.trim() || null,
          p_meeting_day: filters?.meetingDay?.trim() || null,
          p_sort: 'name',
          p_page: page,
          p_page_size: pageSize,
        }),
      },
      3000,
    );

    if (!res.ok) {
      return { items: [], total: 0 };
    }

    const payload = await res.json();
    const rawItems = Array.isArray(payload?.items) ? payload.items : [];
    let items: MobileLodgeCardData[] = rawItems.map((item: Record<string, unknown>) => ({
      id: String(item.id || ''),
      slug: String(item.slug || ''),
      name: String(item.name || ''),
      code_number: item.code_number != null ? Number(item.code_number) : null,
      potency: typeof item.potency === 'string' ? item.potency : null,
      potency_name: typeof item.potency_name === 'string' ? item.potency_name : null,
      rite: typeof item.rite === 'string' ? item.rite : null,
      city: typeof item.city === 'string' ? item.city : null,
      state: typeof item.state === 'string' ? item.state : null,
      address: typeof item.address === 'string' ? item.address : null,
      latitude: item.latitude != null ? Number(item.latitude) : null,
      longitude: item.longitude != null ? Number(item.longitude) : null,
      distance_km: item.distance_km != null ? Number(item.distance_km) : null,
      logo_url: typeof item.logo_url === 'string' ? item.logo_url : null,
      cover_url: typeof item.cover_url === 'string' ? item.cover_url : null,
      worshipful_master_name: typeof item.worshipful_master_name === 'string' ? item.worshipful_master_name : null,
      primary_meeting: (item.primary_meeting && typeof item.primary_meeting === 'object') ? (item.primary_meeting as MobileLodgeMeetingData) : null,
      is_featured: item.is_featured === true,
    }));

    if (items.length > 0 && items.some((i) => !i.primary_meeting)) {
      try {
        const idsParam = items.map((i) => i.id).filter(Boolean).join(',');
        if (idsParam) {
          const meetRes = await fetchWithTimeout(
            fetchImpl,
            `${supabaseUrl}/rest/v1/organization_meetings?select=organization_id,meeting_day,meeting_time,label,sort_order&organization_id=in.(${idsParam})&is_public=eq.true&order=sort_order.asc`,
            {
              headers: {
                apikey: anonKey,
                Authorization: `Bearer ${anonKey}`,
              },
            },
            2000,
          );
          if (meetRes.ok) {
            const meetRows = await meetRes.json();
            if (Array.isArray(meetRows)) {
              const firstByOrg = new Map<string, MobileLodgeMeetingData>();
              for (const r of meetRows) {
                if (r && typeof r === 'object' && r.organization_id && !firstByOrg.has(String(r.organization_id))) {
                  firstByOrg.set(String(r.organization_id), {
                    day: typeof r.meeting_day === 'string' ? r.meeting_day : null,
                    time: typeof r.meeting_time === 'string' ? r.meeting_time : null,
                    label: typeof r.label === 'string' ? r.label : null,
                  });
                }
              }
              items = items.map((it) => ({
                ...it,
                primary_meeting: it.primary_meeting ?? firstByOrg.get(it.id) ?? null,
              }));
            }
          }
        }
      } catch {}
    }

    return {
      items,
      total: Number(payload?.total ?? items.length),
    };
  } catch (err) {
    console.error('loadLodgesFromDirectSupabase error:', err);
    return { items: [], total: 0 };
  }
}

export async function loadLodgeDetailFromDirectSupabase(
  fetchImpl: typeof fetch,
  slug: string,
): Promise<MobileLodgeDetail | null> {
  const supabaseUrl = 'https://rwvztwsjcjljphqttiws.supabase.co';
  const anonKey =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ3dnp0d3NqY2psanBocXR0aXdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3ODk4MTIsImV4cCI6MjEwMTM2NTgxMn0.1p7e82BNjYQBKkOdbSlXZ0WLiV-Hl8T-IGicUTn9GHc';
  const host = 'localhost:3000';

  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      `${supabaseUrl}/rest/v1/rpc/public_lodge_detail`,
      {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_host: host,
          p_lodge_slug: slug,
        }),
      },
      3000,
    );

    if (!res.ok) return null;
    const l = (await res.json()) as Record<string, unknown>;
    if (!l || typeof l !== 'object' || !l.name) return null;

    return {
      id: String(l.id || ''),
      slug: String(l.slug || slug),
      name: String(l.name || ''),
      code_number: l.code_number != null ? Number(l.code_number) : null,
      potency: typeof l.potency === 'string' ? l.potency : null,
      potency_name: typeof l.potency_name === 'string' ? l.potency_name : null,
      rite: typeof l.rite === 'string' ? l.rite : null,
      foundation_date: typeof l.foundation_date === 'string' ? l.foundation_date : null,
      city: typeof l.city === 'string' ? l.city : null,
      state: typeof l.state === 'string' ? l.state : null,
      cep: typeof l.cep === 'string' ? l.cep : null,
      address: typeof l.address === 'string' ? l.address : null,
      latitude: l.latitude != null ? Number(l.latitude) : null,
      longitude: l.longitude != null ? Number(l.longitude) : null,
      logo_url: typeof l.logo_url === 'string' ? l.logo_url : null,
      cover_url: typeof l.cover_url === 'string' ? l.cover_url : null,
      worshipful_master_name: typeof l.worshipful_master_name === 'string' ? l.worshipful_master_name : null,
      show_worshipful_master: l.show_worshipful_master !== false,
      show_address: l.show_address !== false,
      contacts: Array.isArray(l.contacts) ? (l.contacts as Array<{ id: string; type: string; value: string; label?: string | null }>) : [],
      meetings: Array.isArray(l.meetings) ? (l.meetings as Array<{ id: string; day?: string | null; time?: string | null; label?: string | null }>) : [],
      gallery: Array.isArray(l.gallery) ? (l.gallery as Array<{ id: string; url: string; alt?: string | null; type?: string | null }>) : [],
    };
  } catch (err) {
    console.error('loadLodgeDetailFromDirectSupabase error:', err);
    return null;
  }
}

export type MobileConnectionFeedItem = {
  id: string;
  connection_type: 'compra' | 'servico' | 'parceria' | 'visita';
  item_description: string | null;
  message: string | null;
  photo_url: string | null;
  member_first_name: string;
  business_name: string;
  business_slug: string;
  like_count: number;
  liked_by_me: boolean;
};

export async function loadConnectionsFeedFromDirectSupabase(
  fetchImpl: typeof fetch,
  limit = 6,
): Promise<{ items: MobileConnectionFeedItem[]; confirmedTotal: number }> {
  const supabaseUrl = 'https://rwvztwsjcjljphqttiws.supabase.co';
  const anonKey =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ3dnp0d3NqY2psanBocXR0aXdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3ODk4MTIsImV4cCI6MjEwMTM2NTgxMn0.1p7e82BNjYQBKkOdbSlXZ0WLiV-Hl8T-IGicUTn9GHc';
  const host = 'localhost';

  try {
    const [feedRes, countRes] = await Promise.all([
      fetchWithTimeout(
        fetchImpl,
        `${supabaseUrl}/rest/v1/rpc/public_connections_feed`,
        {
          method: 'POST',
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            p_host: host,
            p_limit: limit,
            p_only_with_photo: false,
          }),
        },
        2500,
      ).catch(() => null),
      fetchWithTimeout(
        fetchImpl,
        `${supabaseUrl}/rest/v1/rpc/public_confirmed_connections_count`,
        {
          method: 'POST',
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ p_host: host }),
        },
        2500,
      ).catch(() => null),
    ]);

    const rawFeed = feedRes && feedRes.ok ? await feedRes.json().catch(() => []) : [];
    const rawCount = countRes && countRes.ok ? await countRes.json().catch(() => 0) : 0;

    const items: MobileConnectionFeedItem[] = (Array.isArray(rawFeed) ? rawFeed : []).map((r: Record<string, unknown>) => ({
      id: String(r.id || ''),
      connection_type:
        r.connection_type === 'servico' || r.connection_type === 'parceria' || r.connection_type === 'visita'
          ? r.connection_type
          : 'compra',
      item_description: typeof r.item_description === 'string' ? r.item_description : null,
      message: typeof r.message === 'string' ? r.message : null,
      photo_url: typeof r.photo_url === 'string' ? r.photo_url : null,
      member_first_name: String(r.member_first_name || 'Ir.'),
      business_name: String(r.business_name || 'Empresa'),
      business_slug: String(r.business_slug || ''),
      like_count: Number(r.like_count ?? 0),
      liked_by_me: Boolean(r.liked_by_me),
    }));

    return {
      items,
      confirmedTotal: Number(rawCount ?? items.length) || 0,
    };
  } catch {
    return { items: [], confirmedTotal: 0 };
  }
}

export async function loadEventsFromDirectSupabase(
  fetchImpl: typeof fetch,
): Promise<MobileEventItem[]> {
  try {
    const bffUrl = `https://www.conexaomaconica.com.br/api/mobile/events?_t=${Date.now()}`;
    const res = await fetchWithTimeout(
      fetchImpl,
      bffUrl,
      {
        headers: {
          Accept: 'application/json',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
        cache: 'no-store',
      },
      8000,
    );
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.events)) {
        return data.events;
      }
    }
  } catch {}

  return [];
}

export async function submitMobileEventRSVP(
  payload: MobileEventRSVPPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<{ success: boolean; data?: MobileEventRSVPResult; error?: string }> {
  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      'https://www.conexaomaconica.com.br/api/mobile/events/rsvp',
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Client-Platform': 'mobile',
        },
        cache: 'no-store',
        body: JSON.stringify({
          ...payload,
          source: payload.source || 'app_mobile',
        }),
      },
      10000,
    );

    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && data?.data) {
      return { success: true, data: data.data as MobileEventRSVPResult };
    }
    return {
      success: false,
      error:
        (data && typeof data.error === 'string' && data.error) ||
        'Não foi possível registrar sua presença. Tente novamente.',
    };
  } catch {
    return {
      success: false,
      error: 'Sem conexão com o servidor. Verifique sua internet e tente novamente.',
    };
  }
}

export async function loadBenefitsForBusinessesFromDirectSupabase(
  fetchImpl: typeof fetch,
  businessIds: string[],
): Promise<Record<string, MobileBusinessBenefit[]>> {
  const cleanIds = Array.from(new Set(businessIds.map((id) => id.trim()).filter(Boolean)));
  if (cleanIds.length === 0) return {};

  const supabaseUrl = 'https://rwvztwsjcjljphqttiws.supabase.co';
  const anonKey =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ3dnp0d3NqY2psanBocXR0aXdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3ODk4MTIsImV4cCI6MjEwMTM2NTgxMn0.1p7e82BNjYQBKkOdbSlXZ0WLiV-Hl8T-IGicUTn9GHc';

  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      `${supabaseUrl}/rest/v1/business_benefits?select=id,business_id,title,description,benefit_type,discount_percentage,badge_text,valid_until&business_id=in.(${cleanIds.join(',')})&status=eq.active&order=display_order.asc`,
      {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
      },
      3000,
    );

    if (!res.ok) return {};
    const rows = await res.json();
    if (!Array.isArray(rows)) return {};

    const grouped: Record<string, MobileBusinessBenefit[]> = {};
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const bizId = String((row as Record<string, unknown>).business_id || '');
      if (!bizId) continue;
      if (!grouped[bizId]) grouped[bizId] = [];
      grouped[bizId]!.push({
        id: String((row as Record<string, unknown>).id || ''),
        title: String((row as Record<string, unknown>).title || 'Benefício Exclusivo'),
        description:
          typeof (row as Record<string, unknown>).description === 'string'
            ? String((row as Record<string, unknown>).description)
            : '',
        benefit_type:
          typeof (row as Record<string, unknown>).benefit_type === 'string'
            ? String((row as Record<string, unknown>).benefit_type)
            : null,
        discount_percentage:
          (row as Record<string, unknown>).discount_percentage != null &&
          Number((row as Record<string, unknown>).discount_percentage) > 0
            ? Number((row as Record<string, unknown>).discount_percentage)
            : null,
        badge_text:
          typeof (row as Record<string, unknown>).badge_text === 'string'
            ? String((row as Record<string, unknown>).badge_text)
            : null,
        valid_until:
          typeof (row as Record<string, unknown>).valid_until === 'string'
            ? String((row as Record<string, unknown>).valid_until)
            : null,
        external_url:
          typeof (row as Record<string, unknown>).external_url === 'string' &&
          String((row as Record<string, unknown>).external_url).trim()
            ? String((row as Record<string, unknown>).external_url).trim()
            : null,
      });
    }
    return grouped;
  } catch {
    return {};
  }
}

export function createMobileGuideService(
  fetchImpl: typeof fetch = fetch,
  endpoint = ((import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_MOBILE_GUIDE_API_URL)?.trim() || '',
) {
  return {
    async loadHome(filters?: GuideFilters | string): Promise<MobileGuideHomeData> {
      // Se um endpoint explícito e externo foi configurado (como em testes unitários ou BFF isolado), consome diretamente
      const isCustomEndpoint = Boolean(
        endpoint &&
        !endpoint.includes('10.0.0.158') &&
        !endpoint.includes('192.168.') &&
        !endpoint.startsWith('http://localhost')
      );

      if (isCustomEndpoint) {
        const url = new URL(endpoint);

        let cityParam: string | undefined;
        let queryParam: string | undefined;
        let categoryParam: string | undefined;
        let hasBenefitsParam: boolean | undefined;

        if (typeof filters === 'string') {
          cityParam = filters;
        } else if (filters) {
          cityParam = filters.city;
          queryParam = filters.query;
          categoryParam = filters.category;
          hasBenefitsParam = filters.hasBenefits;
        }

        if (cityParam?.trim()) url.searchParams.set('city', cityParam.trim());
        if (queryParam?.trim()) url.searchParams.set('q', queryParam.trim());
        if (categoryParam?.trim()) url.searchParams.set('category', categoryParam.trim());
        if (hasBenefitsParam) url.searchParams.set('has_benefits', 'true');

        if (typeof filters === 'object' && filters.origin) url.searchParams.set('origin', filters.origin);
        const response = await fetchWithTimeout(fetchImpl, url, { headers: { 'x-client-platform': Capacitor.getPlatform(), Accept: 'application/json' } }, 1500);
        if (!response.ok) {
          throw new MobileGuideServiceError(`Guia indisponível (${response.status})`);
        }
        return parseHomeData(await response.json());
      }

      // Conexão direta com o Supabase oficial: HTTPS de altíssima performance (<250ms) e disponível em qualquer rede móvel (Wi-Fi/4G/5G)
      return await loadFromDirectSupabase(fetchImpl, filters);
    },

    async loadBusinessDetail(slug: string): Promise<MobileBusinessDetail | null> {
      return await loadBusinessDetailFromDirectSupabase(fetchImpl, slug);
    },

    async loadBusinessesBySlugs(slugs: string[]): Promise<MobileGuideSponsoredBusiness[]> {
      const cleanSlugs = Array.from(new Set(slugs.map((s) => s.trim()).filter(Boolean)));
      if (cleanSlugs.length === 0) return [];
      try {
        const bffUrl = `https://www.conexaomaconica.com.br/api/mobile/guide?slugs=${encodeURIComponent(cleanSlugs.join(','))}&_t=${Date.now()}`;
        const res = await fetchWithTimeout(
          fetchImpl,
          bffUrl,
          {
            headers: {
              Accept: 'application/json',
              'Cache-Control': 'no-cache',
              Pragma: 'no-cache',
            },
            cache: 'no-store',
          },
          8000,
        );
        if (res.ok) {
          const data = parseHomeData(await res.json());
          return data.businesses || [];
        }
      } catch {
        // Fallback below if direct endpoint fails
      }
      return [];
    },

    async searchLodges(filters?: MobileLodgeFilterState, page = 1, pageSize = 12): Promise<{ items: MobileLodgeCardData[]; total: number }> {
      return await loadLodgesFromDirectSupabase(fetchImpl, filters, page, pageSize);
    },

    async loadLodgeDetail(slug: string): Promise<MobileLodgeDetail | null> {
      return await loadLodgeDetailFromDirectSupabase(fetchImpl, slug);
    },

    async loadConnectionsFeed(limit = 6) {
      return await loadConnectionsFeedFromDirectSupabase(fetchImpl, limit);
    },

    async loadEvents() {
      return await loadEventsFromDirectSupabase(fetchImpl);
    },

    async loadBenefitsForBusinesses(businessIds: string[]) {
      return await loadBenefitsForBusinessesFromDirectSupabase(fetchImpl, businessIds);
    },

    async loadBenefitsForBusinessEntries(
      businesses: Array<{ id: string; slug: string }>,
    ): Promise<Record<string, MobileBusinessBenefit[]>> {
      const unique = Array.from(
        new Map(
          businesses
            .filter((b) => Boolean(b?.id && b?.slug))
            .map((b) => [b.id.trim(), { id: b.id.trim(), slug: b.slug.trim() }]),
        ).values(),
      );
      if (unique.length === 0) return {};

      const grouped: Record<string, MobileBusinessBenefit[]> = {};
      const missingIds: string[] = [];
      const MAX_CONCURRENCY = 4;
      let cursor = 0;

      const worker = async () => {
        while (cursor < unique.length) {
          const idx = cursor++;
          const entry = unique[idx]!;
          try {
            const detail = await this.loadBusinessDetail(entry.slug);
            if (detail) {
              const activeBenefits = (Array.isArray(detail.benefits) ? detail.benefits : []).filter(
                (b) => Boolean(b && b.title),
              );
              if (activeBenefits.length > 0) {
                grouped[entry.id] = activeBenefits;
              }
            } else {
              missingIds.push(entry.id);
            }
          } catch {
            missingIds.push(entry.id);
          }
        }
      };

      const workerCount = Math.min(MAX_CONCURRENCY, unique.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      if (missingIds.length > 0) {
        const fallback = await loadBenefitsForBusinessesFromDirectSupabase(fetchImpl, missingIds);
        for (const [bizId, list] of Object.entries(fallback)) {
          if (list.length > 0 && !grouped[bizId]) {
            grouped[bizId] = list;
          }
        }
      }

      return grouped;
    },
  };
}

function normalizeRelevanceText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getMobilePlanTieBreaker(item: MobileGuideSponsoredBusiness): number {
  if (item.is_pedra_fundamental) return 0;
  const raw = (item.plan_tier || '').toLowerCase().trim();
  if (raw === 'acacia' || raw === 'ouro') return 1;
  if (raw === 'compasso' || raw === 'prata') return 2;
  if (raw === 'esquadro' || raw === 'bronze') return 3;
  return 4;
}

export function getMobileSearchRelevanceScore(
  item: MobileGuideSponsoredBusiness,
  rawQuery: string,
): number {
  const normQ = normalizeRelevanceText(rawQuery);
  if (!normQ) return 0;

  const splitWords = (text: string) => text.split(/[\s\-_/.,;:()]+/).filter(Boolean);
  const normName = normalizeRelevanceText(item.name);
  if (normName) {
    if (normName === normQ) return 0;
    if (normName.startsWith(normQ)) return 1;
    if (splitWords(normName).some((w) => w.startsWith(normQ))) return 2;
    if (normName.includes(normQ)) return 3;
  }

  const normCat = normalizeRelevanceText(item.category_name);
  if (normCat) {
    if (normCat === normQ || normCat.startsWith(normQ)) return 4;
    if (splitWords(normCat).some((w) => w.startsWith(normQ))) return 4.2;
    if (normCat.includes(normQ)) return 4.4;
  }

  const secondary = [normalizeRelevanceText(item.description), normalizeRelevanceText(item.city)]
    .filter(Boolean)
    .join(' ');
  if (secondary) {
    if (splitWords(secondary).some((w) => w.startsWith(normQ))) return 5;
    if (secondary.includes(normQ)) return 5.5;
  }

  return 6;
}

export function sortBusinessesBySearchRelevance(
  list: MobileGuideSponsoredBusiness[],
  rawQuery: string,
): MobileGuideSponsoredBusiness[] {
  const normQ = normalizeRelevanceText(rawQuery);
  if (!normQ) return [...list];

  return [...list].sort((a, b) => {
    const scoreDiff = getMobileSearchRelevanceScore(a, normQ) - getMobileSearchRelevanceScore(b, normQ);
    if (scoreDiff !== 0) return scoreDiff;

    const planDiff = getMobilePlanTieBreaker(a) - getMobilePlanTieBreaker(b);
    if (planDiff !== 0) return planDiff;

    return a.name.localeCompare(b.name, 'pt-BR');
  });
}
