import { APP_OFFICIAL_LINKS } from '@/lib/apps/app-download-config';

/**
 * Configuração centralizada e reaproveitável da página institucional de expansão regional (/expansao).
 * Projetada para suportar outros estados no futuro sem hardcode de região, textos ou links.
 */

export type AppStoreAvailability = 'available' | 'coming_soon' | 'unavailable' | 'hidden';

export interface AppChannelConfig {
  platform: 'web' | 'android' | 'ios';
  label: string;
  status: AppStoreAvailability;
  packageId?: string;
  url: string | null;
  qrTarget: string | null;
  fallbackMessage: string;
}

export interface ExpansionLaunchMediaItem {
  id: string;
  category: 'presentation' | 'speakers' | 'partners' | 'press';
  title: string;
  caption: string;
  src: string | null;
  isPlaceholder: boolean;
}

export interface ExpansionPartnerFixture {
  id: string;
  name: string;
  city: string;
  category: string;
  slug: string;
  logoUrl?: string | null;
  logoBackgroundColor?: string | null;
  shortDescription?: string | null;
  isDemoFixture: boolean;
}

export interface ExpansionPlanPreview {
  tier: 'bronze' | 'prata' | 'ouro';
  name: string;
  tagline: string;
  sealSrc: string;
  sealAlt: string;
  highlighted?: boolean;
  summary: string;
  annualPriceCents?: number;
  pixPriceCents?: number;
  installmentValueCents?: number;
  installmentsMax?: number;
}

export interface ExpansionRegionConfig {
  slug: string;
  stateCode: string;
  stateName: string;
  kicker: string;
  initiativeName: string;
  originCity: string;
  originCoords: { x: number; y: number };
  conceptualPoles: Array<{ id: string; label: string; x: number; y: number }>;
  slogan: string;
  signature: string;
  launchDateLabel: string;
  launchLocation: string;
  instagramHandle: string;
  instagramUrl: string;
  officialWhatsappUrl: string | null;
  officialPdfUrl: string | null;
  heroVideoUrl: string | null;
  conceptualMapImageUrl?: string | null;
  apps: {
    web: AppChannelConfig;
    android: AppChannelConfig;
    ios: AppChannelConfig;
  };
  sectionsVisibility: {
    hero: boolean;
    purpose: boolean;
    platform: boolean;
    launch: boolean;
    apps: boolean;
    partners: boolean;
    plans: boolean;
    lodgeInvitation: boolean;
    regionalMap: boolean;
    interestForm: boolean;
    faq: boolean;
    closing: boolean;
  };
}

export function isExpansionLandingEnabled(): boolean {
  const raw = process.env.EXPANSION_LANDING_ENABLED?.trim().toLowerCase();
  if (raw === 'false') return false;
  return true;
}

export function isExpansionDemoEnvironment(): boolean {
  if (process.env.VERCEL_ENV === 'production') {
    return false;
  }
  return process.env.NODE_ENV !== 'production' || process.env.VERCEL_ENV === 'preview';
}

export interface ExpansionEditorialOverrides {
  heroVideoUrl?: string | null;
  conceptualMapImageUrl?: string | null;
  officialPdfUrl?: string | null;
}

export function resolveExpansionRuntimeConfig(
  baseConfig: ExpansionRegionConfig = EXPANSION_BAHIA_CONFIG,
  overrides?: ExpansionEditorialOverrides | null,
): ExpansionRegionConfig {
  const androidUrl = process.env.EXPANSION_ANDROID_APP_URL?.trim() || baseConfig.apps.android.url;
  const iosUrl = process.env.EXPANSION_IOS_APP_URL?.trim() || baseConfig.apps.ios.url;
  const officialPdfUrl =
    overrides?.officialPdfUrl !== undefined
      ? overrides.officialPdfUrl
      : process.env.EXPANSION_OFFICIAL_PDF_URL?.trim() || baseConfig.officialPdfUrl;
  const heroVideoUrl =
    overrides?.heroVideoUrl !== undefined
      ? overrides.heroVideoUrl
      : process.env.EXPANSION_HERO_VIDEO_URL?.trim() || baseConfig.heroVideoUrl;
  const conceptualMapImageUrl =
    overrides?.conceptualMapImageUrl !== undefined
      ? overrides.conceptualMapImageUrl
      : baseConfig.conceptualMapImageUrl ?? null;
  const officialWhatsappUrl =
    process.env.EXPANSION_WHATSAPP_URL?.trim() || baseConfig.officialWhatsappUrl;

  return {
    ...baseConfig,
    officialPdfUrl,
    heroVideoUrl,
    conceptualMapImageUrl,
    officialWhatsappUrl,
    apps: {
      ...baseConfig.apps,
      android: {
        ...baseConfig.apps.android,
        url: androidUrl,
        qrTarget: androidUrl || baseConfig.apps.android.qrTarget,
        status: androidUrl ? 'available' : baseConfig.apps.android.status,
      },
      ios: {
        ...baseConfig.apps.ios,
        url: iosUrl,
        qrTarget: iosUrl || baseConfig.apps.ios.qrTarget,
        status: iosUrl ? 'available' : baseConfig.apps.ios.status,
      },
    },
  };
}

export const EXPANSION_BAHIA_CONFIG: ExpansionRegionConfig = {
  slug: 'expansao-bahia',
  stateCode: 'BA',
  stateName: 'Bahia',
  kicker: 'CONEXÃO MAÇÔNICA | EXPANSÃO NACIONAL',
  initiativeName: 'Conexão Maçônica — Expansão Nacional',
  originCity: 'Feira de Santana — BA',
  // Coordenadas geográficas reais no sistema de projeção IBGE UF 29 (x = lon, y = -lat)
  originCoords: { x: -38.9663, y: 12.2664 },
  conceptualPoles: [
    { id: 'rm-salvador', label: 'Região Metropolitana', x: -38.5014, y: 12.9714 },
    { id: 'norte', label: 'Norte Baiano', x: -40.503, y: 9.4162 },
    { id: 'oeste', label: 'Oeste Baiano', x: -44.9968, y: 12.1483 },
    { id: 'sudoeste', label: 'Sudoeste Baiano', x: -40.8394, y: 14.8619 },
    { id: 'sul', label: 'Sul Baiano', x: -39.2775, y: 14.7916 },
    { id: 'extremo-sul', label: 'Extremo Sul', x: -39.7422, y: 17.5356 },
  ],
  slogan: 'Tradição que une! Conexão que fortalece!',
  signature: 'Novas cidades. Novas conexões. O mesmo propósito.',
  launchDateLabel: '24 DE NOVEMBRO DE 2026 | FEIRA DE SANTANA — BA',
  launchLocation: 'Centro de Convenções de Feira de Santana',
  instagramHandle: '@conexaomaconica',
  instagramUrl: 'https://www.instagram.com/conexaomaconica',
  officialWhatsappUrl: process.env.NEXT_PUBLIC_EXPANSION_WHATSAPP_URL || null,
  officialPdfUrl: process.env.NEXT_PUBLIC_EXPANSION_PDF_URL || null,
  heroVideoUrl: process.env.NEXT_PUBLIC_EXPANSION_LAUNCH_VIDEO_URL || null,
  conceptualMapImageUrl: null,
  apps: {
    web: {
      platform: 'web',
      label: 'Plataforma Web',
      status: 'available',
      url: '/guia',
      qrTarget: 'https://www.conexaomaconica.com.br/guia',
      fallbackMessage: 'Acesso imediato pelo navegador em qualquer dispositivo.',
    },
    android: {
      platform: 'android',
      label: 'Android (Google Play)',
      status: 'available',
      packageId: APP_OFFICIAL_LINKS.androidPackageId,
      url: process.env.NEXT_PUBLIC_ANDROID_APP_URL || APP_OFFICIAL_LINKS.androidUrl,
      qrTarget: process.env.NEXT_PUBLIC_ANDROID_APP_URL || APP_OFFICIAL_LINKS.androidUrl,
      fallbackMessage: 'Disponível gratuitamente na Google Play Store para dispositivos Android.',
    },
    ios: {
      platform: 'ios',
      label: 'iOS (App Store)',
      status: 'available',
      url: process.env.NEXT_PUBLIC_IOS_APP_URL || APP_OFFICIAL_LINKS.iosUrl,
      qrTarget: process.env.NEXT_PUBLIC_IOS_APP_URL || APP_OFFICIAL_LINKS.iosUrl,
      fallbackMessage: 'Disponível gratuitamente na App Store para iPhone e iPad.',
    },
  },
  sectionsVisibility: {
    hero: true,
    purpose: true,
    platform: true,
    launch: true,
    apps: true,
    partners: true,
    plans: true,
    lodgeInvitation: true,
    regionalMap: true,
    interestForm: true,
    faq: true,
    closing: true,
  },
};

export const EXPANSION_LAUNCH_MEDIA_FIXTURES: ExpansionLaunchMediaItem[] = [
  {
    id: 'launch-presentation',
    category: 'presentation',
    title: 'Apresentação oficial da plataforma',
    caption: 'Abertura institucional no Centro de Convenções de Feira de Santana (24/11/2026).',
    src: '/convite-lancamento-conexao.jpg',
    isPlaceholder: true,
  },
  {
    id: 'launch-speakers',
    category: 'speakers',
    title: 'Palestrantes: Dr. Alfredo Morais e Dr. Luccas Almeida',
    caption: 'Espaço reservado para fotografia oficial dos palestrantes do lançamento.',
    src: null,
    isPlaceholder: true,
  },
  {
    id: 'launch-partners',
    category: 'partners',
    title: 'Parceiros e convidados',
    caption: 'Espaço reservado para registros oficiais com irmãos, empresários e convidados.',
    src: null,
    isPlaceholder: true,
  },
  {
    id: 'launch-press',
    category: 'press',
    title: 'Imprensa e Rádio Nordeste FM',
    caption: 'Espaço reservado para entrevistas e matérias autorizadas do lançamento.',
    src: null,
    isPlaceholder: true,
  },
];

export const EXPANSION_DEMO_PARTNERS: ExpansionPartnerFixture[] = [
  {
    id: 'demo-1',
    name: 'Empresa Parceira Demonstrativa 01',
    city: 'Feira de Santana — BA',
    category: 'Advocacia & Consultoria',
    slug: 'guia',
    isDemoFixture: true,
  },
  {
    id: 'demo-2',
    name: 'Empresa Parceira Demonstrativa 02',
    city: 'Salvador — BA',
    category: 'Saúde & Bem-estar',
    slug: 'guia',
    isDemoFixture: true,
  },
  {
    id: 'demo-3',
    name: 'Empresa Parceira Demonstrativa 03',
    city: 'Vitória da Conquista — BA',
    category: 'Engenharia & Arquitetura',
    slug: 'guia',
    isDemoFixture: true,
  },
  {
    id: 'demo-4',
    name: 'Empresa Parceira Demonstrativa 04',
    city: 'Lauro de Freitas — BA',
    category: 'Tecnologia & Serviços',
    slug: 'guia',
    isDemoFixture: true,
  },
];

export const EXPANSION_PLANS_PREVIEW: ExpansionPlanPreview[] = [
  {
    tier: 'bronze',
    name: 'Plano Esquadro',
    tagline: 'Presença essencial no Guia oficial para começar com credibilidade.',
    sealSrc: '/selos/plano-esquadro.webp',
    sealAlt: 'Selo Oficial Plano Esquadro',
    summary: 'Plano anual conforme condições vigentes.',
  },
  {
    tier: 'ouro',
    name: 'Plano Acácia',
    tagline: 'Visibilidade máxima, recursos completos e destaque institucional.',
    sealSrc: '/selos/plano-acacia.webp',
    sealAlt: 'Selo Oficial Plano Acácia',
    highlighted: true,
    summary: 'Plano anual conforme condições vigentes.',
  },
  {
    tier: 'prata',
    name: 'Plano Compasso',
    tagline: 'Equilíbrio ideal para ampliar conexões, serviços e benefícios.',
    sealSrc: '/selos/plano-compasso.webp',
    sealAlt: 'Selo Oficial Plano Compasso',
    summary: 'Plano anual conforme condições vigentes.',
  },
];

