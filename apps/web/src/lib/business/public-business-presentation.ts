import { serviceActionUrl } from '@/lib/business/service-action-url';
import type { Database, Json } from '@/types/database.types';
import { MAX_BUSINESS_CERTIFICATIONS, normalizeCertificationZoom, planAllowsCertifications } from '@/lib/business/certifications';
import { cleanRichTextHtml } from '@/lib/text/rich-text-clean';
import { getCanonicalDefaultLimit } from '@/lib/billing/plans-service';
import { resolveResponsibleRole, resolveTreatmentLabel } from '@/lib/business/responsible-role-resolver';

export type PublicBusinessPlan = 'bronze' | 'prata' | 'ouro' | null;
export type PublicBusinessTemplate = 'bronze' | 'prata' | 'ouro';
export type PublicCommercialPlan = 'bronze' | 'prata' | 'ouro';
export type PublicProfileSectionKey = 'about' | 'services' | 'video' | 'gallery' | 'benefits' | 'events' | 'posts';

export type PublicMediaAsset = {
  url: string;
  alt: string;
  caption?: string | null;
  type: 'image' | 'video';
  focalPosition?: {
    x: number;
    y: number;
  };
  objectPosition?: string;
  zoom?: number;
  fitMode?: 'cover' | 'contain';
  backgroundColor?: string;
  crop?: {
    sourceWidth: number;
    sourceHeight: number;
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

export function getObjectPosition(asset?: PublicMediaAsset | null): string | undefined {
  if (!asset) return undefined;
  if (asset.objectPosition) return asset.objectPosition;
  if (asset.focalPosition && typeof asset.focalPosition.x === 'number' && typeof asset.focalPosition.y === 'number') {
    return `${asset.focalPosition.x}% ${asset.focalPosition.y}%`;
  }
  return undefined;
}

export function getMediaFramingStyle(
  asset?: PublicMediaAsset | null,
  defaultObjectPosition = '50% 50%'
): {
  objectPosition: string;
  objectFit?: 'cover' | 'contain';
  transform?: string;
  transformOrigin?: string;
} {
  const pos = getObjectPosition(asset) ?? defaultObjectPosition;
  const style: {
    objectPosition: string;
    objectFit?: 'cover' | 'contain';
    transform?: string;
    transformOrigin?: string;
  } = {
    objectPosition: pos,
  };
  if (asset?.fitMode === 'cover' || asset?.fitMode === 'contain') {
    style.objectFit = asset.fitMode;
  }
  if (typeof asset?.zoom === 'number' && Number.isFinite(asset.zoom) && asset.zoom !== 1) {
    style.transform = `scale(${asset.zoom})`;
    style.transformOrigin = pos;
  }
  return style;
}

export type PublicBusinessReview = {
  id: string;
  rating: number;
  comment: string | null;
  publishedAt: string | null;
  authorName?: string | null;
  authorAvatar?: PublicMediaAsset | null;
};

export type PublicBusinessService = {
  id?: string;
  name: string;
  description?: string | null;
  iconName?: string | null;
  actionUrl?: string | null;
  priceInfo?: string | null;
  imageUrl?: string | null;
};

export type PublicBusinessBenefit = {
  id?: string;
  title: string;
  description: string;
  benefitType?: string | null;
  discountPercentage?: number | null;
  discountAmount?: number | null;
  discountCode?: string | null;
  badgeText?: string | null;
  redeemInstructions?: string | null;
  validUntil?: string | null;
  externalUrl?: string | null;
};

const BENEFIT_TYPE_LABELS: Record<string, string> = {
  special_condition: 'Condição especial',
  discount: 'Oferta',
  offer: 'Oferta',
  exclusive_offer: 'Oferta',
  benefit: 'Oferta',
  gift: 'Brinde',
  freebie: 'Brinde',
  cashback: 'Cashback',
  priority_service: 'Atendimento prioritário',
};

export function formatBenefitBadgeLabel(
  badgeText?: string | null,
  benefitType?: string | null,
): string {
  const candidates = [badgeText, benefitType];
  for (const candidate of candidates) {
    const raw = (candidate ?? '').trim();
    if (!raw) continue;
    const mapped = BENEFIT_TYPE_LABELS[raw.toLowerCase()];
    if (mapped) return mapped;
    return raw.replace(/\bOFF\b/gi, 'Desconto');
  }
  return 'Oferta';
}

export type PublicBusinessEvent = {
  id: string;
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  location: string | null;
  imageUrl: string | null;
  externalUrl: string | null;
};

export type PublicBusinessPost = {
  id: string;
  title: string;
  content: string | null;
  summary: string | null;
  publishedAt: string | null;
  imageUrl: string | null;
};

import type { InstitutionalRecognitionDTO } from '@/app/actions/institutional-recognitions';

export type PublicBusinessPresentation = {
  plan: {
    commercialPlan: PublicCommercialPlan;
    template: PublicBusinessTemplate;
    sectionOrder?: PublicProfileSectionKey[];
  };
  entitlements: {
    maxPhotos: number;
    maxServices: number;
    maxEvents: number;
    maxPosts: number;
    maxBenefits: number;
    maxVideos: number;
    canShowBenefits: boolean;
    canShowEvents: boolean;
    canShowPosts: boolean;
    canShowWebsite: boolean;
    canShowSocialLinks: boolean;
  };
  recognition: {
    verified: boolean;
    founder: boolean;
    pedraFundamental: boolean;
    colunaDeHonra: boolean;
    goldPlanBadge?: boolean;
    catalog?: InstitutionalRecognitionDTO[];
  };
  identity: {
    id: string;
    slug: string;
    name: string;
    shortDescription?: string | null;
    category: string | null;
    description: string | null;
    logo: PublicMediaAsset | null;
    logoBgColor?: string | null;
  };
  authority: {
    effectivePlan: PublicBusinessPlan;
    isVerified: boolean;
    isFounder: boolean;
    communityVerified: boolean;
    isPedraFundamental?: boolean;
    isColunaDeHonra?: boolean;
  };
  media: {
    cover: PublicMediaAsset | null;
    gallery: PublicMediaAsset[];
    video: PublicMediaAsset | null;
    /** Quantas imagens aparecem no topo do perfil no layout Prata (1 a 4; padrão 1), definido por empresa no prontuário 360. */
    heroImageCount?: number;
  };
  owner: {
    name: string;
    businessRole: string | null;
    organization: string | null;
    communityLabel: string | null;
    whatsapp?: string | null;
    avatar: PublicMediaAsset | null;
    referenceMasonName?: string | null;
    familyRelationship?: string | null;
    eligibilityType?: string | null;
    isMasonicVerified?: boolean;
    endorsedByCount?: number;
    endorserAvatars?: string[];
  } | null;
  contacts: {
    phone: string | null;
    whatsapp: string | null;
    email: string | null;
    instagram: string | null;
    facebook: string | null;
    linkedin?: string | null;
    youtube?: string | null;
    website: string | null;
  };
  location: {
    address: string;
    city: string | null;
    state: string | null;
    latitude: number | null;
    longitude: number | null;
    /** true só quando o ponto foi digitado ou colado por um administrador ("manual"). Achado automaticamente ou sem marca (empresas antigas): o mapa usa o texto do endereço. */
    coordinatesTrusted?: boolean;
    mapImage: PublicMediaAsset | null;
  } | null;
  hours: Array<{
    dayOfWeek: number;
    openTime: string | null;
    closeTime: string | null;
    isClosed: boolean;
  }>;
  services: PublicBusinessService[];
  certifications?: Array<{ id: string; url: string; zoom_percent?: number }>;
  benefit: PublicBusinessBenefit | null;
  benefits: PublicBusinessBenefit[];
  events: PublicBusinessEvent[];
  posts: PublicBusinessPost[];
  reviews: {
    average: number | null;
    count: number;
    items: PublicBusinessReview[];
  };
  metrics: {
    views: number | null;
    openingStatus: string | null;
  };
  publicationStatus?: string | null;
  isPreview?: boolean;
};

export function resolveBusinessProfileTemplate(
  planCode: string | null | undefined
): PublicBusinessTemplate {
  if (!planCode) return 'bronze';
  const normalized = planCode.toLowerCase().trim();
  switch (normalized) {
    case 'ouro_founder':
    case 'ouro':
    case 'gold':
    case 'acacia':
    case 'acácia':
      return 'ouro';
    case 'prata':
    case 'silver':
    case 'compasso':
      return 'prata';
    case 'bronze':
    case 'esquadro':
    default:
      return 'bronze';
  }
}

type DetailRow = Database['public']['Functions']['public_business_detail']['Returns'][number] & {
  benefits?: Json;
  services?: Json;
  certifications?: Json;
  events?: Json;
  posts?: Json;
  is_pedra_fundamental?: boolean;
  is_coluna_honra?: boolean;
  entitlements?: Record<string, number | boolean>;
  profile_section_order?: string[];
};
type ReviewRow = Database['public']['Functions']['public_business_reviews']['Returns'][number];
type PublicReviewRow = ReviewRow & { author_name?: string | null; author_avatar_url?: string | null; is_anonymous?: boolean | null };

function records(value: Json | undefined): Record<string, Json>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, Json> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    : [];
}

function record(value: Json | undefined): Record<string, Json> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, Json>
    : null;
}

function text(value: Json | undefined, maxLength = 1000): string | null {
  if (typeof value !== 'string') return null;
  const safe = value.trim();
  return safe && safe.length <= maxLength ? safe : null;
}

function numeric(value: Json | undefined): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function plan(value: string | null): PublicBusinessPlan {
  if (!value) return null;
  const norm = value.toLowerCase().trim();
  if (norm === 'bronze' || norm === 'esquadro') return 'bronze';
  if (norm === 'prata' || norm === 'silver' || norm === 'compasso') return 'prata';
  if (norm === 'ouro' || norm === 'gold' || norm === 'acacia' || norm === 'acácia' || norm === 'ouro_founder') return 'ouro';
  return null;
}

function publicAsset(url: string | null, alt: string, type: 'image' | 'video' = 'image'): PublicMediaAsset | null {
  return url ? { url, alt, type } : null;
}

function addressOf(location: Record<string, Json>): string | null {
  // Endereço antigo em texto livre (coluna address) serve de alternativa quando não há rua estruturada.
  const keys = text(location.street, 160) ? ['street', 'number', 'complement', 'neighborhood', 'city', 'state', 'postal_code'] : ['address', 'number', 'complement', 'neighborhood', 'city', 'state', 'postal_code'];
  const line = keys
    .map((key) => text(location[key], 160))
    .filter(Boolean)
    .join(', ');
  return line || null;
}

function hasPhysicalStreetAddress(location: Record<string, Json> | null | undefined): boolean {
  if (!location) return false;
  const street = text(location.street, 160);
  const address = text(location.address, 240);
  const forbidden = /^(online|atendimento online|100% online|sem endere[cç]o|n[aã]o informado|-|\.)$/i;

  if (street && street.length >= 2 && !forbidden.test(street.trim())) {
    return true;
  }
  if (address && address.length >= 3 && !forbidden.test(address.trim())) {
    const city = text(location.city, 120);
    const state = text(location.state, 8);
    const cleanAddr = address.trim().toLowerCase();
    const cityLower = city?.toLowerCase() || '';
    const stateLower = state?.toLowerCase() || '';
    const isOnlyCityOrState =
      cleanAddr === cityLower ||
      cleanAddr === stateLower ||
      cleanAddr === `${cityLower}, ${stateLower}` ||
      cleanAddr === `${cityLower} - ${stateLower}` ||
      cleanAddr === `${cityLower}/${stateLower}`;
    if (!isOnlyCityOrState) {
      return true;
    }
  }
  return false;
}

export function toPublicBusinessPresentation(
  row: DetailRow,
  reviewRows: ReviewRow[] = [],
  recognitionsCatalog?: InstitutionalRecognitionDTO[]
): PublicBusinessPresentation {
  // Contratos antigos não possuem effective_access; nesse caso preservamos a
  // compatibilidade. No contrato novo, acesso falso nunca recebe quotas por
  // fallback do businesses.plan_tier.
  const hasEffectiveAccess = row.effective_access !== false;
  const rawPlanCode = hasEffectiveAccess ? (row.effective_plan_code || 'bronze') : 'bronze';
  const template = resolveBusinessProfileTemplate(rawPlanCode);
  
  const isLegacyOuroFounder = rawPlanCode === 'ouro_founder';
  const commercialPlan: PublicCommercialPlan =
    isLegacyOuroFounder || rawPlanCode === 'ouro' ? 'ouro' : (plan(rawPlanCode) || 'bronze');

  // Cotas de exibição: se entitlements customizados não forem passados, utiliza o padrão canônico do plano.
  const customEntitlements = row.entitlements || {};
  const validSectionKeys: PublicProfileSectionKey[] = ['about', 'services', 'video', 'gallery', 'benefits', 'events', 'posts'];
  const sectionOrder = Array.isArray(row.profile_section_order)
    && row.profile_section_order.length === validSectionKeys.length
    && new Set(row.profile_section_order).size === validSectionKeys.length
    && row.profile_section_order.every((key): key is PublicProfileSectionKey => validSectionKeys.includes(key as PublicProfileSectionKey))
      ? row.profile_section_order
      : validSectionKeys;

  const maxPhotos = !hasEffectiveAccess ? 0 : typeof customEntitlements.gallery_photos_limit === 'number'
    ? customEntitlements.gallery_photos_limit
    : getCanonicalDefaultLimit(commercialPlan, 'gallery_photos_limit');
  const maxServices = !hasEffectiveAccess ? 0 : typeof customEntitlements.services_limit === 'number'
    ? customEntitlements.services_limit
    : getCanonicalDefaultLimit(commercialPlan, 'services_limit');
  const maxBenefits = !hasEffectiveAccess ? 0 : typeof customEntitlements.benefits_limit === 'number'
    ? customEntitlements.benefits_limit
    : getCanonicalDefaultLimit(commercialPlan, 'benefits_limit');
  const maxEvents = !hasEffectiveAccess ? 0 : typeof customEntitlements.events_limit === 'number'
    ? customEntitlements.events_limit
    : getCanonicalDefaultLimit(commercialPlan, 'events_limit');
  const maxPosts = !hasEffectiveAccess ? 0 : typeof customEntitlements.posts_limit === 'number'
    ? customEntitlements.posts_limit
    : getCanonicalDefaultLimit(commercialPlan, 'posts_limit');
  const maxVideos = !hasEffectiveAccess ? 0 : typeof customEntitlements.business_video_limit === 'number'
    ? customEntitlements.business_video_limit
    : getCanonicalDefaultLimit(commercialPlan, 'business_video_limit');

  const canShowBenefits = maxBenefits > 0;
  const canShowEvents = maxEvents > 0;
  const canShowPosts = maxPosts > 0;
  const canShowWebsite = !hasEffectiveAccess ? false : typeof customEntitlements.can_show_website === 'boolean'
    ? customEntitlements.can_show_website
    : (commercialPlan === 'prata' || commercialPlan === 'ouro');
  const canShowSocialLinks = !hasEffectiveAccess ? false : typeof customEntitlements.can_show_social === 'boolean'
    ? customEntitlements.can_show_social
    : (commercialPlan === 'prata' || commercialPlan === 'ouro');

  // Recognitions
  const verified = row.is_verified === true || (row as any).isVerified === true;
  const founder = row.is_founder === true || (row as any).isFounder === true || rawPlanCode === 'ouro_founder';
  const pedraFundamental = Boolean(row.is_pedra_fundamental || (row as any).isPedraFundamental);
  const colunaDeHonra = Boolean(row.is_coluna_honra || (row as any).isColunaHonra);

  const locations = records(row.locations);
  const primaryLocation = locations.find((item) => item.is_headquarters === true) ?? locations[0] ?? null;
  const responsible = record(row.responsible);
  const contacts = records(row.contacts);

  const rawMedia = records(row.media)
    .map((item): PublicMediaAsset | null => {
      const url = text(item.url, 512);
      const rawType = text(item.media_type, 24)?.toLowerCase() || 'image';
      const type: 'image' | 'video' = rawType === 'video' ? 'video' : 'image';
      if (!url) return null;
      const focal = (item as any).focal_position || (item as any).focalPosition;
      const objPos = text((item as any).object_position || (item as any).objectPosition, 60);
      const caption = text(item.title, 180);
      return {
        url,
        type,
        alt: caption ?? `${row.business_name} — mídia pública`,
        caption,
        focalPosition: typeof focal === 'object' && focal !== null
          ? { x: Number(focal.x) || 50, y: Number(focal.y) || 50 }
          : undefined,
        objectPosition: objPos ?? undefined,
      };
    })
    .filter((item): item is PublicMediaAsset => item !== null);

  const contact = (kind: string) => {
    const item = contacts.find((candidate) => text(candidate.type, 40)?.toLowerCase() === kind.toLowerCase());
    return (item ? text(item.value, 512) : null) || text((row as any)[kind], 512) || null;
  };

  const images = rawMedia.filter((item) => item.type === 'image');
  const logoOffsetY = numeric((row as any).logo_offset_y);
  const logoZoom = numeric((row as any).logo_zoom);
  const rawLogoFit = text((row as any).logo_fit_mode, 16);
  const logoFitMode: 'cover' | 'contain' | undefined =
    rawLogoFit === 'contain' || rawLogoFit === 'cover' ? rawLogoFit : undefined;
  const coverOffsetY = numeric((row as any).cover_offset_y);
  const coverZoom = numeric((row as any).cover_zoom);
  const rawCoverFit = text((row as any).cover_fit_mode, 16);
  const coverFitMode: 'cover' | 'contain' | undefined =
    rawCoverFit === 'contain' || rawCoverFit === 'cover' ? rawCoverFit : undefined;
  const coverBackgroundColor = text((row as any).cover_background_color, 24) || undefined;
  const rawHeroCount = Number.parseInt(text((row as any).hero_image_count, 4) || '', 10);
  const heroImageCount = Number.isFinite(rawHeroCount) ? Math.min(4, Math.max(1, rawHeroCount)) : 1;

  const baseCover = images[0] ?? null;
  const cover: PublicMediaAsset | null = baseCover
    ? {
        ...baseCover,
        objectPosition:
          coverOffsetY !== null
            ? `center ${Math.max(0, Math.min(100, coverOffsetY))}%`
            : baseCover.objectPosition,
        zoom: coverZoom !== null ? Math.max(0.4, Math.min(3.0, coverZoom)) : baseCover.zoom,
        fitMode: coverFitMode ?? baseCover.fitMode,
        backgroundColor: coverBackgroundColor ?? baseCover.backgroundColor,
      }
    : null;
  // Apply maxPhotos entitlement limit to gallery
  const gallery = images.slice(1, maxPhotos + 1);
  const video = maxVideos > 0 ? rawMedia.find((item) => item.type === 'video') ?? null : null;

  const ownerName = responsible ? text(responsible.name, 180) : null;
  const communityVerified = responsible?.community_verified === true;

  // Benefits (sliced by entitlement)
  const benefitsList = canShowBenefits
    ? records(row.benefits)
        .map((item): PublicBusinessBenefit | null => {
          const title = text(item.title, 140);
          const description = text(item.description, 2000);
          if (!title || !description) return null;
          const rawDiscountPct = numeric(item.discount_percentage);
          return {
            id: text(item.id, 64) ?? undefined,
            title,
            description,
            benefitType: text(item.benefit_type, 40),
            discountPercentage: rawDiscountPct !== null && rawDiscountPct > 0 ? rawDiscountPct : null,
            discountAmount: numeric(item.discount_amount),
            discountCode: text(item.discount_code, 50),
            badgeText: text(item.badge_text, 40),
            redeemInstructions: text(item.redeem_instructions, 1000),
            validUntil: text(item.valid_until, 64),
            externalUrl: text(item.external_url, 1000),
          };
        })
        .filter((item): item is PublicBusinessBenefit => item !== null)
        .slice(0, maxBenefits)
    : [];

  // Services (sliced by entitlement)
  const servicesList = records(row.services)
    .map((item): PublicBusinessService | null => {
      const name = text(item.name, 120);
      if (!name) return null;
      return {
        id: text(item.id, 64) ?? undefined,
        name,
        // Descrições longas (HTML colado de editores) são truncadas, nunca descartadas por inteiro.
        description: typeof item.description === 'string' && item.description.trim() ? cleanRichTextHtml(item.description).slice(0, 30000) || null : null,
        iconName: text(item.icon_name, 50),
        ...(item.action_url && { actionUrl: serviceActionUrl(item.action_url) }),
        priceInfo: text(item.price_info, 80),
        imageUrl: text(item.image_url, 1000),
      };
    })
    .filter((item): item is PublicBusinessService => item !== null)
    .slice(0, maxServices);

  // Certificações de mercado (ISO etc.): exclusivas do Plano Acácia, no máximo MAX_BUSINESS_CERTIFICATIONS.
  const certificationsList: Array<{ id: string; url: string; zoom_percent?: number }> =
    hasEffectiveAccess && planAllowsCertifications(row.effective_plan_code || (row as any).plan_code)
      ? records(row.certifications)
          .map((item) => {
            const url = text(item.image_url ?? item.url, 1000);
            return url ? { id: text(item.id, 64) || url, url, zoom_percent: normalizeCertificationZoom(item.zoom_percent) } : null;
          })
          .filter((item): item is { id: string; url: string; zoom_percent: number } => item !== null)
          .slice(0, MAX_BUSINESS_CERTIFICATIONS)
      : [];

  // Events (sliced by entitlement)
  const eventsList = canShowEvents
    ? records(row.events)
        .map((item): PublicBusinessEvent | null => {
          const title = text(item.title, 140);
          if (!title) return null;
          return {
            id: text(item.id, 64) ?? `evt-${Math.random()}`,
            title,
            description: text(item.description, 2000),
            startDate: text(item.start_date ?? item.starts_at, 64),
            endDate: text(item.end_date ?? item.ends_at, 64),
            location: text(item.location ?? item.location_name ?? item.address, 180),
            imageUrl: text(item.image_url ?? item.cover_image_url, 1000),
            externalUrl: text(item.external_url ?? item.external_ticket_url, 1000),
          };
        })
        .filter((item): item is PublicBusinessEvent => item !== null)
        .slice(0, maxEvents)
    : [];

  // Posts (sliced by entitlement)
  const postsList = canShowPosts
    ? records(row.posts)
        .map((item): PublicBusinessPost | null => {
          const title = text(item.title, 140);
          if (!title) return null;
          return {
            id: text(item.id, 64) ?? `post-${Math.random()}`,
            title,
            content: text(item.content, 4000),
            summary: text(item.summary, 500),
            publishedAt: text(item.published_at ?? item.created_at, 64),
            imageUrl: text(item.image_url ?? item.cover_image_url, 1000),
          };
        })
        .filter((item): item is PublicBusinessPost => item !== null)
        .slice(0, maxPosts)
    : [];

  return {
    plan: {
      commercialPlan,
      template,
      sectionOrder,
    },
    entitlements: {
      maxPhotos,
      maxServices,
      maxEvents,
      maxPosts,
      maxBenefits,
      maxVideos,
      canShowBenefits,
      canShowEvents,
      canShowPosts,
      canShowWebsite,
      canShowSocialLinks,
    },
    recognition: {
      verified,
      founder,
      pedraFundamental,
      colunaDeHonra,
      goldPlanBadge: (row.effective_plan_code || (row as any).plan_code || '').toLowerCase() === 'ouro',
      catalog: recognitionsCatalog || (row as any).recognitionsCatalog,
    },
    identity: {
      id: text((row as DetailRow & { business_id?: string }).business_id, 64) || '',
      slug: row.business_slug,
      name: row.business_name,
      shortDescription: text((row as any).short_description, 160) || null,
      category: row.primary_category_name,
      description: row.description,
      logo: (() => {
        const asset = publicAsset(row.logo_url, `Logotipo de ${row.business_name}`);
        if (!asset) return null;
        const bg = text((row as any).logo_background_color || (row as any).logo_bg_color, 24) || undefined;
        return {
          ...asset,
          backgroundColor: bg,
          zoom: logoZoom !== null ? Math.max(0.4, Math.min(3.0, logoZoom)) : undefined,
          objectPosition: logoOffsetY !== null ? `center ${Math.max(0, Math.min(100, logoOffsetY))}%` : undefined,
          fitMode: logoFitMode,
        };
      })(),
      logoBgColor: text((row as any).logo_background_color || (row as any).logo_bg_color, 24) || null,
    },
    authority: {
      effectivePlan: hasEffectiveAccess ? plan(row.effective_plan_code) : null,
      isVerified: verified,
      isFounder: founder,
      communityVerified,
      isPedraFundamental: pedraFundamental,
      isColunaDeHonra: colunaDeHonra,
    },
    media: { cover, gallery, video, heroImageCount },
    owner: (ownerName || commercialPlan === 'ouro' || (responsible && responsible.name) || row.business_name) ? {
      name: text(responsible?.name, 180) || ownerName || text((row as any).owner_name, 180) || row.business_name || 'Anunciante Titular',
      businessRole: resolveResponsibleRole({
        businessRole: text(responsible?.business_role, 120) || text((row as any).owner_role, 120),
        communityLabel: text(responsible?.community_label, 80) || text((row as any).community_label, 80),
        category: row.primary_category_name || (row as any).category,
        eligibilityType: text(responsible?.eligibility_type, 40) || text((row as any).eligibility_type, 40),
        familyRelationship: text(responsible?.family_relationship, 80) || text((row as any).family_relationship, 80),
      }),
      organization: text(responsible?.organization, 180)
        || text((row as any).organization, 180)
        || text((row as any).lodge_name, 180)
        || text((row as any).masonic_lodge, 180)
        || null,
      communityLabel: resolveTreatmentLabel({
        communityLabel: text(responsible?.community_label, 80) || text((row as any).community_label, 80),
        eligibilityType: text(responsible?.eligibility_type, 40) || text((row as any).eligibility_type, 40),
        familyRelationship: text(responsible?.family_relationship, 80) || text((row as any).family_relationship, 80),
      }),
      whatsapp: text(responsible?.whatsapp, 32),
      avatar: publicAsset(
        text(responsible?.avatar_url, 2048) || text((row as any).avatar_url, 2048) || text((row as any).owner_avatar_url, 2048),
        `Foto do responsável`
      ),
      referenceMasonName: text(responsible?.reference_mason_name, 180) || text((row as any).reference_mason_name, 180) || null,
      familyRelationship: text(responsible?.family_relationship, 80) || text((row as any).family_relationship, 80) || null,
      eligibilityType: text(responsible?.eligibility_type, 40) || text((row as any).eligibility_type, 40) || null,
      isMasonicVerified: Boolean(responsible?.is_masonic_verified ?? (row as any).is_masonic_verified ?? verified),

      endorsedByCount: typeof (row as any).recommendations_count === 'number'
        ? (row as any).recommendations_count
        : typeof (row as any).endorsement_count === 'number'
          ? (row as any).endorsement_count
          : 0,
      endorserAvatars: Array.isArray((row as any).endorser_avatars) ? (row as any).endorser_avatars : [],
    } : null,

    contacts: {
      phone: contact('phone'),
      whatsapp: contact('whatsapp') ?? contact('phone'),
      email: contact('email'),
      instagram: canShowSocialLinks ? contact('instagram') : null,
      facebook: canShowSocialLinks ? contact('facebook') : null,
      linkedin: canShowSocialLinks ? contact('linkedin') : null,
      youtube: canShowSocialLinks ? contact('youtube') : null,
      website: canShowWebsite ? contact('website') : null,
    },
    location: (primaryLocation && hasPhysicalStreetAddress(primaryLocation) && addressOf(primaryLocation)) ? {
      address: addressOf(primaryLocation)!,
      city: text(primaryLocation.city, 120),
      state: text(primaryLocation.state, 8),
      latitude: numeric(primaryLocation.latitude),
      longitude: numeric(primaryLocation.longitude),
      coordinatesTrusted: String((row as any).location_precision ?? '') === 'manual',
      mapImage: null,
    } : null,
    hours: records(row.business_hours).map((item) => ({
      dayOfWeek: numeric(item.day_of_week) ?? 0,
      openTime: text(item.open_time, 16),
      closeTime: text(item.close_time, 16),
      isClosed: item.is_closed === true,
    })),
    services: servicesList,
    certifications: certificationsList,
    benefit: benefitsList[0] ?? null,
    benefits: benefitsList,
    events: eventsList,
    posts: postsList,
    reviews: {
      average: row.rating_average,
      count: row.rating_count,
      items: (reviewRows as PublicReviewRow[]).map((review) => ({
        id: review.review_public_id,
        rating: review.rating,
        comment: review.comment,
        publishedAt: review.published_at,
        authorName: review.is_anonymous ? 'Anônimo' : text(review.author_name, 120) || 'Membro da Comunidade',
        authorAvatar: review.is_anonymous
          ? null
          : publicAsset(text(review.author_avatar_url, 2048), `Foto de ${text(review.author_name, 120) || 'membro'}`),
      })),
    },
    metrics: {
      views: typeof (row as any).views_count === 'number'
        ? (row as any).views_count
        : typeof (row as any).views === 'number'
          ? (row as any).views
          : null,
      openingStatus: null,
    },
    publicationStatus: text((row as any).publication_status, 32) || 'published',
  };
}

