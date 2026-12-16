import { needsDividerBetween, normalizeHomeSections } from '@/lib/directory/home-sections';
import { guiaHomePath, isHomeSwitchActive } from '@/lib/site/home-switch';
import React from 'react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import {
  createPublicDirectoryClient,
  type PublicBusinessesSearchResponse,
  type PublicDirectoryHomeData,
  type PublicDirectoryHomeSettings,
} from '@/lib/directory/public-directory-types';
import { resolveTenantBrandContext } from '@/lib/tenant/tenant-brand';
import { StructuredData } from '@/components/seo/StructuredData';
import { buildCitiesByState } from '@/lib/geo/brazil-states';
import { appUrl } from '@/lib/seo/app-url';
import '@/styles/directory-home.css';

// Directory Components
import { DirectoryHeader } from '@/components/public/directory/DirectoryHeader';
import { DirectoryHero } from '@/components/public/directory/DirectoryHero';
import { DirectoryCarousel, type DirectoryBannerItem } from '@/components/public/directory/DirectoryCarousel';
import { DirectoryCategories, type DirectoryCategoryItem } from '@/components/public/directory/DirectoryCategories';
import { DirectorySponsored, type DirectorySponsoredItem } from '@/components/public/directory/DirectorySponsored';
import { DirectoryFoundersMarquee } from '@/components/public/directory/DirectoryFoundersMarquee';
import { DirectoryAllBusinesses, type PublicSearchResultItem } from '@/components/public/directory/DirectoryAllBusinesses';
import { DirectoryMapExplore } from '@/components/public/directory/DirectoryMapExplore';
import { DirectoryLodgesGuide } from '@/components/public/directory/DirectoryLodgesGuide';
import { fetchLodgeGuideFacets } from '@/lib/lodges/lodge-facets';
import { fetchFilterCategories } from '@/lib/directory/filter-categories';
import { derivePrimaryCategories, resolveHomeCategories, selectMainHomeCategories } from '@/lib/directory/home-categories';
import { getConfirmedConnectionsCountAction, getConnectionsFeedAction } from '@/app/actions/connections';
import { DirectoryConnectionsShowcase } from '@/components/public/directory/DirectoryConnectionsShowcase';
import { COMPACT_SHOWCASE_LIMIT } from '@/lib/directory/connections-feed';
import { DirectoryConnectionsCta } from '@/components/public/directory/DirectoryConnectionsCta';
import { DirectoryFooter } from '@/components/public/directory/DirectoryFooter';
import { resolveCanonicalViewsCountsMap } from '@/lib/analytics/canonical-views-reader';
import { FavoritesProvider } from '@/lib/directory/favorites-context';
import { resolveSearchQuery } from '@/lib/directory/normalize-search';

export type GuiaHomeProps = {
  searchParams: Promise<{
    q?: string;
    city?: string;
    cidade?: string;
    cat?: string;
    verified?: string;
    benefits?: string;
    sort?: string;
    page?: string;
    potency?: string;
    rite?: string;
  }>;
};

type Props = GuiaHomeProps;

export async function generateGuiaHomeMetadata({ searchParams }: { searchParams?: Promise<Record<string, unknown>> }): Promise<Metadata> {
  const hasFilters = Object.keys((await searchParams) ?? {}).length > 0;
  return {
    title: { absolute: 'Conexão Maçônica - Plataforma Comercial e Maçônico' },
    description:
      'Encontre empresas, serviços, benefícios e Lojas Maçônicas de irmãos verificados dentro de uma rede de credibilidade.',
    alternates: { canonical: appUrl(guiaHomePath(isHomeSwitchActive())) },
    robots: hasFilters ? { index: false, follow: true } : undefined,
    openGraph: {
      title: 'Conexão Maçônica - Plataforma Comercial e Maçônico',
      description: 'Busque empresas, serviços e Lojas Maçônicas na rede Conexão Maçônica.',
      url: appUrl(guiaHomePath(isHomeSwitchActive())),
      type: 'website',
    },
  };
}

// Localização de exibição: a sede (is_headquarters) tem prioridade sobre as demais.
function pickHeadquarters(
  locations: Array<{ city?: string | null; state?: string | null; latitude?: number | null; longitude?: number | null; is_headquarters?: boolean | null }> | null | undefined,
) {
  if (!Array.isArray(locations) || locations.length === 0) return null;
  return locations.find((location) => location.is_headquarters === true) ?? locations[0] ?? null;
}

function SectionDivider() {
  return (
    <div className="dh-container py-5 sm:py-8 my-2">
      <div className="w-full h-px bg-gradient-to-r from-transparent via-amber-900/20 to-transparent" />
    </div>
  );
}

interface GuiaDirectBusinessRow {
  id: string;
  slug: string | null;
  name: string;
  description: string | null;
  logo_url: string | null;
  plan_tier: string | null;
  publication_status?: string | null;
  is_active?: boolean | null;
  category?: string | null;
  created_at?: string | null;
  is_pedra_fundamental?: boolean | null;
  business_locations?: Array<{
    street?: string | null;
    number?: string | null;
    neighborhood?: string | null;
    city?: string | null;
    state?: string | null;
    postal_code?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    is_headquarters?: boolean | null;
    created_at?: string | null;
  }> | null;
  business_categories?: Array<{
    is_primary?: boolean | null;
    categories?: { id?: string; slug?: string | null; name?: string | null; icon?: string | null } | null;
  }> | null;
  business_media?: Array<{ url?: string | null; media_type?: string | null; display_order?: number | null }> | null;
  business_benefits?: Array<{ id?: string; title?: string | null; is_active?: boolean | null }> | null;
  business_events?: Array<{ id?: string; title?: string | null; is_active?: boolean | null }> | null;
}

interface GuiaFeaturedCategoryRow {
  id: string;
  category_id: string | null;
  custom_title: string | null;
  icon_name: string | null;
  display_order: number | null;
  categories?: { id: string; name: string; slug: string; icon: string | null } | Array<{ id: string; name: string; slug: string; icon: string | null }> | null;
}

function unwrapSingleRelation<T>(rel: T | T[] | null | undefined): T | null {
  if (Array.isArray(rel)) return rel[0] ?? null;
  return rel ?? null;
}

interface GuiaBannerRow {
  id: string;
  title: string | null;
  subtitle: string | null;
  cta_text: string | null;
  cta_url: string | null;
  image_desktop_url: string | null;
  image_mobile_url: string | null;
  start_at?: string | null;
  end_at?: string | null;
}

type GuiaScheduledBannerRow = Omit<GuiaBannerRow, 'image_desktop_url'> & {
  image_desktop_url: string;
};

interface GuiaBannerExtraRow {
  id: string;
  action_type: string | null;
  target_image_url: string | null;
  target_pdf_url: string | null;
}

interface GuiaHeadquartersRow {
  business_id: string;
  street: string | null;
  number: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  latitude: number | null;
  longitude: number | null;
}

export default async function GuiaHomePage({ searchParams }: Props) {
  const homeSwitchActive = isHomeSwitchActive();
  const params = await searchParams;
  const q = params.q || '';
  const searchQuery = resolveSearchQuery(q);
  const city = params.city || params.cidade || '';
  const cat = params.cat || '';
  const verified = params.verified === 'true';
  const benefits = params.benefits === 'true';
  const sort = params.sort || 'relevance';
  const page = parseInt(params.page || '1', 10) || 1;
  const rawCycle = (params as Record<string, unknown>).cycle;
  const rotationCycleId = typeof rawCycle === 'string' && /^[0-9a-f-]{36}$/i.test(rawCycle) ? rawCycle : null;

  const headersList = await headers();
  const host = headersList.get('host') ?? 'localhost:3000';
  const userAgent = headersList.get('user-agent') || '';
  const platform = /android|iphone|ipad|ipod|mobile/i.test(userAgent) ? 'web_mobile' : 'web_desktop';
  const supabase = createPublicDirectoryClient(false);
  const dbReader = createPublicDirectoryClient(true);
  const brand = await resolveTenantBrandContext();

  // Resolve primeiro as preferências do tenant público para que Hero, busca e
  // paginação não dependam do sucesso da RPC agregadora da Home.
  let directPublicSettings: PublicDirectoryHomeSettings | null = null;
  try {
    const { data: publicTenantId } = await supabase
      .rpc('_resolve_public_tenant_id', { p_host: host });
    if (publicTenantId) {
      const { data } = await supabase
        .from('directory_home_settings')
        .select('hero_title, hero_subtitle, hero_search_placeholder, default_page_size, sections_config, sponsored_display_mode, sponsored_marquee_speed, sponsored_logo_style')
        .eq('tenant_id', publicTenantId)
        .maybeSingle();
      directPublicSettings = data ?? null;
    }
  } catch {
    // Fallback para configurações padrão
  }
  const configuredPageSize = Math.min(100, Math.max(1, Number(directPublicSettings?.default_page_size) || 12));

  // Parallel RPC execution
  const [homeDataRes, searchRes, lodgeFacets, confirmedConnections, connectionsFeed] = await Promise.all([
    supabase.rpc('public_directory_home_data', {
      p_host: host,
      p_city: city || null,
    }),
    supabase.rpc('public_businesses_search', {
      p_host: host,
      p_query: searchQuery || null,
      p_city: city || null,
      p_category_slug: cat || null,
      p_verified: verified || null,
      p_has_benefits: benefits || null,
      p_sort: sort,
      p_page: page,
      p_page_size: configuredPageSize,
      p_rotation_cycle_id: rotationCycleId,
      p_origin: 'home',
      p_platform: platform,
    }),

    // Opções reais dos filtros da seção "Guia de Lojas" (a lista de lojas só carrega depois de filtrar).
    fetchLodgeGuideFacets(supabase),
    // Mural de Conexões: total de negócios confirmados pelas empresas (aparece no hero quando maior que zero).
    getConfirmedConnectionsCountAction(),
    getConnectionsFeedAction(COMPACT_SHOWCASE_LIMIT, { onePerBusiness: true }),
  ]);

  const homeData: PublicDirectoryHomeData = homeDataRes.data || {
    settings: {
      hero_title: 'Encontre empresas, serviços e conexões de confiança',
      hero_subtitle: 'Descubra oportunidades dentro de uma rede que valoriza relacionamento, credibilidade e propósito.',
      hero_search_placeholder: 'Pergunte à busca inteligente...',
      default_page_size: configuredPageSize,
      sections_config: [
        { id: 'hero', enabled: true, order: 1 },
        { id: 'carousel', enabled: true, order: 2 },
        { id: 'categories', enabled: true, order: 3 },
        { id: 'sponsored', enabled: true, order: 4 },
        { id: 'all_businesses', enabled: true, order: 5 },
        { id: 'map', enabled: true, order: 6 },
        { id: 'lodges', enabled: true, order: 7 },
      ],
    },
    banners: [],
    categories: [],
    sponsored: [],
    available_cities: [],
  };

  let searchData: PublicBusinessesSearchResponse | null = searchRes.data;

  if (!q.trim() && (!searchData || !searchData.items || searchData.items.length === 0)) {
    try {
      const directQuery = supabase
        .from('businesses')
        .select('id, slug, name, description, logo_url, plan_tier, publication_status, is_active, category, business_locations(city, state, latitude, longitude, is_headquarters), business_categories(is_primary, categories(slug, name))')
        .eq('publication_status', 'published')
        .eq('is_active', true);

      const { data: directBiz } = await directQuery;
      let filteredBiz = (directBiz || []) as GuiaDirectBusinessRow[];

      if (cat) {
        const normCat = cat.toLowerCase();
        filteredBiz = filteredBiz.filter((b) => {
          if (b.category?.toLowerCase() === normCat) return true;
          const bCats = Array.isArray(b.business_categories) ? b.business_categories : [];
          return bCats.some((bc) =>
            bc.categories?.slug?.toLowerCase() === normCat ||
            bc.categories?.name?.toLowerCase() === normCat
          );
        });
      }

      if (city) {
        const normCity = city.toLowerCase();
        filteredBiz = filteredBiz.filter((b) => {
          const locs = Array.isArray(b.business_locations) ? b.business_locations : [];
          return locs.some((l) => l.city?.toLowerCase().includes(normCity));
        });
      }

      if (filteredBiz.length > 0) {
        // Ordenação por prioridade de plano comercial e desempate por nome alfabético A-Z
        const getPlanWeight = (plan?: string | null) => {
          const p = (plan || '').toLowerCase();
          if (p === 'acacia' || p === 'ouro') return 30;
          if (p === 'compasso' || p === 'prata') return 20;
          if (p === 'esquadro' || p === 'bronze') return 10;
          return 0;
        };

        filteredBiz.sort((a, b) => {
          if (sort === 'name') {
            return (a.name || '').localeCompare(b.name || '');
          }
          if (sort === 'recent') {
            return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
          }
          const weightDiff = getPlanWeight(b.plan_tier) - getPlanWeight(a.plan_tier);
          if (weightDiff !== 0) return weightDiff;
          return (a.name || '').localeCompare(b.name || '');
        });

        const totalItems = filteredBiz.length;
        const totalPages = Math.max(1, Math.ceil(totalItems / configuredPageSize));
        const safePage = Math.max(1, Math.min(page, totalPages));
        const startIndex = (safePage - 1) * configuredPageSize;
        const paginatedBiz = filteredBiz.slice(startIndex, startIndex + configuredPageSize);

        searchData = {
          items: paginatedBiz
            .filter((b): b is GuiaDirectBusinessRow & { slug: string } => Boolean(b.slug))
            .map((b) => ({
              id: b.id,
              slug: b.slug,
              name: b.name,
              short_description: b.description ? b.description.slice(0, 200) : '',
              logo_url: b.logo_url,
              cover_url: null,
              category_slug: b.category,
              category_name: b.category,
              city: pickHeadquarters(b.business_locations)?.city ?? null,
              state: pickHeadquarters(b.business_locations)?.state ?? null,
              latitude: pickHeadquarters(b.business_locations)?.latitude ?? null,
              longitude: pickHeadquarters(b.business_locations)?.longitude ?? null,
              is_verified: true,
              is_founder: false,
              is_pedra_fundamental: Boolean(b.is_pedra_fundamental),
              effective_plan_code: b.plan_tier || 'esquadro',
            })),
          total: totalItems,
          page: safePage,
          page_size: configuredPageSize,
          total_pages: totalPages,
          has_next_page: safePage < totalPages,
          has_previous_page: safePage > 1,
        };
      }
    } catch {
      // Fallback silencioso para listagem vazia
    }
  }

  if (!Array.isArray(searchData?.items)) {
    searchData = {
      items: [],
      total: 0,
      page: 1,
      page_size: configuredPageSize,
      total_pages: 1,
      has_next_page: false,
      has_previous_page: false,
    };
  }

  const settings = {
    ...(homeData.settings || {}),
    ...(directPublicSettings || {}),
  };
  let sponsoredDisplayMode: 'cards' | 'logos' = settings.sponsored_display_mode === 'logos' ? 'logos' : 'cards';
  let sponsoredSpeed = Number(settings.sponsored_marquee_speed) || 45;
  let sponsoredLogoStyle: 'standard' | 'clean' = settings.sponsored_logo_style === 'clean' ? 'clean' : 'standard';

  // Compatibilidade com schemas que persistem as preferências no bloco patrocinado.
  if (Array.isArray(settings.sections_config)) {
    const sponsoredConfig = settings.sections_config.find((section) => section.id === 'sponsored');
    if (sponsoredConfig) {
      // O editor administrativo persiste a configuração atual também no bloco
      // sponsored. Ele é a fonte mais recente quando colunas legadas/default
      // ainda retornam "cards" pela RPC ou pelo cache de schema.
      if (sponsoredConfig.display_mode === 'cards' || sponsoredConfig.display_mode === 'logos') {
        sponsoredDisplayMode = sponsoredConfig.display_mode;
      }
      if (Number(sponsoredConfig.speed) > 0) {
        sponsoredSpeed = Number(sponsoredConfig.speed);
      }
      if (sponsoredConfig.logo_style === 'standard' || sponsoredConfig.logo_style === 'clean') {
        sponsoredLogoStyle = sponsoredConfig.logo_style;
      }
    }
  }


  let banners = (homeData.banners as DirectoryBannerItem[]) || [];
  let categories = (homeData.categories as DirectoryCategoryItem[]) || [];
  let sponsored = (homeData.sponsored as DirectorySponsoredItem[]) || [];

  // Respeitar rigorosamente as Categorias em Destaque cadastradas e ativas no painel administrativo
  let featCategoryEntries: GuiaFeaturedCategoryRow[] = [];
  try {
    const { data: featCats } = await supabase
      .from('directory_featured_categories')
      .select('id, category_id, custom_title, icon_name, display_order, categories(id, name, slug, icon)')
      .eq('is_active', true)
      .order('display_order', { ascending: true });

    const parsedEntries = (featCats || []) as GuiaFeaturedCategoryRow[];
    if (parsedEntries.length > 0) {
      featCategoryEntries = parsedEntries;
      const parsedFeat = parsedEntries.flatMap((fc) => {
        const catRel = unwrapSingleRelation(fc.categories);
        if (!catRel) return [];
        return [
          {
            id: catRel.id,
            name: fc.custom_title || catRel.name,
            slug: catRel.slug,
            icon_name: fc.icon_name || catRel.icon,
          },
        ];
      });

      if (parsedFeat.length > 0) {
        categories = parsedFeat;
      }
    }
  } catch {
    // Fallback silencioso para categorias padrão
  }

  // Normalização explícita de available_cities
  const rawCities = homeData.available_cities;
  let availableCities: string[] = Array.isArray(rawCities)
    ? rawCities.filter(
      (c): c is string => typeof c === 'string' && c.trim().length > 0
    )
    : [];

  // Banner sem imagem utilizável (a RPC devolve null quando a URL é rejeitada) quebraria o carrossel.
  // Imagens de protótipo (/visual-lab/...) não existem em produção e também não servem.
  const isUsableBannerImage = (url: unknown): url is string =>
    typeof url === 'string' && url.trim().length > 0 && !url.startsWith('/visual-lab/');
  banners = (banners || []).filter((banner) => isUsableBannerImage(banner?.image_desktop_url));

  // Fallback para Banners se a RPC falhar, retornar vazio ou só trouxer banners sem imagem válida
  if (banners.length === 0) {
    try {
      const { data: dbBanners } = await dbReader
        .from('directory_banners')
        .select('id, title, subtitle, cta_text, cta_url, image_desktop_url, image_mobile_url, start_at, end_at')
        .eq('is_active', true)
        .order('display_order');

      const now = Date.now();
      const scheduled = ((dbBanners || []) as GuiaBannerRow[]).filter(
        (b): b is GuiaScheduledBannerRow =>
          isUsableBannerImage(b.image_desktop_url) &&
          (!b.start_at || new Date(b.start_at).getTime() <= now) &&
          (!b.end_at || new Date(b.end_at).getTime() >= now),
      );

      if (scheduled.length > 0) {
        banners = scheduled.map((b) => ({
          id: b.id,
          title: b.title ?? '',
          subtitle: b.subtitle,
          cta_text: b.cta_text,
          cta_url: b.cta_url,
          image_desktop_url: b.image_desktop_url,
          image_mobile_url: b.image_mobile_url || null,
        }));
      }
    } catch {
      // Fallback silencioso para carrossel de banners
    }
  }

  // Enriquecimento retrocompatível dos destinos de banner (image_modal / pdf_document / action_type)
  if (banners.length > 0) {
    try {
      const { data: extraRows } = await dbReader
        .from('directory_banners')
        .select('id, action_type, target_image_url, target_pdf_url')
        .in(
          'id',
          banners.map((b) => b.id).filter(Boolean),
        );
      const typedExtraRows = (extraRows || []) as GuiaBannerExtraRow[];
      if (typedExtraRows.length > 0) {
        const extraMap = new Map<string, GuiaBannerExtraRow>(typedExtraRows.map((r) => [r.id, r]));
        banners = banners.map((b) => {
          const extra = extraMap.get(b.id);
          return extra
            ? {
                ...b,
                action_type: (extra.action_type as DirectoryBannerItem['action_type']) ?? null,
                target_image_url: extra.target_image_url ?? null,
                target_pdf_url: extra.target_pdf_url ?? null,
              }
            : b;
        });
      }
    } catch {
      // Silencioso caso migration 268 ainda não tenha sido aplicada
    }
  }

  // Fallback para Categorias se não houver destaques nem retorno da RPC
  if (!categories || categories.length === 0) {
    try {
      const { data: dbCats } = await supabase
        .from('categories')
        .select('id, name, slug, icon')
        .eq('is_active', true)
        .order('name')
        .limit(12);

      if (dbCats && dbCats.length > 0) {
        categories = dbCats.map((c) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          icon_name: c.icon,
        }));
      }
    } catch {
      // Fallback silencioso para categorias
    }
  }

  // Fallback para Empresas Patrocinadas / Destaques se a RPC falhar ou retornar vazio
  if (!sponsored || sponsored.length === 0) {
    try {
      const { data: dbSponsored } = await supabase
        .from('businesses')
        .select('id, slug, name, description, logo_url, plan_tier, category, business_locations(city, state, is_headquarters, created_at), business_media(url, media_type, display_order)')
        .eq('publication_status', 'published')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(6);

      const typedSponsored = (dbSponsored || []) as GuiaDirectBusinessRow[];
      if (typedSponsored.length > 0) {
        sponsored = typedSponsored
          .filter((b): b is GuiaDirectBusinessRow & { slug: string } => Boolean(b.slug))
          .map((b) => {
            const locs = pickHeadquarters(b.business_locations) ?? { city: null, state: null };
            const medias = Array.isArray(b.business_media) ? b.business_media : [];
            const coverMedia = medias.find((m) => m.media_type === 'image') || medias[0];
            return {
              id: b.id,
              slug: b.slug,
              name: b.name,
              short_description: b.description ? b.description.slice(0, 200) : '',
              logo_url: b.logo_url,
              cover_url: coverMedia?.url ?? null,
              category_name: b.category ?? null,
              city: locs.city || null,
              state: locs.state || null,
            };
          });
      }
    } catch {
      // Fallback silencioso para destaques
    }
  }

  // Empresas Fundadoras — Pedra Fundamental (reconhecimento histórico dedicado)
  let foundersItems: DirectorySponsoredItem[] = [];
  try {
    const { data: pfRecs } = await supabase
      .from('business_recognitions')
      .select('business_id, businesses!inner(id, slug, name, description, logo_url, plan_tier, category, is_active, publication_status, business_locations(city, state, is_headquarters))')
      .eq('recognition_key', 'pedra_fundamental')
      .eq('is_active', true)
      .eq('businesses.is_active', true)
      .eq('businesses.publication_status', 'published');

    const typedPfRecs = (pfRecs || []) as Array<{
      business_id: string;
      businesses: GuiaDirectBusinessRow | GuiaDirectBusinessRow[] | null;
    }>;
    if (typedPfRecs.length > 0) {
      foundersItems = typedPfRecs.flatMap((r) => {
        const b = unwrapSingleRelation(r.businesses);
        if (!b || !b.slug) return [];
        const locs = pickHeadquarters(b.business_locations) ?? { city: null, state: null };
        return [
          {
            id: b.id,
            slug: b.slug,
            name: b.name,
            short_description: b.description ? b.description.slice(0, 200) : '',
            logo_url: b.logo_url,
            cover_url: null,
            category_name: b.category ?? null,
            city: locs.city || null,
            state: locs.state || null,
            is_pedra_fundamental: true,
          },
        ];
      });
    }

    // Fallback: se não houver registros em business_recognitions, buscar por flag is_pedra_fundamental
    if (foundersItems.length === 0) {
      const { data: pfBiz } = await supabase
        .from('businesses')
        .select('id, slug, name, description, logo_url, plan_tier, category, business_locations(city, state, is_headquarters)')
        .eq('is_pedra_fundamental', true)
        .eq('publication_status', 'published')
        .eq('is_active', true);

      const typedPfBiz = (pfBiz || []) as GuiaDirectBusinessRow[];
      if (typedPfBiz.length > 0) {
        foundersItems = typedPfBiz
          .filter((b): b is GuiaDirectBusinessRow & { slug: string } => Boolean(b.slug))
          .map((b) => {
            const locs = pickHeadquarters(b.business_locations) ?? { city: null, state: null };
            return {
              id: b.id,
              slug: b.slug,
              name: b.name,
              short_description: b.description ? b.description.slice(0, 200) : '',
              logo_url: b.logo_url,
              cover_url: null,
              category_name: b.category ?? null,
              city: locs.city || null,
              state: locs.state || null,
              is_pedra_fundamental: true,
            };
          });
      }
    }
  } catch {
    // Degradação graciosa
  }

  // Fallback exclusivo de empresas comerciais publicadas (SEM incluir organizações/Lojas Maçônicas)
  if (!availableCities || availableCities.length === 0) {
    try {
      const citySet = new Set<string>();

      const { data: activeBiz } = await supabase
        .from('businesses')
        .select('id, business_locations(city)')
        .eq('publication_status', 'published')
        .eq('is_active', true);

      const typedActiveBiz = (activeBiz || []) as GuiaDirectBusinessRow[];
      if (typedActiveBiz.length > 0) {
        typedActiveBiz.forEach((b) => {
          const locs = Array.isArray(b.business_locations) ? b.business_locations : [];
          locs.forEach((l) => {
            if (l.city && typeof l.city === 'string' && l.city.trim()) {
              citySet.add(l.city.trim());
            }
          });
        });
      }

      availableCities = Array.from(citySet).sort();
    } catch {
      // Fallback silencioso
    }
  }

  console.log('[GuiaPage Server Log] availableCities immediately before render:', availableCities);

  let businessItems = (searchData.items as PublicSearchResultItem[]) || [];

  // O mapa precisa do endereço da sede de cada empresa. A busca só devolve cidade/UF/coordenadas
  // (e empresas novas costumam não ter coordenadas), então completamos com business_locations.
  if (businessItems.length > 0) {
    try {
      const { data: locRows } = await supabase
        .from('business_locations')
        .select('business_id, street, number, neighborhood, city, state, postal_code, latitude, longitude, is_headquarters, created_at')
        .in('business_id', businessItems.map((b) => b.id))
        .order('is_headquarters', { ascending: false })
        .order('created_at', { ascending: true });

      const headquartersByBusiness = new Map<string, GuiaHeadquartersRow>();
      for (const row of (locRows || []) as GuiaHeadquartersRow[]) {
        if (!headquartersByBusiness.has(row.business_id)) headquartersByBusiness.set(row.business_id, row);
      }

      businessItems = businessItems.map((item) => {
        const loc = headquartersByBusiness.get(item.id);
        if (!loc) return item;
        const street = [loc.street, loc.number].filter(Boolean).join(', ');
        const cityState = [loc.city, loc.state].filter(Boolean).join(' - ');
        const addressLine = [street, loc.neighborhood, cityState, loc.postal_code, 'Brasil']
          .filter(Boolean)
          .join(', ');
        return {
          ...item,
          city: item.city ?? loc.city ?? null,
          state: item.state ?? loc.state ?? null,
          latitude: item.latitude ?? loc.latitude ?? null,
          longitude: item.longitude ?? loc.longitude ?? null,
          address_line: loc.street ? addressLine : null,
        };
      });
    } catch {
      // Fallback silencioso
    }
  }

  // Enriquecimento em lote com o total de visualizações por atualização (event_name = 'view')
  const allCardBizIds = Array.from(
    new Set([
      ...businessItems.map((b) => b.id),
      ...sponsored.map((b) => b.id),
      ...foundersItems.map((b) => b.id),
    ].filter(Boolean))
  );

  if (allCardBizIds.length > 0) {
    try {
      const [countsMap, { data: attrRows }] = await Promise.all([
        resolveCanonicalViewsCountsMap(allCardBizIds, dbReader),
        dbReader
          .from('business_attributes')
          .select('business_id, attribute_key, attribute_value')
          .in('business_id', allCardBizIds)
          .in('attribute_key', ['logo_background_color', 'logo_bg_color']),
      ]);

      const logoBgMap: Record<string, string> = {};
      if (attrRows && attrRows.length > 0) {
        for (const row of attrRows) {
          if (row.attribute_value && row.business_id) {
            logoBgMap[row.business_id] = row.attribute_value.trim();
          }
        }
      }

      businessItems.forEach((item) => {
        item.views_count = countsMap[item.id] ?? 0;
        item.logo_background_color = logoBgMap[item.id] || null;
      });
      sponsored.forEach((item) => {
        item.views_count = countsMap[item.id] ?? 0;
        item.logo_background_color = logoBgMap[item.id] || null;
      });
      foundersItems.forEach((item) => {
        item.views_count = countsMap[item.id] ?? 0;
        item.logo_background_color = logoBgMap[item.id] || null;
      });
    } catch {
      // Degradação graciosa
    }
  }

  // Busca todas as empresas publicadas com coordenadas para exibição completa com pins no mapa geral
  let mapBusinesses: PublicSearchResultItem[] = [];
  try {
    const { data: allMapRows, error: mapRowsErr } = await supabase
      .from('businesses')
      .select('id, slug, name, description, logo_url, category, plan_tier, is_active, publication_status, business_locations(street, number, neighborhood, city, state, postal_code, latitude, longitude, is_headquarters), business_benefits(id, title, is_active), business_events(id, title, is_active)')
      .eq('publication_status', 'published')
      .eq('is_active', true);

    if (mapRowsErr) {
      console.warn('[GuiaPage] Aviso ao buscar businesses com relações completas para o mapa:', mapRowsErr.message);
    }

    const typedMapRows = (allMapRows || []) as GuiaDirectBusinessRow[];
    if (typedMapRows.length > 0) {
      mapBusinesses = typedMapRows
        .filter((b): b is GuiaDirectBusinessRow & { slug: string } => Boolean(b.slug))
        .map((b) => {
        const locs = Array.isArray(b.business_locations) ? b.business_locations : [];
        const hq = locs.find((l) => l.is_headquarters) || locs[0] || null;
        const street = hq ? [hq.street, hq.number].filter(Boolean).join(', ') : null;
        const cityState = hq ? [hq.city, hq.state].filter(Boolean).join(' - ') : null;
        const addressLine = hq
          ? [street, hq.neighborhood, cityState, hq.postal_code, 'Brasil'].filter(Boolean).join(', ')
          : null;

        const rawBenefits = Array.isArray(b.business_benefits)
          ? b.business_benefits.filter((ben) => ben.is_active)
          : [];
        const hasBenefits = rawBenefits.length > 0;

        const rawEvents = Array.isArray(b.business_events)
          ? b.business_events.filter((ev) => ev.is_active)
          : [];
        const hasEvents = rawEvents.length > 0;

        return {
          id: b.id,
          slug: b.slug,
          name: b.name,
          short_description: b.description ? b.description.slice(0, 200) : '',
          logo_url: b.logo_url,
          cover_url: null,
          category_slug: b.category ?? null,
          category_name: b.category ?? null,
          city: hq?.city ?? null,
          state: hq?.state ?? null,
          latitude: hq?.latitude != null ? Number(hq.latitude) : null,
          longitude: hq?.longitude != null ? Number(hq.longitude) : null,
          address_line: addressLine,
          is_verified: true,
          is_founder: false,
          effective_plan_code: b.plan_tier || 'esquadro',
          has_benefits: hasBenefits,
          has_events: hasEvents,
        };
      });
    }
  } catch {
    mapBusinesses = [];
  }

  // Fallback: se allMapRows falhar ou vier vazio, enriquece businessItems com business_benefits
  if (mapBusinesses.length === 0) {
    if (businessItems.length > 0) {
      try {
        const { data: activeBenefits } = await supabase
          .from('business_benefits')
          .select('business_id')
          .eq('is_active', true)
          .in('business_id', businessItems.map((b) => b.id));

        const bizWithBenefits = new Set((activeBenefits || []).map((ab) => ab.business_id));
        mapBusinesses = businessItems.map((b) => ({
          ...b,
          has_benefits: bizWithBenefits.has(b.id),
        }));
      } catch {
        mapBusinesses = businessItems;
      }
    } else {
      mapBusinesses = businessItems;
    }
  }

  // Opções do filtro "Todas as Categorias": todas as que têm empresas publicadas.
  const filterCategories = await fetchFilterCategories(supabase, host, categories);

  // Categorias exibidas no grid principal da Home:
  // Exibe apenas categorias com empresas cadastradas, priorizando a ordem das que estão em destaque no painel e completando com as demais.
  const homeCategories = resolveHomeCategories({
    categoriesWithBusinesses: filterCategories,
    featuredCategories: featCategoryEntries.flatMap((fc) => {
      const catRel = unwrapSingleRelation(fc.categories);
      const categoryId = fc.category_id || catRel?.id;
      return categoryId
        ? [
            {
              category_id: categoryId,
              custom_title: fc.custom_title,
              icon_name: fc.icon_name,
              display_order: fc.display_order,
            },
          ]
        : [];
    }),
    fallbackCategories: categories,
  });

  // Categorias PRINCIPAIS (marcadas como principal no prontuário 360 das empresas publicadas; secundárias não contam).
  let primaryCategories: DirectoryCategoryItem[];
  try {
    const { data: primaryRows } = await supabase
      .from('businesses')
      .select('id, business_categories!inner(is_primary, categories(id, slug, name, icon))')
      .eq('publication_status', 'published')
      .eq('is_active', true)
      .eq('business_categories.is_primary', true);
    primaryCategories = derivePrimaryCategories(primaryRows ?? []);
  } catch {
    primaryCategories = [];
  }

  // Carrossel "Explore por Categoria": destaques do painel; sem destaque, as principais (máx. 10); as demais ficam em "Ver todas".
  const mainHomeCategories = selectMainHomeCategories(
    homeCategories,
    featCategoryEntries.map((fc) => fc.category_id || unwrapSingleRelation(fc.categories)?.id),
    primaryCategories,
  );

  // Seções da home: ordem e visibilidade vêm de /admin/guia/geral (a configuração gravada é completada com as seções reais).
  const sectionNodes: Record<string, React.ReactNode> = {
    hero: (
      <DirectoryHero
        title={settings.hero_title ?? undefined}
        subtitle={settings.hero_subtitle ?? undefined}
        searchPlaceholder={settings.hero_search_placeholder ?? undefined}
        selectedCity={city}
        confirmedConnections={confirmedConnections}
      />
    ),
    // Carrossel Destaque da Semana
    carousel: <DirectoryCarousel banners={banners} />,
    // Convite em destaque: registrar visita ou negócio com foto e comentário
    connections_cta: <DirectoryConnectionsCta />,
    categories: <DirectoryCategories categories={mainHomeCategories} />,
    pedra_fundamental: <DirectoryFoundersMarquee items={foundersItems} />,
    sponsored: (
      <DirectorySponsored
        items={sponsored}
        displayMode={sponsoredDisplayMode}
        speed={sponsoredSpeed}
        logoStyle={sponsoredLogoStyle}
        title="Empresas em Destaque"
      />
    ),
    // Mural de Conexões: prova social e convite para registrar uma conexão (fotos opcionais)
    connections_mural: <DirectoryConnectionsShowcase items={connectionsFeed} confirmedTotal={confirmedConnections} />,
    all_businesses: (
      <DirectoryAllBusinesses
        items={businessItems}
        total={searchData.total}
        page={searchData.page}
        pageSize={searchData.page_size}
        totalPages={searchData.total_pages}
        hasNextPage={searchData.has_next_page ?? searchData.page < searchData.total_pages}
        hasPreviousPage={searchData.has_previous_page ?? searchData.page > 1}
        availableCities={availableCities}
        categories={filterCategories}
        searchQuery={q}
        selectedCity={city}
        selectedCategory={cat}
        verifiedOnly={verified}
        hasBenefitsOnly={benefits}
        sortBy={sort}
        rotationCycleId={searchData.rotation_cycle_id ?? rotationCycleId}
      />
    ),
    map: <DirectoryMapExplore businesses={mapBusinesses} selectedCity={city} />,
    lodges: <DirectoryLodgesGuide facets={lodgeFacets} />,
  };

  const visibleSections = normalizeHomeSections(settings.sections_config).filter(
    (section) => section.enabled && Boolean(sectionNodes[section.id]),
  );
  const renderedSections = visibleSections.map((section, index) => (
    <React.Fragment key={section.id}>
      {index > 0 && needsDividerBetween(visibleSections[index - 1]!.id, section.id) && <SectionDivider />}
      {sectionNodes[section.id]}
    </React.Fragment>
  ));

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    // Depois da virada o Guia É a página inicial: o caminho tem um único item.
    itemListElement: homeSwitchActive
      ? [{ '@type': 'ListItem', position: 1, name: 'Início', item: appUrl('/') }]
      : [
          { '@type': 'ListItem', position: 1, name: 'Início', item: appUrl('/') },
          { '@type': 'ListItem', position: 2, name: 'Guia', item: appUrl('/guia') },
        ],
  };

  const citiesByState = buildCitiesByState(mapBusinesses, availableCities);

  return (
    <FavoritesProvider>
      <StructuredData schema={breadcrumbSchema} />
      <div className="min-h-screen bg-[#faf7f2] text-[#1f1914] font-sans antialiased relative">
        <StructuredData
          schema={{
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: brand.appName || 'Conexão Maçônica',
            url: appUrl(guiaHomePath(homeSwitchActive)),
          }}
        />


        {/* Top Navigation Header */}
        <DirectoryHeader
          appName={brand.appName || 'Conexão Maçônica'}
          logoUrl={brand.logoUrl}
          selectedCity={city}
          availableCities={availableCities}
          citiesByState={citiesByState}
          categories={homeCategories}
        />

        {/* Seções da home na ordem e com a visibilidade definidas em /admin/guia/geral */}
        {renderedSections}

        {/* Footer */}
        <DirectoryFooter />
      </div>
    </FavoritesProvider>
  );
}
