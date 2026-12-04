export const APP_OFFICIAL_LINKS = {
  canonicalPath: '/app',
  androidUrl: 'https://play.google.com/store/apps/details?id=com.conexaomaconica.app',
  androidPackageId: 'com.conexaomaconica.app',
  iosUrl: 'https://apps.apple.com/br/app/id6838104715',
  iosAppId: '6838104715',
  webGuidePath: '/guia',
} as const;

export const APP_CONFIRMED_FEATURES = [
  {
    key: 'guide',
    title: 'Guia de empresas e profissionais',
    description:
      'Encontre empresas, prestadores de serviço e profissionais da família maçônica por cidade e categoria.',
  },
  {
    key: 'benefits',
    title: 'Benefícios e vantagens',
    description:
      'Acesse condições especiais e benefícios exclusivos oferecidos pelos parceiros cadastrados na rede.',
  },
  {
    key: 'lodges',
    title: 'Lojas maçônicas',
    description:
      'Consulte informações institucionais, localização e diretórios das Oficinas participantes.',
  },
  {
    key: 'events',
    title: 'Eventos',
    description:
      'Acompanhe encontros, palestras e agendas divulgadas na plataforma em tempo real.',
  },
  {
    key: 'connections',
    title: 'Mural de Conexões',
    description:
      'Veja registros reais de recomendações, parcerias e experiências compartilhadas entre irmãos e empresas.',
  },
  {
    key: 'notifications',
    title: 'Notificações e novidades',
    description:
      'Receba avisos importantes sobre atualizações, oportunidades e novidades da Conexão Maçônica.',
  },
] as const;

export type DevicePlatformHint = 'android' | 'ios' | 'other';

export function detectDevicePlatformFromUserAgent(ua: string): DevicePlatformHint {
  const lower = (ua || '').toLowerCase();
  if (/android/.test(lower)) return 'android';
  if (/iphone|ipad|ipod/.test(lower)) return 'ios';
  return 'other';
}

const ALLOWED_UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;

export function extractAllowedUtmParams(
  search: string | URLSearchParams | null | undefined,
): Record<string, string> {
  if (!search) return {};
  const sp = typeof search === 'string' ? new URLSearchParams(search) : search;
  const out: Record<string, string> = {};
  for (const key of ALLOWED_UTM_KEYS) {
    const val = sp.get(key)?.trim();
    if (val) out[key] = val.slice(0, 120);
  }
  return out;
}

