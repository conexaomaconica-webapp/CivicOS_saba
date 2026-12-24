import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { requestsVehiclePlate, VehiclePlateProposal } from '@saas/ui/vehicle-plate-proposal';
import { Button } from '@saas/ui';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode, type TouchEvent } from 'react';
import 'leaflet/dist/leaflet.css';
import { fetchCitiesByUf } from './br-cities';
import { resolveMobileBannerAction } from './banner-navigation';
import {
  buildMobileCitiesByState,
  filterMobileLocations,
  MOBILE_BRAZIL_STATES,
} from './location-selector';
import { LaunchExperience } from './LaunchExperience';
import { MobileEventDetailScreen } from './MobileEventDetailScreen';
import { MobileMemberPortalScreen, type MemberPortalTab } from './MobileMemberPortalScreen';
import {
  clearMobileFavoritesRemote,
  deleteMobileMemberAccountRemote,
  fetchMobileMemberOverview,
  loginMobileMember,
  readStoredMobileSession,
  refreshMobileMemberSession,
  registerMobileMember,
  requestMobilePasswordReset,
  syncMobileFavoritesRemote,
  toggleMobileFavoriteRemote,
  writeStoredMobileSession,
  writeStoredMobileUser,
  type MobileAuthSessionTokens,
  type MobileMemberUser,
} from './mobile-member-client';
import {
  clearBiometricAuthState,
  enableBiometricAuth,
  getBiometricAvailability,
  hasBiometricProtectedSession,
  markBiometricPromptDeclined,
  readBiometricMeta,
  unlockSessionWithBiometry,
  type BiometricAvailability,
} from './biometric-auth';
import {
  type MobileBenefitItem,
  type MobileBenefitRedemption,
  loadRedeemedBenefits,
  getRedeemedBenefit,
  redeemBenefit,
  downloadBenefitVoucher,
  formatVoucherExpiration,
  formatBenefitBadgeLabel,
} from './benefit-redemption';
import {
  createMobileGuideService,
  isSafeImageCoverUrl,
  type MobileBusinessBenefit,
  type MobileBusinessDetail,
  type MobileConnectionFeedItem,
  type MobileEventItem,
  type MobileGuideBanner,
  type MobileGuideHomeData,
  pickMainCategories,
  type MobileGuideSponsoredBusiness,
  type MobileInstitutionalRecognition,
  type MobileLodgeCardData,
  type MobileLodgeDetail,
} from './guide-data';
import { visibleHomeSections, type HomeSectionId } from './home-sections';
import { claimColdLaunch } from './launch-session';
import { trackMobileEvent, resetMobileCycleId, createFreshMobileCycleId } from './mobile-analytics';
import { routeFromHash, routeHref, routeLabels, routes, type Route } from './navigation';
import { setupPushNotifications, sendTokenToSupabase } from './push-service';
import { executeAccountDeletion, purgeLocalAccountState } from './account-lifecycle';
import { setupDeepLinkListeners } from './deep-links';
import {
  REPORT_REASON_OPTIONS,
  UGC_ABUSE_CONTACT_EMAIL,
  UGC_TERMS_URL,
  blockMuralAuthor,
  buildConnectionAuthorKey,
  clearLocalModerationBlocks,
  filterModeratedConnections,
  getBlockedAuthorKeys,
  getReportedConnectionIds,
  hasAcceptedUgcTerms,
  setAcceptedUgcTerms,
  submitConnectionModerationReport,
  type ConnectionReportReason,
} from './ugc-moderation';
import { parseInstitutionalVideoUrl } from './video-player';

const launchOnThisBoot = claimColdLaunch(window.matchMedia('(prefers-reduced-motion: reduce)').matches);

function NavIcon({ route }: { route: Route }) {
  const paths: Record<Route, ReactNode> = {
    inicio: <><path d="m3 11 9-8 9 8" /><path d="M5 10v10h14V10" /><path d="M9 20v-6h6v6" /></>,
    beneficios: <><path d="M20.8 12.6 12.6 20.8a2 2 0 0 1-2.8 0L3.2 14.2a2 2 0 0 1 0-2.8L11.4 3.2A2 2 0 0 1 12.8 2H20a2 2 0 0 1 2 2v7.2a2 2 0 0 1-1.2 1.4Z" /><circle cx="17" cy="7" r="1" /><path d="m8.5 13 2 2 4.5-5" /></>,
    empresas: <><path d="M4 21V5a2 2 0 0 1 2-2h8v18" /><path d="M14 9h4a2 2 0 0 1 2 2v10" /><path d="M8 7h2M8 11h2M8 15h2M17 13h1M17 17h1M2 21h20" /></>,
    lojas: <><path d="M6.5 20 12 4l5.5 16M9 13h6" /><path d="m5 10 7 10 7-10M8 14h8" /><circle cx="12" cy="10" r="1" /></>,
    mais: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  };
  return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[route]}</svg>;
}

function FeatureIcon({ name }: { name: 'search' | 'companies' | 'benefits' | 'events' | 'connections' | 'map' | 'lodges' | 'highlight' | 'category' }) {
  const paths: Record<typeof name, ReactNode> = {
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    companies: <><path d="M4 21V5h10v16M14 9h6v12M8 9h2M8 13h2M8 17h2M17 13h1M17 17h1M2 21h20" /></>,
    benefits: <><path d="M20 12v9H4v-9M2 7h20v5H2zM12 7v14M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7ZM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7Z" /></>,
    events: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01" /></>,
    connections: <><circle cx="6" cy="12" r="3" /><circle cx="18" cy="6" r="3" /><circle cx="18" cy="18" r="3" /><path d="m8.7 10.6 6.6-3.2M8.7 13.4l6.6 3.2" /></>,
    map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" /></>,
    lodges: <><path d="M6.5 20 12 4l5.5 16M9 13h6" /><path d="m5 10 7 10 7-10M8 14h8" /><circle cx="12" cy="10" r="1" /></>,
    highlight: <><path d="m12 3 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z" /></>,
    category: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function CategoryIcon({ slug, name }: { slug: string; name?: string }) {
  const s = slug.toLowerCase();
  const n = (name || '').toLowerCase();
  if (s.includes('saud') || s.includes('psico') || s.includes('medic') || n.includes('saúd') || n.includes('psic')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        <path d="M12 9v6M9 12h6" />
      </svg>
    );
  }
  if (
    s.includes('otic') ||
    s.includes('ótic') ||
    s.includes('optic') ||
    s.includes('óptic') ||
    s.includes('vis') ||
    n.includes('ótic') ||
    n.includes('otic') ||
    n.includes('óptic') ||
    n.includes('optic')
  ) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="6" cy="14" r="4" />
        <circle cx="18" cy="14" r="4" />
        <path d="M10 14h4" />
        <path d="M2.5 12 5 7h14l2.5 5" />
      </svg>
    );
  }
  if (
    s.includes('seguran') ||
    n.includes('seguran') ||
    s.includes('vigil') ||
    n.includes('vigil') ||
    s.includes('terceiriz') ||
    n.includes('terceiriz')
  ) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (
    s.includes('alim') ||
    s.includes('gastro') ||
    s.includes('rest') ||
    s.includes('food') ||
    s.includes('bebid') ||
    n.includes('alim') ||
    n.includes('gastro') ||
    n.includes('bebid')
  ) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 2v6a3 3 0 0 1-3 3 3 3 0 0 1-3-3V2" />
        <path d="M15 11v11M5 2v20M2 2h6M2 5h6" />
      </svg>
    );
  }
  if (s.includes('tec') || s.includes('comand') || s.includes('soft') || n.includes('tec') || s.includes('infor') || n.includes('infor')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect width="20" height="14" x="2" y="3" rx="2" />
        <path d="M8 21h8M12 17v4" />
      </svg>
    );
  }
  if (s.includes('serv') || s.includes('prof') || n.includes('serv')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect width="20" height="14" x="2" y="7" rx="2" />
        <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
      </svg>
    );
  }
  if (s.includes('const') || s.includes('refor') || s.includes('eng') || n.includes('const')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9" />
        <path d="M17.64 15 22 10.64M20.91 3.26l-6.36 6.36" />
      </svg>
    );
  }
  if (s.includes('dir') || s.includes('advoc') || s.includes('jur') || n.includes('dir') || n.includes('advoc')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1ZM2 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1ZM7 21h10M12 3v18M3 7h18" />
      </svg>
    );
  }
  if (s.includes('auto') || s.includes('veic') || s.includes('car') || n.includes('auto')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
        <circle cx="7" cy="17" r="2" />
        <circle cx="17" cy="17" r="2" />
      </svg>
    );
  }
  if (s.includes('educ') || s.includes('curs') || s.includes('escola') || n.includes('educ')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
        <path d="M22 10v6M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
      </svg>
    );
  }
  if (s.includes('comerc') || s.includes('loja') || s.includes('varej') || n.includes('comerc') || n.includes('loja')) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4ZM3 6h18" />
        <path d="M16 10a4 4 0 0 1-8 0" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <rect x="14" y="14" width="7" height="7" rx="2" />
    </svg>
  );
}

const DEFAULT_CATEGORIES: Array<{ slug: string; name: string; business_count?: number }> = [
  { slug: 'alimentos-e-bebidas', name: 'Alimentos e Bebidas', business_count: 1 },
  { slug: 'optica-84b81899', name: 'Óptica', business_count: 1 },
  { slug: 'psicologo-ca21ef78', name: 'Psicólogo', business_count: 1 },
  { slug: 'seguranca-e-terceirizacao-31aec1e6', name: 'Segurança', business_count: 1 },
  { slug: 'saude', name: 'Saúde' },
  { slug: 'tecnologia', name: 'Tecnologia' },
  { slug: 'alimentacao', name: 'Gastronomia' },
  { slug: 'servicos', name: 'Serviços' },
  { slug: 'construcao', name: 'Construção' },
  { slug: 'direito', name: 'Direito' },
  { slug: 'automotivo', name: 'Automotivo' },
  { slug: 'educacao', name: 'Educação' },
  { slug: 'comercio', name: 'Comércio' },
];

function getMergedCategories(
  serverCategories?: Array<{ id?: string; name: string; slug: string; business_count?: number }>,
) {
  const list: Array<{ slug: string; name: string; business_count?: number }> = [];
  const seenSlugs = new Set<string>();

  const addCat = (cat: { slug: string; name: string; business_count?: number }) => {
    if (!cat.slug || seenSlugs.has(cat.slug)) return;
    seenSlugs.add(cat.slug);
    list.push({
      slug: cat.slug,
      name: cat.name,
      business_count: cat.business_count ?? 0,
    });
  };

  if (serverCategories && serverCategories.length > 0) {
    for (const c of serverCategories) {
      addCat(c);
    }
  }

  for (const def of DEFAULT_CATEGORIES) {
    addCat(def);
  }

  // Prioriza com máxima precedência as categorias que possuem empresas cadastradas
  return list.sort((a, b) => {
    const aCount = a.business_count ?? 0;
    const bCount = b.business_count ?? 0;
    if (aCount > 0 && bCount === 0) return -1;
    if (aCount === 0 && bCount > 0) return 1;
    if (aCount > 0 && bCount > 0) return bCount - aCount;
    return 0;
  });
}

function resolveSocialLink(
  raw: string | undefined | null,
  platform: 'instagram' | 'facebook' | 'linkedin' | 'youtube' | 'website'
): string {
  if (!raw) return '#';
  const val = raw.trim();
  if (!val) return '#';
  if (/^(javascript|data|file):/i.test(val)) return '#';

  if (platform === 'website') {
    return val.startsWith('http') ? val : `https://${val.replace(/^\/+/, '')}`;
  }

  const domainMap: Record<string, string> = {
    instagram: 'instagram.com',
    facebook: 'facebook.com',
    linkedin: 'linkedin.com',
    youtube: 'youtube.com',
  };
  const domain = domainMap[platform] || 'instagram.com';

  if (val.startsWith('http')) {
    if (platform !== 'youtube' && val.includes(`${domain}/@`)) {
      return val.replace(`${domain}/@`, `${domain}/`);
    }
    return val;
  }

  if (val.toLowerCase().includes(domain)) {
    let clean = val.replace(/^\/+/, '');
    if (!clean.startsWith('http')) clean = `https://${clean}`;
    if (platform !== 'youtube' && clean.includes(`${domain}/@`)) {
      clean = clean.replace(`${domain}/@`, `${domain}/`);
    }
    return clean;
  }

  const cleanHandle = val.replace(/^@+/, '').replace(/^\/+/, '');
  if (!cleanHandle) return '#';

  if (platform === 'youtube') {
    return `https://www.youtube.com/@${cleanHandle}`;
  }

  return `https://www.${domain}/${cleanHandle}`;
}

function hasPhysicalAddress(detail?: { address?: string | null; city?: string | null } | null): boolean {
  if (!detail || !detail.address) return false;
  const addr = detail.address.trim();
  if (addr.length < 3) return false;
  const forbidden = /^(online|atendimento online|100% online|sem endere[cç]o|n[aã]o informado|-|\.)$/i;
  if (forbidden.test(addr)) return false;

  const city = (detail.city || '').trim().toLowerCase();
  const cleanAddr = addr.toLowerCase();
  if (city && (cleanAddr === city || cleanAddr.startsWith(`${city},`) || cleanAddr.startsWith(`${city} -`))) {
    return false;
  }
  return true;
}

function useOnlineStatus() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  return online;
}

/**
 * Executa revalidação silenciosa ao retornar o aplicativo para o primeiro plano (WebView Android/iOS ou aba visível),
 * com janela de deduplicação para evitar disparos duplicados entre visibilitychange e appStateChange.
 */
function useForegroundResume(onResume: () => void, enabled = true) {
  const callbackRef = useRef(onResume);
  callbackRef.current = onResume;

  useEffect(() => {
    if (!enabled) return;
    let lastTriggerAt = 0;
    const trigger = () => {
      const now = Date.now();
      if (now - lastTriggerAt < 1500) return;
      lastTriggerAt = now;
      callbackRef.current();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') trigger();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let handle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) trigger();
      })
        .then((listener) => {
          handle = listener;
        })
        .catch(() => {});
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (handle) {
        void handle.remove().catch(() => {});
      }
    };
  }, [enabled]);
}

function normalizePlanCode(raw?: string | null): 'acacia' | 'compasso' | 'esquadro' {
  const p = (raw || '').toLowerCase().trim();
  if (p === 'acacia' || p === 'ouro' || p === 'ouro_founder' || p === 'gold') return 'acacia';
  if (p === 'compasso' || p === 'prata' || p === 'silver') return 'compasso';
  return 'esquadro';
}

function getPlanDisplayName(plan: 'acacia' | 'compasso' | 'esquadro'): string {
  switch (plan) {
    case 'acacia':
      return 'Acácia';
    case 'compasso':
      return 'Compasso';
    case 'esquadro':
      return 'Esquadro';
  }
}

function getCustomLogoBackground(bg?: string | null): string | undefined {
  const customBg = bg?.trim();
  if (!customBg) return undefined;
  const lower = customBg.toLowerCase();
  if (lower === '#ffffff' || lower === '#fff' || lower === 'white' || lower === 'rgb(255, 255, 255)') {
    return undefined;
  }
  return customBg;
}

function sanitizeRichTextHtml(html: string): string {
  if (!html) return '';
  let clean = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  clean = clean.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '');
  clean = clean.replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '');
  clean = clean.replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '');
  clean = clean.replace(/<applet\b[^<]*(?:(?!<\/applet>)<[^<]*)*<\/applet>/gi, '');
  clean = clean.replace(/\son\w+\s*=\s*(['"]).*?\1/gi, '');
  clean = clean.replace(/\son\w+\s*=\s*[^>\s]+/gi, '');
  clean = clean.replace(/href\s*=\s*(['"])\s*javascript:[^'"]*\1/gi, '');
  clean = clean.replace(/\s+data-(?:spread|pm-slice)\s*=\s*(['"]).*?\1/gi, '');
  clean = clean.replace(/style\s*=\s*(['"])(.*?)\1/gi, (_match, quote, styleContent) => {
    const alignMatch = String(styleContent).match(/text-align\s*:\s*(left|center|right|justify)/i);
    if (alignMatch?.[1]) {
      return `style=${quote}text-align: ${alignMatch[1].toLowerCase()};${quote}`;
    }
    return '';
  });
  return clean;
}

function formatPlainTopicsToHtml(text: string): string {
  if (!text) return '';
  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const lines = text.split('\n');
  let inList = false;
  let html = '';

  for (const line of lines) {
    const trimmed = line.trim();
    const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch && bulletMatch[1] !== undefined) {
      if (!inList) {
        html += '<ul>';
        inList = true;
      }
      html += `<li>${escapeHtml(bulletMatch[1])}</li>`;
    } else {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      if (trimmed) {
        html += `<p>${escapeHtml(trimmed)}</p>`;
      }
    }
  }
  if (inList) html += '</ul>';
  return html || `<p>${escapeHtml(text)}</p>`;
}

function MobileFormattedText({
  content,
  className = '',
}: {
  content?: string | null;
  className?: string;
}) {
  if (!content || !content.trim()) return null;
  const raw = content.trim();
  const isHtml = /<[a-z][\s\S]*>/i.test(raw);
  const processedHtml = isHtml ? sanitizeRichTextHtml(raw) : formatPlainTopicsToHtml(raw);
  return (
    <div
      className={`mobile-formatted-text ${className}`}
      dangerouslySetInnerHTML={{ __html: processedHtml }}
    />
  );
}

const PLAN_HORIZONTAL_SEALS: Record<'acacia' | 'compasso' | 'esquadro', string> = {
  acacia: 'https://rwvztwsjcjljphqttiws.supabase.co/storage/v1/object/public/business-assets/recognitions/seal-selo_ouro-horizontal-1793987260534.webp',
  compasso: 'https://rwvztwsjcjljphqttiws.supabase.co/storage/v1/object/public/business-assets/recognitions/seal-selo_prata-horizontal-1793987384874.webp',
  esquadro: 'https://rwvztwsjcjljphqttiws.supabase.co/storage/v1/object/public/business-assets/recognitions/seal-selo_bronze-horizontal-1793987326510.webp',
};

const PLAN_HORIZONTAL_FALLBACKS: Record<'acacia' | 'compasso' | 'esquadro', string> = {
  acacia: './selos/plano-ouro.svg',
  compasso: './selos/plano-prata.svg',
  esquadro: './selos/plano-bronze.svg',
};

const PLAN_FULL_SEALS: Record<'acacia' | 'compasso' | 'esquadro', string> = {
  acacia: 'https://rwvztwsjcjljphqttiws.supabase.co/storage/v1/object/public/business-assets/recognitions/seal-selo_ouro-seal-1790036030874.png',
  compasso: 'https://rwvztwsjcjljphqttiws.supabase.co/storage/v1/object/public/business-assets/recognitions/seal-selo_prata-seal-1790169619900.webp',
  esquadro: 'https://rwvztwsjcjljphqttiws.supabase.co/storage/v1/object/public/business-assets/recognitions/seal-selo_bronze-seal-1790169675772.webp',
};

const PLAN_FULL_FALLBACKS: Record<'acacia' | 'compasso' | 'esquadro', string> = {
  acacia: './selos/plano-acacia.webp',
  compasso: './selos/plano-compasso.webp',
  esquadro: './selos/plano-esquadro.webp',
};

const PEDRA_FUNDAMENTAL_HORIZONTAL_SEAL =
  'https://rwvztwsjcjljphqttiws.supabase.co/storage/v1/object/public/business-assets/recognitions/seal-pedra_fundamental-horizontal-1793987225095.webp';
const PEDRA_FUNDAMENTAL_HORIZONTAL_FALLBACK = './selos/pedra-fundamental.svg';

const PEDRA_FUNDAMENTAL_SEAL =
  'https://rwvztwsjcjljphqttiws.supabase.co/storage/v1/object/public/business-assets/recognitions/seal-pedra_fundamental-seal-1790036016665.png';
const PEDRA_FUNDAMENTAL_FULL_FALLBACK = './selos/selo-pedrafundamental.webp';

type MobileSealDialogInfo = {
  badgeLabel: string;
  title: string;
  description: string;
  imageUrl: string;
  fallbackUrl?: string;
};

function resolveRecognitionEntry(
  recognitions: MobileInstitutionalRecognition[] | undefined,
  key: 'pedra_fundamental' | 'selo_ouro' | 'selo_prata' | 'selo_bronze',
): MobileInstitutionalRecognition | undefined {
  return recognitions?.find((r) => r.key === key && r.is_active !== false);
}

function getPlanCatalogKey(plan: 'acacia' | 'compasso' | 'esquadro'): 'selo_ouro' | 'selo_prata' | 'selo_bronze' {
  if (plan === 'acacia') return 'selo_ouro';
  if (plan === 'compasso') return 'selo_prata';
  return 'selo_bronze';
}

function PlanSealBadge({
  plan,
  large = false,
}: {
  plan: 'acacia' | 'compasso' | 'esquadro';
  large?: boolean;
}) {
  const [imgError, setImgError] = useState(false);
  const sealSrc = PLAN_HORIZONTAL_SEALS[plan];
  const fallbackSrc = PLAN_HORIZONTAL_FALLBACKS[plan];
  const name = getPlanDisplayName(plan);

  if (!imgError && sealSrc) {
    return (
      <img
        src={sealSrc}
        alt={`Plano ${name}`}
        className={large ? 'plan-seal-img-lg' : 'plan-seal-img'}
        loading="lazy"
        onError={(e) => {
          const img = e.currentTarget;
          if (fallbackSrc && img.getAttribute('data-fb') !== '1') {
            img.setAttribute('data-fb', '1');
            img.src = fallbackSrc;
          } else {
            setImgError(true);
          }
        }}
      />
    );
  }

  return (
    <span className={`detail-plan-badge detail-plan-${plan}`}>
      {plan === 'acacia' ? '🌿 Acácia' : plan === 'compasso' ? '📐 Compasso' : '📐 Esquadro'}
    </span>
  );
}

function PedraFundamentalSealBadge({
  compact = false,
  sealOnly = false,
  onClick,
}: {
  compact?: boolean;
  sealOnly?: boolean;
  onClick?: () => void;
}) {
  const [imgError, setImgError] = useState(false);

  if (sealOnly) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="pedra-fundamental-seal-icon-only"
        title="Condecoração Especial Pedra Fundamental (Toque para ver detalhes)"
      >
        {!imgError ? (
          <img
            src={PEDRA_FUNDAMENTAL_SEAL}
            alt="Pedra Fundamental"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <span>🏛️</span>
        )}
      </button>
    );
  }

  return (
    <div
      className="pedra-fundamental-card-seal"
      title="Condecoração Especial para os 30 Primeiros Irmãos"
      onClick={onClick}
      style={{ cursor: onClick ? 'pointer' : 'default' }}
    >
      {!imgError ? (
        <img
          src={PEDRA_FUNDAMENTAL_SEAL}
          alt="Pedra Fundamental"
          className="pedra-seal-img"
          loading="lazy"
          onError={() => setImgError(true)}
        />
      ) : (
        <span style={{ fontSize: '1rem' }}>🏛️</span>
      )}
      <div className="pedra-seal-text">
        <span className="pedra-seal-title">Pedra Fundamental</span>
        {!compact && <span className="pedra-seal-sub">30 Primeiros Irmãos</span>}
      </div>
    </div>
  );
}

function LogoZoomModal({
  logoUrl, backgroundColor,
  businessName,
  onClose,
}: {
  logoUrl: string | null; backgroundColor?: string | null;
  businessName: string;
  onClose: () => void;
}) {
  if (!logoUrl) return null;

  return (
    <div
      className="logo-zoom-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Logomarca ${businessName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="logo-zoom-card" style={backgroundColor ? { backgroundColor } : undefined}>
        <button
          type="button"
          className="modal-close-btn"
          style={{ position: 'absolute', top: 12, right: 12 }}
          onClick={onClose}
          aria-label="Fechar"
        >
          ✕
        </button>
        <img src={logoUrl} alt={businessName} className="logo-zoom-img" />
        <h4 style={{ margin: '14px 0 2px', font: '750 1.05rem/1.2 Georgia, serif', color: backgroundColor && backgroundColor.toLowerCase() !== '#ffffff' && backgroundColor.toLowerCase() !== '#fff' ? '#f3eedd' : '#4b161b', textAlign: 'center' }}>
          {businessName}
        </h4>
        <span style={{ fontSize: '.72rem', color: backgroundColor && backgroundColor.toLowerCase() !== '#ffffff' && backgroundColor.toLowerCase() !== '#fff' ? '#c9a227' : '#8c671d', fontWeight: 700 }}>Logomarca Oficial</span>
      </div>
    </div>
  );
}

export function PhotoGalleryLightbox({
  photos,
  currentIndex,
  onClose,
  onChangeIndex,
}: {
  photos: Array<{ id: string; url: string; title: string | null }>;
  currentIndex: number | null;
  onClose: () => void;
  onChangeIndex: (index: number) => void;
}) {
  const touchStartRef = useRef<{ x: number; y: number; multiTouch: boolean } | null>(null);
  const didGestureRef = useRef(false);
  const isOpen = currentIndex !== null && Boolean(photos[currentIndex]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    let removed = false;
    let backHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('backButton', () => {
        onClose();
      }).then((handle) => {
        if (removed) {
          void handle.remove();
        } else {
          backHandle = handle;
        }
      });
    }

    return () => {
      removed = true;
      window.removeEventListener('keydown', handleKeyDown);
      if (backHandle) {
        void backHandle.remove();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen || currentIndex === null) return null;
  const currentPhoto = photos[currentIndex]!;

  const handlePrev = () => {
    onChangeIndex((currentIndex - 1 + photos.length) % photos.length);
  };

  const handleNext = () => {
    onChangeIndex((currentIndex + 1) % photos.length);
  };

  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const multiTouch = e.touches.length > 1;
    didGestureRef.current = multiTouch;
    touchStartRef.current = {
      x: e.touches[0]?.clientX ?? 0,
      y: e.touches[0]?.clientY ?? 0,
      multiTouch,
    };
  };

  const onTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (!touchStartRef.current) return;
    const endX = e.changedTouches[0]?.clientX ?? 0;
    const endY = e.changedTouches[0]?.clientY ?? 0;
    const diffX = endX - touchStartRef.current.x;
    const diffY = endY - touchStartRef.current.y;
    const wasMultiTouch = touchStartRef.current.multiTouch;
    touchStartRef.current = null;

    if (wasMultiTouch || Math.abs(diffX) > 10 || Math.abs(diffY) > 10) {
      didGestureRef.current = true;
    }

    if (!wasMultiTouch) {
      if (diffX > 45) {
        handlePrev();
      } else if (diffX < -45) {
        handleNext();
      }
    }
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (didGestureRef.current) {
      didGestureRef.current = false;
      return;
    }
    onClose();
  };

  return (
    <div
      className="gallery-lightbox-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Galeria de Fotos"
      onClick={handleBackdropClick}
    >
      <div className="gallery-lightbox-header" onClick={(e) => e.stopPropagation()}>
        <span>
          Foto {currentIndex + 1} de {photos.length}
        </span>
        <button
          type="button"
          className="modal-close-btn gallery-lightbox-close"
          onClick={onClose}
          aria-label="Fechar Galeria"
        >
          ✕
        </button>
      </div>

      <div
        className="gallery-lightbox-stage"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onClick={handleBackdropClick}
      >
        {photos.length > 1 && (
          <button
            type="button"
            className="gallery-nav-arrow left"
            onClick={(e) => {
              e.stopPropagation();
              handlePrev();
            }}
            aria-label="Foto anterior"
          >
            ‹
          </button>
        )}

        <img
          src={currentPhoto.url}
          alt={currentPhoto.title || `Foto ${currentIndex + 1}`}
          className="gallery-lightbox-img"
          onClick={(e) => e.stopPropagation()}
        />

        {photos.length > 1 && (
          <button
            type="button"
            className="gallery-nav-arrow right"
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
            aria-label="Próxima foto"
          >
            ›
          </button>
        )}
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        style={{ textAlign: 'center', color: '#f3eedd', fontSize: '.84rem', minHeight: 24 }}
      >
        {currentPhoto.title || 'Arraste para os lados para navegar pelas fotos'}
      </div>
    </div>
  );
}

const PEDRA_FUNDAMENTAL_ROUND_SEAL = './selos/pedra-fundamental-round.png';

function sortBusinessesByTier(list: MobileGuideSponsoredBusiness[]): MobileGuideSponsoredBusiness[] {
  const getScore = (b: MobileGuideSponsoredBusiness): number => {
    // 1º Pedra Fundamental
    if (b.is_pedra_fundamental) return 1;
    const plan = normalizePlanCode(b.plan_tier);
    // 2º Acácia
    if (plan === 'acacia') return 2;
    // 3º Compasso
    if (plan === 'compasso') return 3;
    // 4º Esquadro
    if (plan === 'esquadro') return 4;
    return 5;
  };
  return [...list].sort((a, b) => {
    const diff = getScore(a) - getScore(b);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

function HomeBannerCarousel({
  banners,
  onNavigate,
  onSelectBusiness,
  onSelectCategory,
  onSetSearch,
  onOpenEvents,
}: {
  banners: MobileGuideBanner[];
  onNavigate: () => void;
  onSelectBusiness?: (slug: string) => void;
  onSelectCategory?: (categorySlug: string) => void;
  onSetSearch?: (query: string) => void;
  onOpenEvents?: () => void;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [viewerBanner, setViewerBanner] = useState<{ title: string; imageUrl: string } | null>(null);
  const [viewerZoom, setViewerZoom] = useState(1);
  const [viewerCopied, setViewerCopied] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);

  useEffect(() => {
    if (banners.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % banners.length);
    }, 4500);
    return () => clearInterval(interval);
  }, [banners.length]);

  if (!banners.length) return null;

  const currentBanner = banners[currentIndex] ?? banners[0];
  if (!currentBanner) return null;
  const hasMobileArt = Boolean(currentBanner.image_mobile_url);
  const bannerImg = currentBanner.image_mobile_url || currentBanner.image_desktop_url;

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + banners.length) % banners.length);
  };
  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % banners.length);
  };

  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    didSwipeRef.current = false;
    touchStartRef.current = {
      x: e.touches[0]?.clientX ?? 0,
      y: e.touches[0]?.clientY ?? 0,
    };
  };

  const onTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (!touchStartRef.current) return;
    const diff = (e.changedTouches[0]?.clientX ?? 0) - touchStartRef.current.x;
    touchStartRef.current = null;
    if (diff > 40) {
      didSwipeRef.current = true;
      handlePrev();
    } else if (diff < -40) {
      didSwipeRef.current = true;
      handleNext();
    }
  };

  const handleBannerClick = () => {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }

    const action = resolveMobileBannerAction(currentBanner);
    if (action.kind === 'none') {
      return;
    }

    if (action.kind === 'image_modal') {
      setViewerZoom(1);
      setViewerBanner({
        title: action.title,
        imageUrl: action.imageUrl,
      });
      return;
    }

    if (action.kind === 'external_url') {
      window.open(action.url, '_blank');
      return;
    }

    if (action.kind === 'business') {
      if (onSelectBusiness) {
        onSelectBusiness(action.slug);
        return;
      }
      onNavigate();
      return;
    }

    if (action.kind === 'events') {
      if (onOpenEvents) {
        onOpenEvents();
        return;
      }
      onNavigate();
      return;
    }

    if (action.kind === 'route') {
      if (action.category && onSelectCategory) {
        onSelectCategory(action.category);
      }
      if (action.query && onSetSearch) {
        onSetSearch(action.query);
      }
      window.location.hash = routeHref(action.route);
      return;
    }

    onNavigate();
  };

  const handleShareViewer = async () => {
    if (!viewerBanner) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: viewerBanner.title, url: viewerBanner.imageUrl });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(viewerBanner.imageUrl);
        setViewerCopied(true);
        setTimeout(() => setViewerCopied(false), 2000);
      }
    } catch {
      // cancelado pelo usuário
    }
  };

  const isImageOnly =
    !currentBanner.subtitle?.trim() &&
    !currentBanner.cta_text?.trim();

  return (
    <div
      className="home-banner-carousel"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <article
        className={`home-banner-card ${hasMobileArt ? 'is-mobile-art' : 'is-desktop-art'}`}
        onClick={handleBannerClick}
        role="button"
        tabIndex={0}
      >
        {bannerImg && (
          <img
            src={bannerImg}
            alt={currentBanner.title || 'Destaque'}
            className={`home-banner-bg ${hasMobileArt ? 'object-cover' : 'object-contain'}`}
            loading="lazy"
            onError={(e) => {
              if (currentBanner.image_mobile_url && currentBanner.image_desktop_url && e.currentTarget.src !== currentBanner.image_desktop_url) {
                e.currentTarget.src = currentBanner.image_desktop_url;
              } else {
                e.currentTarget.style.display = 'none';
              }
            }}
          />
        )}
        {!isImageOnly && !bannerImg && (
          <div className="home-banner-text-box">
            <span className="home-banner-tag">{currentBanner.subtitle || 'Destaque'}</span>
            <h2 className="home-banner-heading">{currentBanner.title || 'Conexões que geram oportunidades'}</h2>
            <span className="home-banner-cta-btn">
              {currentBanner.cta_text || 'Conhecer empresas →'}
            </span>
          </div>
        )}
      </article>

      {banners.length > 1 && (
        <div className="home-banner-dots" aria-label="Navegação dos banners">
          {banners.map((b, idx) => (
            <button
              type="button"
              key={b.id || idx}
              className={`home-banner-dot ${idx === currentIndex ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setCurrentIndex(idx);
              }}
              aria-label={`Ir para banner ${idx + 1}`}
            />
          ))}
        </div>
      )}

      {viewerBanner && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={viewerBanner.title}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(12, 4, 6, 0.94)',
            display: 'flex',
            flexDirection: 'column',
            paddingTop: 'env(safe-area-inset-top, 12px)',
            paddingBottom: 'env(safe-area-inset-bottom, 12px)',
          }}
          onClick={() => setViewerBanner(null)}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              padding: '10px 14px',
              background: '#301015',
              color: '#F8F5EF',
              borderBottom: '1px solid rgba(201,162,39,0.35)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <strong style={{ fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {viewerBanner.title}
            </strong>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              <button
                type="button"
                aria-label="Diminuir zoom"
                onClick={() => setViewerZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                style={{ padding: '4px 8px', borderRadius: '6px', background: 'rgba(255,255,255,0.14)', color: '#fff', border: 0 }}
              >
                -
              </button>
              <span style={{ fontSize: '11px', minWidth: '36px', textAlign: 'center' }}>
                {Math.round(viewerZoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Aumentar zoom"
                onClick={() => setViewerZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                style={{ padding: '4px 8px', borderRadius: '6px', background: 'rgba(255,255,255,0.14)', color: '#fff', border: 0 }}
              >
                +
              </button>
              <button
                type="button"
                aria-label="Compartilhar"
                onClick={() => void handleShareViewer()}
                style={{ padding: '4px 8px', borderRadius: '6px', background: 'rgba(255,255,255,0.14)', color: '#fff', border: 0, fontSize: '11px' }}
              >
                {viewerCopied ? 'Copiado' : 'Compartilhar'}
              </button>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setViewerBanner(null)}
                style={{ padding: '4px 10px', borderRadius: '6px', background: '#C9A227', color: '#301015', fontWeight: 700, border: 0, fontSize: '12px' }}
              >
                Fechar
              </button>
            </div>
          </div>
          <div
            style={{
              flex: 1,
              overflow: 'auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '12px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={viewerBanner.imageUrl}
              alt={viewerBanner.title}
              style={{
                maxWidth: '100%',
                maxHeight: '85vh',
                objectFit: 'contain',
                transform: `scale(${viewerZoom})`,
                transformOrigin: 'center center',
                transition: 'transform 150ms ease',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function useMobileFavorites() {
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('cm_mobile_favorites');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const isFavorite = (slug: string) => favorites.includes(slug);

  const toggleFavorite = (slug: string) => {
    setFavorites((prev) => {
      const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug];
      try {
        localStorage.setItem('cm_mobile_favorites', JSON.stringify(next));
      } catch { }
      return next;
    });
  };

  const setFavoritesList = (slugs: string[]) => {
    const clean = Array.from(new Set(slugs.filter((s) => typeof s === 'string' && s.trim().length > 0)));
    setFavorites(clean);
    try {
      localStorage.setItem('cm_mobile_favorites', JSON.stringify(clean));
    } catch { }
  };

  const clearFavorites = () => {
    setFavorites([]);
    try {
      localStorage.setItem('cm_mobile_favorites', JSON.stringify([]));
    } catch { }
  };

  return { favorites, isFavorite, toggleFavorite, setFavoritesList, clearFavorites };
}

function ReferBusinessModal({
  businessName,
  businessSlug,
  onClose,
}: {
  businessName: string;
  businessSlug: string;
  onClose: () => void;
}) {
  const [referrerName, setReferrerName] = useState(() => {
    try {
      return localStorage.getItem('cm_mobile_referrer_name') || 'Ir. Membro';
    } catch {
      return 'Ir. Membro';
    }
  });
  const [copied, setCopied] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSaveName = (newName: string) => {
    setReferrerName(newName);
    try {
      localStorage.setItem('cm_mobile_referrer_name', newName);
    } catch { }
  };

  const cleanName = referrerName.trim() || 'Membro Conexão Maçônica';
  const referralUrl = `https://conexaomaconica.com.br/guia/${encodeURIComponent(businessSlug)}?ind=${encodeURIComponent(cleanName)}`;
  const whatsappMessage = `Olá! Recomendo conhecer a empresa ${businessName} na rede Conexão Maçônica. Indicação fraterna de ${cleanName}: ${referralUrl}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      const input = document.getElementById('refer-link-input') as HTMLInputElement | null;
      if (input) {
        input.select();
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2400);
      }
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title: `Indicação: ${businessName}`,
          text: `Recomendo a empresa ${businessName} na Conexão Maçônica. Indicado por ${cleanName}.`,
          url: referralUrl,
        });
      } catch { }
    } else {
      await handleCopy();
    }
  };

  return (
    <div
      className="refer-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Indicar esta empresa"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="refer-modal-card">
        <button
          type="button"
          className="modal-close-btn"
          style={{ position: 'absolute', top: 14, right: 14 }}
          onClick={onClose}
          aria-label="Fechar"
        >
          ✕
        </button>

        <div className="refer-header">
          <div className="refer-header-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="#c9a227" strokeWidth="2" width="24" height="24">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <div>
            <h3 className="refer-title">Indicar esta empresa</h3>
            <p className="refer-subtitle">{businessName}</p>
          </div>
        </div>

        <div className="refer-explanation-box">
          <h4 className="refer-explanation-title">
            <span>🤝</span> Como funciona a indicação fraterna:
          </h4>
          <p className="refer-explanation-text">
            Ao indicar <strong>{businessName}</strong>, você ajuda a fortalecer empresas qualificadas da comunidade maçônica.
            O link gerado identifica seu nome como quem realizou a recomendação, garantindo credibilidade, fraternidade e transparência.
          </p>
        </div>

        <div className="refer-sender-box">
          <div className="refer-sender-label-row">
            <span className="refer-sender-label">Registrado com o seu nome:</span>
            {!isEditingName ? (
              <button
                type="button"
                className="refer-edit-name-btn"
                onClick={() => setIsEditingName(true)}
              >
                Alterar nome
              </button>
            ) : (
              <button
                type="button"
                className="refer-edit-name-btn"
                onClick={() => setIsEditingName(false)}
              >
                Concluir
              </button>
            )}
          </div>
          {isEditingName ? (
            <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
              <input
                type="text"
                className="refer-name-input"
                value={referrerName}
                onChange={(e) => handleSaveName(e.target.value)}
                placeholder="Digite seu nome (Ex: Ir. Douglas Ramos)"
                autoFocus
              />
              <button
                type="button"
                className="refer-copy-btn"
                onClick={() => setIsEditingName(false)}
                style={{ padding: '8px 14px' }}
              >
                Salvar
              </button>
            </div>
          ) : (
            <div className="refer-sender-display">
              <span>👤</span>
              <strong>{cleanName}</strong>
            </div>
          )}
        </div>

        <div className="refer-link-container">
          <input
            id="refer-link-input"
            type="text"
            readOnly
            value={referralUrl}
            className="refer-link-input"
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.currentTarget.select()}
            aria-label="Link de indicação fraterna"
          />
          <button
            type="button"
            className={`refer-copy-btn ${copied ? 'copied' : ''}`}
            onClick={handleCopy}
            aria-label={copied ? 'Link copiado' : 'Copiar link'}
          >
            {copied ? '✓ Copiado!' : 'Copiar Link'}
          </button>
        </div>

        <div className="refer-actions-grid">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`}
            target="_blank"
            rel="noreferrer"
            className="refer-whatsapp-btn"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
              <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-1.15 4.2 4.293-1.126z" />
            </svg>
            <span>Compartilhar no WhatsApp</span>
          </a>

          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <button
              type="button"
              className="refer-native-share-btn"
              onClick={handleNativeShare}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="#4b161b" strokeWidth="2" width="18" height="18">
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
              </svg>
              <span>Mais opções de envio</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function MuralDeConexoesSection({
  onOpenShareExperience,
  onSelectBusiness,
  isAuthenticatedMember = false,
  onOpenMemberLogin,
}: {
  onOpenShareExperience: () => void;
  onSelectBusiness?: (slug: string) => void;
  isAuthenticatedMember?: boolean;
  onOpenMemberLogin?: () => void;
}) {
  const [rawFeedItems, setRawFeedItems] = useState<MobileConnectionFeedItem[]>([]);
  const [confirmedTotal, setConfirmedTotal] = useState<number>(0);
  const [likes, setLikes] = useState<Record<string, { count: number; liked: boolean }>>({});
  const [moderationVersion, setModerationVersion] = useState(0);
  const [reportingItem, setReportingItem] = useState<MobileConnectionFeedItem | null>(null);
  const [reportReason, setReportReason] = useState<ConnectionReportReason>('ofensivo');
  const [reportDetails, setReportDetails] = useState('');
  const [alsoBlockAuthor, setAlsoBlockAuthor] = useState(true);
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [moderationNotice, setModerationNotice] = useState<string | null>(null);
  const [enlargedPhoto, setEnlargedPhoto] = useState<{ src: string; alt: string } | null>(null);
  const [allConnectionsOpen, setAllConnectionsOpen] = useState(false);
  const [allRawFeedItems, setAllRawFeedItems] = useState<MobileConnectionFeedItem[]>([]);
  const [loadingAllConnections, setLoadingAllConnections] = useState(false);
  const guideServiceRef = useRef(createMobileGuideService());

  useEffect(() => {
    guideServiceRef.current
      .loadConnectionsFeed(6)
      .then((res) => {
        setRawFeedItems(res.items || []);
        setConfirmedTotal(res.confirmedTotal || 0);
        const initialLikes: Record<string, { count: number; liked: boolean }> = {};
        for (const item of res.items || []) {
          initialLikes[item.id] = { count: item.like_count ?? 0, liked: Boolean(item.liked_by_me) };
        }
        setLikes(initialLikes);
      })
      .catch(() => { });
  }, []);

  const feedItems = useMemo(
    () => filterModeratedConnections(rawFeedItems),
    [rawFeedItems, moderationVersion],
  );

  const hasHiddenModerationItems = useMemo(
    () => getReportedConnectionIds().length > 0 || getBlockedAuthorKeys().length > 0,
    [moderationVersion],
  );

  const toggleLike = (id: string) => {
    setLikes((prev) => {
      const current = prev[id] || { count: 0, liked: false };
      const nextLiked = !current.liked;
      return {
        ...prev,
        [id]: {
          count: nextLiked ? current.count + 1 : Math.max(0, current.count - 1),
          liked: nextLiked,
        },
      };
    });
  };

  const openReportDialog = (item: MobileConnectionFeedItem) => {
    setReportingItem(item);
    setReportReason('ofensivo');
    setReportDetails('');
    setAlsoBlockAuthor(true);
  };

  const handleConfirmReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!reportingItem) return;
    setReportSubmitting(true);
    try {
      const authorKey = buildConnectionAuthorKey(reportingItem);
      const res = await submitConnectionModerationReport({
        connectionId: reportingItem.id,
        reason: reportReason,
        details: reportDetails,
        blockAuthor: alsoBlockAuthor,
        authorKey,
      });
      setModerationVersion((v) => v + 1);
      setModerationNotice(res.message);
      setReportingItem(null);
    } finally {
      setReportSubmitting(false);
    }
  };

  const handleQuickBlockAuthor = async (item: MobileConnectionFeedItem) => {
    setReportSubmitting(true);
    try {
      const authorKey = buildConnectionAuthorKey(item);
      const res = await blockMuralAuthor({
        connectionId: item.id,
        authorKey,
      });
      setModerationVersion((v) => v + 1);
      setModerationNotice(res.message);
      setReportingItem(null);
    } finally {
      setReportSubmitting(false);
    }
  };

  const verbForType = (type: MobileConnectionFeedItem['connection_type']) => {
    if (type === 'servico') return 'contratou em';
    if (type === 'parceria') return 'firmou parceria com';
    if (type === 'visita') return 'visitou';
    return 'comprou em';
  };

  const openAllConnections = () => {
    setAllConnectionsOpen(true);
    setLoadingAllConnections(true);
    guideServiceRef.current
      .loadConnectionsFeed(50)
      .then((res) => {
        const items = res.items || [];
        setAllRawFeedItems(items);
        setLikes((prev) => {
          const next = { ...prev };
          for (const item of items) {
            if (!next[item.id]) {
              next[item.id] = { count: item.like_count ?? 0, liked: Boolean(item.liked_by_me) };
            }
          }
          return next;
        });
      })
      .catch(() => { })
      .finally(() => setLoadingAllConnections(false));
  };

  const allFeedItems = useMemo(
    () => filterModeratedConnections(allRawFeedItems),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allRawFeedItems, moderationVersion],
  );

  const renderFeedCard = (item: MobileConnectionFeedItem) => {
    const likeState = likes[item.id] || { count: item.like_count ?? 0, liked: false };
    return (
      <article key={item.id} className="mural-feed-card">
        {item.photo_url && (
          <button
            type="button"
            onClick={() =>
              setEnlargedPhoto({
                src: item.photo_url!,
                alt: `Registro de ${item.member_first_name} em ${item.business_name}`,
              })
            }
            aria-label={`Ampliar foto de ${item.member_first_name} em ${item.business_name}`}
            style={{
              position: 'relative',
              display: 'block',
              width: '100%',
              padding: 0,
              marginBottom: 10,
              border: '1px solid #eadfce',
              borderRadius: 12,
              overflow: 'hidden',
              background: '#f5f0e8',
              cursor: 'zoom-in',
            }}
          >
            <img
              src={item.photo_url}
              alt={`Registro de ${item.member_first_name} em ${item.business_name}`}
              style={{
                display: 'block',
                width: '100%',
                maxHeight: 220,
                objectFit: 'contain',
              }}
              loading="lazy"
            />
            <span
              style={{
                position: 'absolute',
                right: 8,
                bottom: 8,
                background: 'rgba(0, 0, 0, 0.65)',
                color: '#ffffff',
                fontSize: '0.7rem',
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: 999,
              }}
            >
              Ampliar
            </span>
          </button>
        )}

        <div className="mural-feed-card-header">
          <span className="mural-feed-member-info">
            <strong>{item.member_first_name}</strong> {verbForType(item.connection_type)}{' '}
            <a
              href="#/empresas"
              onClick={(e) => {
                e.preventDefault();
                setAllConnectionsOpen(false);
                if (onSelectBusiness) onSelectBusiness(item.business_slug);
              }}
            >
              {item.business_name}
            </a>
            {item.item_description && <span style={{ color: '#6b7280' }}> ({item.item_description})</span>}
          </span>
          <button
            type="button"
            className="mural-feed-more-btn"
            onClick={() => openReportDialog(item)}
            title="Denunciar conteúdo ou bloquear autor"
            aria-label={`Opções de moderação para publicação de ${item.member_first_name}`}
          >
            ⋯
          </button>
        </div>

        {item.message && (
          <div className="mural-feed-body">
            <p className="mural-feed-quote">&ldquo;{item.message}&rdquo;</p>
          </div>
        )}

        <div className="mural-feed-card-footer">
          <span className="mural-feed-verified-badge">
            <span>✓</span> Confirmado pela empresa
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="mural-feed-report-link-btn"
              onClick={() => openReportDialog(item)}
              title="Denunciar publicação ou bloquear autor"
            >
              Denunciar
            </button>
            <button
              type="button"
              className={'mural-feed-like-btn ' + (likeState.liked ? 'liked' : '')}
              onClick={() => toggleLike(item.id)}
              title={likeState.liked ? 'Descurtir' : 'Apoiar e curtir'}
            >
              <span>{likeState.liked ? '❤️' : '🤍'}</span>
              <span>{likeState.count}</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <section className="guide-section section-soft mural-section-wrapper" aria-labelledby="mural-title">
      <div className="mural-header-row">
        <div className="mural-header-title-block">
          <p className="eyebrow">Experiências reais da comunidade</p>
          <h2 id="mural-title">
            <svg viewBox="0 0 24 24" fill="none" stroke="#8c671d" strokeWidth="2.2" width="22" height="22" aria-hidden="true">
              <path d="m11 17 2 2a1 1 0 0 0 1.4 0l4.3-4.3a1 1 0 0 0 0-1.4l-2.6-2.6a1 1 0 0 0-1.4 0L13 12.4" />
              <path d="m13 7.6-2.3-2.3a1 1 0 0 0-1.4 0L5 9.6a1 1 0 0 0 0 1.4l2.6 2.6a1 1 0 0 0 1.4 0L11 11.6" />
              <path d="m18 11 3 3" />
              <path d="m3 13 3-3" />
            </svg>
            <span>Mural de Conexões</span>
          </h2>
          <p className="mural-header-subtitle">
            Conexões reais de quem comprou, contratou, fez parceria ou visitou empresas da plataforma. Cada registro é confirmado pela empresa.
          </p>
        </div>
        {confirmedTotal > 0 && (
          <span className="mural-confirmed-badge">
            <span>✓</span> {confirmedTotal} {confirmedTotal === 1 ? 'confirmada' : 'confirmadas'}
          </span>
        )}
      </div>

      {/* Card Principal em Destaque (Formato Web Fiel) */}
      <div className="mural-banner-card">
        <div className="mural-banner-badge">
          <span>✨</span> Compartilhe experiências com a comunidade
        </div>
        <h3 className="mural-banner-title">
          Visitou ou comprou em uma empresa da Conexão? Conte como foi sua experiência...
        </h3>
        <p className="mural-banner-desc">
          Conte como foi, marque a empresa e, se quiser, compartilhe uma foto. Seu registro valoriza quem atende bem, inspira novas conexões e fortalece a Conexão Maçônica.
        </p>

        {/* 3 Passos Explicativos do Formato Web */}
        <div className="mural-steps-list">
          <div className="mural-step-item">
            <div className="mural-step-icon-box">1</div>
            <div className="mural-step-content">
              <h4 className="mural-step-title">Escolha a empresa</h4>
              <p className="mural-step-desc">
                Busque pelo nome e selecione a empresa que você visitou, onde comprou, contratou um serviço ou realizou uma parceria.
              </p>
            </div>
          </div>

          <div className="mural-step-item">
            <div className="mural-step-icon-box">2</div>
            <div className="mural-step-content">
              <h4 className="mural-step-title">Conte sua experiência</h4>
              <p className="mural-step-desc">
                Escolha o tipo de atendimento, adicione seu relato e, se quiser, envie uma foto da experiência (foto e comentário são opcionais).
              </p>
            </div>
          </div>

          <div className="mural-step-item">
            <div className="mural-step-icon-box">3</div>
            <div className="mural-step-content">
              <h4 className="mural-step-title">Confirmação e publicação</h4>
              <p className="mural-step-desc">
                A empresa e a administração da plataforma precisam validar o atendimento antes de a publicação ser exibida publicamente.
              </p>
            </div>
          </div>
        </div>

        <div className="mural-cta-action-row">
          <button
            type="button"
            className="mural-share-cta-btn"
            onClick={onOpenShareExperience}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" width="18" height="18" aria-hidden="true">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            <span>Compartilhar minha experiência</span>
          </button>
          <p className="mural-cta-footer-note">
            É necessário estar logado como membro. Seu primeiro nome só será exibido após a confirmação da empresa.
          </p>
        </div>
      </div>

      {moderationNotice && (
        <div className="mural-moderation-feedback-bar" role="status">
          <span>🛡️ {moderationNotice}</span>
          <button
            type="button"
            className="mural-moderation-dismiss-btn"
            onClick={() => setModerationNotice(null)}
            aria-label="Fechar aviso de moderação"
          >
            ✕
          </button>
        </div>
      )}

      {/* Feed com registros confirmados pela comunidade */}
      {feedItems.length > 0 && (
        <>
          <div className="mural-feed-list" aria-label="Depoimentos recentes do Mural">
            {feedItems.map((item) => renderFeedCard(item))}
          </div>
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={openAllConnections}
              style={{
                width: '100%',
                padding: '11px 16px',
                borderRadius: 12,
                border: '1.5px solid #4b161b',
                background: '#fffdfa',
                color: '#4b161b',
                fontSize: '0.86rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Ver todas as conexões
            </button>
          </div>
        </>
      )}

      {hasHiddenModerationItems && (
        <div className="mural-moderation-footer-row">
          <span>Publicações denunciadas ou de autores bloqueados estão ocultas neste dispositivo.</span>
          <button
            type="button"
            className="mural-moderation-restore-btn"
            onClick={() => {
              clearLocalModerationBlocks();
              setModerationVersion((v) => v + 1);
              setModerationNotice('Filtros locais de bloqueio redefinidos.');
            }}
          >
            Restaurar ocultos
          </button>
        </div>
      )}

      {allConnectionsOpen && (
        <div
          className="experience-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Todas as conexões"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAllConnectionsOpen(false);
          }}
        >
          <div className="experience-modal-card" style={{ maxWidth: 460, maxHeight: '86vh', overflowY: 'auto' }}>
            <button
              type="button"
              className="modal-close-btn"
              style={{ position: 'absolute', top: 14, right: 14 }}
              onClick={() => setAllConnectionsOpen(false)}
              aria-label="Fechar todas as conexões"
            >
              ✕
            </button>
            <h3 style={{ margin: '0 0 4px', fontSize: '1.08rem', color: '#4b161b', fontFamily: 'Georgia, serif' }}>
              Mural de Conexões
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: '0.8rem', color: '#6b7280' }}>
              Todas as experiências confirmadas pela comunidade
            </p>
            {loadingAllConnections ? (
              <p style={{ textAlign: 'center', padding: '24px 0', color: '#6b7280', fontSize: '0.85rem' }}>
                Carregando conexões…
              </p>
            ) : allFeedItems.length === 0 ? (
              <p style={{ textAlign: 'center', padding: '24px 0', color: '#6b7280', fontSize: '0.85rem' }}>
                Nenhuma conexão publicada no momento.
              </p>
            ) : (
              <div className="mural-feed-list">
                {allFeedItems.map((item) => renderFeedCard(item))}
              </div>
            )}
          </div>
        </div>
      )}

      {enlargedPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={enlargedPhoto.alt}
          onClick={() => setEnlargedPhoto(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10050,
            background: 'rgba(0, 0, 0, 0.88)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <button
            type="button"
            onClick={() => setEnlargedPhoto(null)}
            aria-label="Fechar foto ampliada"
            style={{
              position: 'absolute',
              top: 'calc(16px + env(safe-area-inset-top))',
              right: 16,
              width: 38,
              height: 38,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.2)',
              color: '#ffffff',
              fontSize: '1.1rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
          <img
            src={enlargedPhoto.src}
            alt={enlargedPhoto.alt}
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '94vw',
              maxHeight: '86vh',
              objectFit: 'contain',
              borderRadius: 12,
            }}
          />
        </div>
      )}

      {allConnectionsOpen && (
        <div
          className="experience-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Todas as conexões"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAllConnectionsOpen(false);
          }}
        >
          <div className="experience-modal-card" style={{ maxWidth: 460, maxHeight: '86vh', overflowY: 'auto' }}>
            <button
              type="button"
              className="modal-close-btn"
              style={{ position: 'absolute', top: 14, right: 14 }}
              onClick={() => setAllConnectionsOpen(false)}
              aria-label="Fechar todas as conexões"
            >
              ✕
            </button>
            <h3 style={{ margin: '0 0 4px', fontSize: '1.08rem', color: '#4b161b', fontFamily: 'Georgia, serif' }}>
              Mural de Conexões
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: '0.8rem', color: '#6b7280' }}>
              Todas as experiências confirmadas pela comunidade
            </p>
            {loadingAllConnections ? (
              <p style={{ textAlign: 'center', padding: '24px 0', color: '#6b7280', fontSize: '0.85rem' }}>
                Carregando conexões…
              </p>
            ) : allFeedItems.length === 0 ? (
              <p style={{ textAlign: 'center', padding: '24px 0', color: '#6b7280', fontSize: '0.85rem' }}>
                Nenhuma conexão publicada no momento.
              </p>
            ) : (
              <div className="mural-feed-list">
                {allFeedItems.map((item) => renderFeedCard(item))}
              </div>
            )}
          </div>
        </div>
      )}

      {enlargedPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={enlargedPhoto.alt}
          onClick={() => setEnlargedPhoto(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10050,
            background: 'rgba(0, 0, 0, 0.88)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <button
            type="button"
            onClick={() => setEnlargedPhoto(null)}
            aria-label="Fechar foto ampliada"
            style={{
              position: 'absolute',
              top: 'calc(16px + env(safe-area-inset-top))',
              right: 16,
              width: 38,
              height: 38,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.2)',
              color: '#ffffff',
              fontSize: '1.1rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
          <img
            src={enlargedPhoto.src}
            alt={enlargedPhoto.alt}
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '94vw',
              maxHeight: '86vh',
              objectFit: 'contain',
              borderRadius: 12,
            }}
          />
        </div>
      )}

      {reportingItem && (
        <div
          className="experience-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Denunciar conteúdo ou bloquear autor"
          onClick={(e) => {
            if (e.target === e.currentTarget && !reportSubmitting) {
              setReportingItem(null);
            }
          }}
        >
          <div className="experience-modal-card" style={{ maxWidth: 420 }}>
            <button
              type="button"
              className="modal-close-btn"
              style={{ position: 'absolute', top: 14, right: 14 }}
              onClick={() => setReportingItem(null)}
              disabled={reportSubmitting}
              aria-label="Fechar"
            >
              ✕
            </button>

            <div className="experience-modal-header">
              <div className="experience-header-icon" style={{ color: '#b91c1c', background: '#fef2f2', borderColor: '#fecaca' }}>
                🛡️
              </div>
              <div>
                <h3 className="experience-header-title" style={{ fontSize: '1.1rem' }}>
                  Moderação & Segurança
                </h3>
                <p className="experience-header-subtitle">
                  Publicação de <strong>{reportingItem.member_first_name}</strong> sobre <strong>{reportingItem.business_name}</strong>
                </p>
              </div>
            </div>

            <form onSubmit={(e) => { void handleConfirmReport(e); }}>
              <label className="experience-field-label">
                Motivo da denúncia:
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                {REPORT_REASON_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 12,
                      border: reportReason === opt.value ? '1.5px solid #4b161b' : '1px solid #e5e7eb',
                      background: reportReason === opt.value ? '#fdf8f0' : '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="radio"
                      name="mural-report-reason"
                      value={opt.value}
                      checked={reportReason === opt.value}
                      onChange={() => setReportReason(opt.value)}
                      style={{ marginTop: 3, accentColor: '#4b161b' }}
                    />
                    <div>
                      <strong style={{ display: 'block', fontSize: '0.8rem', color: '#1f2937' }}>
                        {opt.label}
                      </strong>
                      <span style={{ display: 'block', fontSize: '0.72rem', color: '#6b7280', lineHeight: 1.35 }}>
                        {opt.description}
                      </span>
                    </div>
                  </label>
                ))}
              </div>

              <label className="experience-field-label">
                Detalhes adicionais <span>(opcional)</span>:
              </label>
              <textarea
                className="experience-textarea"
                rows={2}
                maxLength={300}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Descreva brevemente o problema para a equipe de moderação..."
                style={{ minHeight: 58 }}
              />

              <label className="experience-share-checkbox-card" style={{ marginBottom: 12 }}>
                <input
                  type="checkbox"
                  checked={alsoBlockAuthor}
                  onChange={(e) => setAlsoBlockAuthor(e.target.checked)}
                />
                <div>
                  <span className="experience-share-checkbox-title">
                    Bloquear este autor ({reportingItem.member_first_name})
                  </span>
                  <span className="experience-share-checkbox-desc">
                    Remove imediatamente todas as publicações deste autor do seu Mural de Conexões.
                  </span>
                </div>
              </label>

              <p style={{ margin: '0 0 12px', fontSize: '0.72rem', color: '#6b7280', lineHeight: 1.4 }}>
                {isAuthenticatedMember
                  ? 'A equipe de moderação analisa todas as denúncias em até 24h. '
                  : 'Você está como visitante: ocultar/bloquear aplica-se apenas a este aparelho. Para registrar denúncia na fila da administração, entre na sua conta ou envie por e-mail. '}
                Canal direto anti-abuso:{' '}
                <a href={`mailto:${UGC_ABUSE_CONTACT_EMAIL}?subject=${encodeURIComponent(`Denúncia Mural — ${reportingItem.business_name}`)}`} style={{ color: '#4b161b', fontWeight: 700 }}>
                  {UGC_ABUSE_CONTACT_EMAIL}
                </a>
                .
              </p>

              {!isAuthenticatedMember && onOpenMemberLogin && (
                <div
                  style={{
                    marginBottom: 12,
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: '0.74rem', color: '#92400e', fontWeight: 600 }}>
                    Entre para registrar a denúncia oficialmente na administração.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReportingItem(null);
                      onOpenMemberLogin();
                    }}
                    style={{
                      background: '#4b161b',
                      color: '#f3eedd',
                      border: 'none',
                      borderRadius: 8,
                      padding: '6px 12px',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Entrar para Denunciar
                  </button>
                </div>
              )}

              <div className="experience-modal-actions-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="experience-cancel-btn"
                  onClick={() => { void handleQuickBlockAuthor(reportingItem); }}
                  disabled={reportSubmitting}
                  style={{ fontSize: '0.76rem', color: '#991b1b', borderColor: '#fecaca', background: '#fef2f2' }}
                >
                  {isAuthenticatedMember ? 'Apenas bloquear autor' : 'Bloquear autor neste aparelho'}
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="experience-cancel-btn"
                    onClick={() => setReportingItem(null)}
                    disabled={reportSubmitting}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="experience-submit-btn"
                    disabled={reportSubmitting}
                  >
                    {reportSubmitting
                      ? 'Processando...'
                      : isAuthenticatedMember
                        ? 'Enviar Denúncia'
                        : 'Ocultar neste aparelho'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

const MEMBER_BR_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
  'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
];

function MemberLoginModal({
  isOpen,
  onClose,
  onLoginSuccess,
}: {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (
    user: MobileMemberUser,
    session: MobileAuthSessionTokens,
    meta?: { viaBiometric?: boolean; requestBiometricEnroll?: boolean },
  ) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [stateUf, setStateUf] = useState('BA');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [ufCities, setUfCities] = useState<string[]>([]);
  const [loadingCities, setLoadingCities] = useState(false);
  const [biometricAvailability, setBiometricAvailability] = useState<BiometricAvailability>({
    available: false,
    biometryType: 'none',
    label: 'Biometria',
  });
  const [hasSavedBiometric, setHasSavedBiometric] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [enrollBiometricOnLogin, setEnrollBiometricOnLogin] = useState(true);
  const modalCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen || mode !== 'login') return;
    let cancelled = false;
    void Promise.all([getBiometricAvailability(), hasBiometricProtectedSession()]).then(([avail, hasSaved]) => {
      if (cancelled) return;
      setBiometricAvailability(avail);
      setHasSavedBiometric(avail.available && hasSaved);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, mode]);

  useEffect(() => {
    if (!isOpen || mode !== 'register') return;
    let cancelled = false;
    setLoadingCities(true);
    void fetchCitiesByUf(stateUf).then((list) => {
      if (cancelled) return;
      setUfCities(list);
      setLoadingCities(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, stateUf]);

  if (!isOpen) return null;

  const blurModalInputs = () => {
    if (typeof document === 'undefined') return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && modalCardRef.current?.contains(active)) {
      active.blur();
    }
  };

  const handleClose = () => {
    blurModalInputs();
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Por favor, informe um e-mail válido.');
      return;
    }

    if (mode === 'forgot') {
      setLoading(true);
      const res = await requestMobilePasswordReset(cleanEmail);
      setLoading(false);
      if (res.success) {
        setInfoMessage(res.message || 'Se o e-mail estiver cadastrado, enviamos um link de redefinição.');
      } else {
        setError(res.error || 'Não foi possível enviar o link de recuperação.');
      }
      return;
    }

    if (mode === 'register') {
      if (name.trim().length < 3) {
        setError('Informe seu nome completo (mínimo 3 caracteres).');
        return;
      }
      if (city.trim().length < 2) {
        setError('Informe sua cidade.');
        return;
      }
      if (!/^[A-Za-z]{2}$/.test(stateUf.trim())) {
        setError('Selecione sua UF (estado).');
        return;
      }
      if (!password || password.length < 8) {
        setError('A senha deve ter pelo menos 8 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('As senhas informadas não conferem.');
        return;
      }
      if (!acceptedTerms) {
        setError('Aceite os Termos de Uso para criar sua conta.');
        return;
      }
      if (!acceptedPrivacy) {
        setError('Aceite a Política de Privacidade para criar sua conta.');
        return;
      }

      setLoading(true);
      const regRes = await registerMobileMember({
        name: name.trim(),
        email: cleanEmail,
        city: city.trim(),
        state: stateUf.trim().toUpperCase(),
        password,
        confirmPassword,
        acceptedTerms,
        acceptedPrivacy,
      });
      setLoading(false);

      if (!regRes.success) {
        setError(regRes.error || 'Não foi possível criar sua conta.');
        return;
      }

      if (regRes.needsEmailConfirmation || !regRes.session || !regRes.user) {
        setMode('login');
        setInfoMessage(
          regRes.message ||
            'Cadastro realizado! Confirme o e-mail enviado para você e depois faça login abaixo.',
        );
        return;
      }

      blurModalInputs();
      onLoginSuccess(regRes.user, regRes.session);
      return;
    }

    if (!password) {
      setError('Informe sua senha.');
      return;
    }

    blurModalInputs();
    setLoading(true);
    const loginRes = await loginMobileMember(cleanEmail, password);
    setLoading(false);

    if (!loginRes.success || !loginRes.session || !loginRes.user) {
      setError(loginRes.error || 'E-mail ou senha incorretos.');
      return;
    }

    blurModalInputs();
    onLoginSuccess(loginRes.user, loginRes.session, {
      requestBiometricEnroll: biometricAvailability.available && !hasSavedBiometric && enrollBiometricOnLogin,
    });
  };

  const handleBiometricLogin = async () => {
    setError(null);
    setInfoMessage(null);
    setBiometricLoading(true);
    const result = await unlockSessionWithBiometry({
      refreshSession: (token) => refreshMobileMemberSession(token),
      fetchProfile: async (sess) => {
        const res = await fetchMobileMemberOverview(sess);
        return res.success && res.overview?.user ? { user: res.overview.user } : null;
      },
      readStoredUser: () => {
        try {
          const raw = localStorage.getItem('cm_mobile_member_user');
          return raw ? (JSON.parse(raw) as MobileMemberUser) : null;
        } catch {
          return null;
        }
      },
    });
    setBiometricLoading(false);

    if (!result.success) {
      if (result.code === 'INVALIDATED' || result.code === 'EXPIRED') {
        setHasSavedBiometric(false);
      }
      setError(result.error);
      return;
    }

    const fallbackMeta = readBiometricMeta();
    const resolvedUser: MobileMemberUser = result.user ?? {
      id: fallbackMeta?.userId || '',
      email: fallbackMeta?.email || '',
      name: (fallbackMeta?.email || 'Membro').split('@')[0] || 'Membro',
    };
    blurModalInputs();
    onLoginSuccess(resolvedUser, result.session, { viaBiometric: true });
  };

  return (
    <div
      className="refer-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Acesso de Membro"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) handleClose();
      }}
    >
      <div ref={modalCardRef} className="member-login-card" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
        <button
          type="button"
          className="modal-close-btn"
          style={{ position: 'absolute', top: 14, right: 14 }}
          onClick={handleClose}
          disabled={loading}
          aria-label="Fechar"
        >
          ✕
        </button>

        <div className="member-login-badge">
          <span>🔒</span> Área de Membros
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 6,
            background: '#f5f0e8',
            padding: 4,
            borderRadius: 10,
            marginBottom: 14,
          }}
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError(null);
              setInfoMessage(null);
            }}
            style={{
              padding: '8px 10px',
              borderRadius: 8,
              border: 'none',
              background: mode === 'login' ? '#4b161b' : 'transparent',
              color: mode === 'login' ? '#ffffff' : '#4b161b',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer',
            }}
          >
            Entrar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => {
              setMode('register');
              setError(null);
              setInfoMessage(null);
            }}
            style={{
              padding: '8px 10px',
              borderRadius: 8,
              border: 'none',
              background: mode === 'register' ? '#4b161b' : 'transparent',
              color: mode === 'register' ? '#ffffff' : '#4b161b',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer',
            }}
          >
            Cadastrar
          </button>
        </div>

        <h3 className="refer-title" style={{ fontSize: '1.2rem', marginBottom: 4 }}>
          {mode === 'login'
            ? 'Acesse sua conta'
            : mode === 'register'
              ? 'Criar nova conta de membro'
              : 'Recuperar senha'}
        </h3>
        <p className="refer-subtitle" style={{ maxWidth: '100%', marginBottom: 14 }}>
          {mode === 'login'
            ? 'Entre com seu e-mail e senha para acessar sua conta, favoritos e indicações.'
            : mode === 'register'
              ? 'Preencha os mesmos dados oficiais da plataforma Web para criar sua conta.'
              : 'Informe o e-mail da sua conta para receber o link de redefinição de senha.'}
        </p>

        {infoMessage && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#065f46',
              fontSize: '0.78rem',
              fontWeight: 600,
              marginBottom: 12,
            }}
          >
            {infoMessage}
          </div>
        )}

        {mode === 'login' && biometricAvailability.available && hasSavedBiometric && (
          <div style={{ marginBottom: 14 }}>
            <button
              type="button"
              disabled={loading || biometricLoading}
              onClick={() => void handleBiometricLogin()}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '12px 14px',
                borderRadius: 12,
                border: '1.5px solid #c9a227',
                background: '#fbf5e6',
                color: '#4b161b',
                fontSize: '0.9rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <span>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#4b161b"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  width="18"
                  height="18"
                  style={{ display: 'block', verticalAlign: 'middle' }}
                >
                  <path d="M7 3H5a2 2 0 0 0-2 2v2" />
                  <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                  <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                  <path d="M17 21h2a2 2 0 0 0 2-2v-2" />
                  <path d="M9 10v1" />
                  <path d="M15 10v1" />
                  <path d="M9.5 15a3.5 3.5 0 0 0 5 0" />
                </svg>
              </span>
              <span>{biometricLoading ? `Validando ${biometricAvailability.label}...` : `Entrar com ${biometricAvailability.label}`}</span>
            </button>
            <div style={{ textAlign: 'center', fontSize: '0.72rem', color: '#78716c', marginTop: 8 }}>
              ou entre com seu e-mail e senha abaixo
            </div>
          </div>
        )}

        <form onSubmit={(e) => { void handleSubmit(e); }}>
          {mode === 'register' && (
            <>
              <label className="experience-field-label">Nome Completo *</label>
              <input
                type="text"
                className="member-login-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: João Silva"
                autoComplete="name"
                disabled={loading}
                required
              />
            </>
          )}

          <label className="experience-field-label">Endereço de E-mail *</label>
          <input
            type="email"
            className="member-login-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="exemplo@email.com"
            autoComplete="email"
            disabled={loading}
            required
          />

          {mode === 'register' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 86px', gap: 8 }}>
              <div>
                <label className="experience-field-label">Cidade *</label>
                {loadingCities ? (
                  <select className="member-login-input" value="" disabled>
                    <option value="">Carregando cidades…</option>
                  </select>
                ) : ufCities.length > 0 ? (
                  <select
                    className="member-login-input"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    disabled={loading}
                    required
                  >
                    <option value="">Selecione a cidade</option>
                    {ufCities.map((cityName) => (
                      <option key={cityName} value={cityName}>
                        {cityName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    className="member-login-input"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Sua cidade"
                    disabled={loading}
                    required
                  />
                )}
              </div>
              <div>
                <label className="experience-field-label">UF *</label>
                <select
                  className="member-login-input"
                  value={stateUf}
                  onChange={(e) => {
                    setStateUf(e.target.value);
                    setCity('');
                  }}
                  disabled={loading}
                  style={{ paddingLeft: 8, paddingRight: 6 }}
                >
                  {MEMBER_BR_STATES.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {mode !== 'forgot' && (
            <>
              <label className="experience-field-label">
                Senha {mode === 'register' ? '(mínimo 8 caracteres) *' : '*'}
              </label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="member-login-input"
                  style={{ paddingRight: 72, width: '100%' }}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Mínimo 8 caracteres' : '••••••••'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  disabled={loading}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Ver senha'}
                  style={{
                    position: 'absolute',
                    right: 10,
                    background: 'transparent',
                    border: 0,
                    color: '#4b161b',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: '4px 6px',
                  }}
                >
                  {showPassword ? 'Ocultar' : 'Ver'}
                </button>
              </div>
            </>
          )}

          {mode === 'register' && (
            <>
              <label className="experience-field-label">Confirmar Senha *</label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  className="member-login-input"
                  style={{ paddingRight: 72, width: '100%' }}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a sua senha"
                  autoComplete="new-password"
                  disabled={loading}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Ocultar confirmação de senha' : 'Ver confirmação de senha'}
                  style={{
                    position: 'absolute',
                    right: 10,
                    background: 'transparent',
                    border: 0,
                    color: '#4b161b',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: '4px 6px',
                  }}
                >
                  {showConfirmPassword ? 'Ocultar' : 'Ver'}
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '4px 0 12px', fontSize: '0.74rem', color: '#44403c' }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    disabled={loading}
                    style={{ marginTop: 2 }}
                  />
                  <span>
                    Li e aceito os{' '}
                    <a
                      href="https://conexaomaconica.com.br/termos"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#4b161b', fontWeight: 700, textDecoration: 'underline' }}
                    >
                      Termos de Uso
                    </a>
                    .
                  </span>
                </label>

                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={acceptedPrivacy}
                    onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                    disabled={loading}
                    style={{ marginTop: 2 }}
                  />
                  <span>
                    Li e aceito a{' '}
                    <a
                      href="https://conexaomaconica.com.br/privacidade"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#4b161b', fontWeight: 700, textDecoration: 'underline' }}
                    >
                      Política de Privacidade
                    </a>
                    .
                  </span>
                </label>
              </div>
            </>
          )}

          {mode === 'login' && biometricAvailability.available && !hasSavedBiometric && (
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 9,
                margin: '4px 0 12px',
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid #e7d8c3',
                background: '#fbf7ef',
                color: '#4b161b',
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={enrollBiometricOnLogin}
                onChange={(e) => setEnrollBiometricOnLogin(e.target.checked)}
                disabled={loading}
                style={{ marginTop: 2 }}
              />
              <span style={{ lineHeight: 1.38 }}>
                <strong style={{ display: 'block', fontSize: '0.8rem' }}>
                  Ativar {biometricAvailability.label} para os próximos acessos
                </strong>
                <span style={{ color: '#6b5f58', fontSize: '0.72rem' }}>
                  Ao reabrir o app, você poderá entrar com 1 toque sem digitar a senha.
                </span>
              </span>
            </label>
          )}

          {error && (
            <p style={{ color: '#be123c', fontSize: '0.78rem', fontWeight: 600, margin: '4px 0 10px' }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            className="member-login-submit-btn"
            disabled={loading}
          >
            {loading
              ? 'Processando...'
              : mode === 'login'
                ? 'Entrar'
                : mode === 'register'
                  ? 'Criar Conta'
                  : 'Enviar link de recuperação'}
          </button>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginTop: 12 }}>
            {mode === 'login' && (
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError(null);
                  setInfoMessage(null);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#57534e',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                }}
              >
                Esqueci minha senha
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError(null);
                setInfoMessage(null);
              }}
              style={{
                background: 'none',
                border: 'none',
                color: '#8c671d',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              {mode === 'login'
                ? 'Ainda não tem conta? Cadastre-se grátis'
                : 'Já possui cadastro? Fazer Login'}
            </button>
          </div>

          <p className="member-login-note">
            Conta única sincronizada com a plataforma Web e proteção LGPD.
          </p>
        </form>
      </div>
    </div>
  );
}

function ShareExperienceModal({
  isOpen,
  onClose,
  initialCompanySlug,
  businesses,
  memberUser,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialCompanySlug?: string | null;
  businesses: MobileGuideSponsoredBusiness[];
  memberUser: { name: string; email: string } | null;
}) {
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialCompanySlug || null);
  const [searchQuery, setSearchQuery] = useState('');
  const [experienceType, setExperienceType] = useState<'compra' | 'servico' | 'parceria' | 'visita'>('compra');
  const [item, setItem] = useState('');
  const [comment, setComment] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [shareOnMural, setShareOnMural] = useState(true);
  const [acceptedAntiAbuseTerms, setAcceptedAntiAbuseTerms] = useState(() => hasAcceptedUgcTerms());
  const [termsError, setTermsError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    if (initialCompanySlug) {
      setSelectedSlug(initialCompanySlug);
    }
  }, [initialCompanySlug]);

  if (!isOpen) return null;

  const currentBusiness = businesses.find((b) => b.slug === selectedSlug);

  const filteredBusinesses = businesses.filter((b) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      b.name.toLowerCase().includes(q) ||
      (b.category_name && b.category_name.toLowerCase().includes(q)) ||
      (b.city && b.city.toLowerCase().includes(q))
    );
  });

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      setPhotoDataUrl(event.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!currentBusiness) return;
    if (!acceptedAntiAbuseTerms) {
      setTermsError('Confirme o aceite dos Termos de Uso e da Política Anti-Abuso da comunidade para enviar seu relato.');
      return;
    }
    setTermsError(null);
    setAcceptedUgcTerms(true);
    setSubmitting(true);

    setTimeout(() => {
      setSubmitting(false);
      setIsDone(true);
    }, 550);
  };

  const handleResetAndClose = () => {
    setIsDone(false);
    setItem('');
    setComment('');
    setPhotoDataUrl(null);
    setShareOnMural(true);
    onClose();
  };

  const firstName = (memberUser?.name || 'Membro').split(' ')[0];

  return (
    <div
      className="experience-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Compartilhar Experiência"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) handleResetAndClose();
      }}
    >
      <div className="experience-modal-card">
        <button
          type="button"
          className="modal-close-btn"
          style={{ position: 'absolute', top: 14, right: 14 }}
          onClick={handleResetAndClose}
          disabled={submitting}
          aria-label="Fechar"
        >
          ✕
        </button>

        {isDone ? (
          <div className="experience-success-wrapper">
            <div className="experience-success-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="28" height="28">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </div>
            <h3 className="experience-success-title">Experiência Registrada com Sucesso!</h3>
            <p className="experience-success-desc">
              Obrigado por fortalecer a comunidade! Avisamos <strong>{currentBusiness?.name}</strong> sobre o seu relato.
              {shareOnMural
                ? ' Assim que a empresa confirmar o atendimento e a administração da plataforma validar a publicação, sua experiência será exibida com honra no Mural de Conexões.'
                : ' Como você optou por não compartilhar publicamente, o registro foi computado internamente para fortalecimento da empresa.'}
            </p>
            <button
              type="button"
              className="experience-submit-btn"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleResetAndClose}
            >
              Concluir
            </button>
          </div>
        ) : (
          <>
            <div className="experience-modal-header">
              <div className="experience-header-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="22" height="22">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
              </div>
              <div>
                <h3 className="experience-header-title">Compartilhar Experiência</h3>
                <p className="experience-header-subtitle">Mural de Conexões da Conexão Maçônica</p>
              </div>
            </div>

            {/* SELEÇÃO DA EMPRESA */}
            {!currentBusiness ? (
              <div className="experience-company-search-box">
                <label className="experience-field-label">
                  Escolha a empresa <span>(busca pelo nome)</span>:
                </label>
                <div className="experience-search-input-wrapper">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <input
                    type="text"
                    className="experience-company-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Digite o nome da empresa..."
                    autoFocus
                  />
                </div>

                <div className="experience-company-results-list" role="listbox">
                  {filteredBusinesses.slice(0, 10).map((biz) => (
                    <button
                      type="button"
                      key={biz.id}
                      className="experience-company-result-btn"
                      onClick={() => {
                        setSelectedSlug(biz.slug);
                        setSearchQuery('');
                      }}
                    >
                      {biz.logo_url ? (
                        <img src={biz.logo_url} alt={biz.name} className="experience-company-mini-logo" />
                      ) : (
                        <div className="experience-company-mini-logo">
                          {biz.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <span className="experience-company-result-name">{biz.name}</span>
                        <span className="experience-company-result-city">
                          {[biz.category_name, biz.city].filter(Boolean).join(' • ')}
                        </span>
                      </div>
                    </button>
                  ))}
                  {filteredBusinesses.length === 0 && (
                    <p style={{ textAlign: 'center', color: '#6b7280', fontSize: '0.8rem', padding: '14px 8px' }}>
                      Nenhuma empresa encontrada com &quot;{searchQuery}&quot;.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="experience-selected-company-card">
                <div className="experience-selected-company-left">
                  {currentBusiness.logo_url ? (
                    <img src={currentBusiness.logo_url} alt={currentBusiness.name} className="experience-company-mini-logo" />
                  ) : (
                    <div className="experience-company-mini-logo">
                      {currentBusiness.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <strong style={{ fontSize: '0.88rem', color: '#3b0b14', display: 'block' }}>
                      {currentBusiness.name}
                    </strong>
                    <span style={{ fontSize: '0.72rem', color: '#6b7280' }}>
                      {[currentBusiness.category_name, currentBusiness.city].filter(Boolean).join(' • ')}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="experience-change-company-btn"
                  onClick={() => setSelectedSlug(null)}
                >
                  Trocar empresa
                </button>
              </div>
            )}

            {currentBusiness && (
              <form onSubmit={handleSubmit}>
                {/* 1. ESCOLHA DE COMO FOI A EXPERIÊNCIA */}
                <label className="experience-field-label">
                  Como foi a sua experiência?
                </label>
                <div className="experience-type-grid" role="radiogroup">
                  <button
                    type="button"
                    className={`experience-type-option-btn ${experienceType === 'compra' ? 'active' : ''}`}
                    onClick={() => setExperienceType('compra')}
                  >
                    <span style={{ fontSize: '1.2rem' }}>🛍️</span>
                    <span>Compra realizada</span>
                  </button>
                  <button
                    type="button"
                    className={`experience-type-option-btn ${experienceType === 'servico' ? 'active' : ''}`}
                    onClick={() => setExperienceType('servico')}
                  >
                    <span style={{ fontSize: '1.2rem' }}>🔧</span>
                    <span>Serviço contratado</span>
                  </button>
                  <button
                    type="button"
                    className={`experience-type-option-btn ${experienceType === 'parceria' ? 'active' : ''}`}
                    onClick={() => setExperienceType('parceria')}
                  >
                    <span style={{ fontSize: '1.2rem' }}>🤝</span>
                    <span>Parceria realizada</span>
                  </button>
                  <button
                    type="button"
                    className={`experience-type-option-btn ${experienceType === 'visita' ? 'active' : ''}`}
                    onClick={() => setExperienceType('visita')}
                  >
                    <span style={{ fontSize: '1.2rem' }}>📍</span>
                    <span>Visita realizada</span>
                  </button>
                </div>

                {/* 2. O QUE COMPROU OU CONTRATOU */}
                <label className="experience-field-label">
                  {experienceType === 'visita' ? 'O que conheceu ou fez no local?' : 'O que comprou ou contratou?'} <span>(opcional)</span>
                </label>
                <input
                  type="text"
                  className="experience-text-input"
                  value={item}
                  onChange={(e) => setItem(e.target.value)}
                  maxLength={160}
                  placeholder={
                    experienceType === 'visita'
                      ? 'Ex.: Conheci a loja física, participei de reunião'
                      : experienceType === 'servico'
                        ? 'Ex.: Manutenção veicular, assessoria contábil'
                        : experienceType === 'parceria'
                          ? 'Ex.: Fornecimento mútuo, apoio a evento'
                          : 'Ex.: Óculos de grau, almoço em família'
                  }
                />

                {/* 3. COMENTÁRIO / RELATO */}
                <label className="experience-field-label">
                  Seu relato / comentário: <span>(opcional)</span>
                </label>
                <textarea
                  className="experience-textarea"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={400}
                  rows={3}
                  placeholder="Conte como foi o atendimento, a cordialidade e a qualidade do serviço..."
                />

                {/* 4. ENVIO DE FOTO OPCIONAL */}
                <div className="experience-photo-upload-row">
                  <label className="experience-field-label">
                    Foto da experiência: <span>(opcional)</span>
                  </label>
                  {photoDataUrl ? (
                    <div className="experience-photo-preview-wrap">
                      <img src={photoDataUrl} alt="Foto da experiência" className="experience-photo-thumbnail" />
                      <button
                        type="button"
                        className="experience-remove-photo-btn"
                        onClick={() => setPhotoDataUrl(null)}
                      >
                        Remover foto
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <label className="experience-photo-add-btn" style={{ flex: '1 1 140px', justifyContent: 'center' }}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                          <circle cx="12" cy="13" r="4" />
                        </svg>
                        <span>Tirar foto</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          style={{ display: 'none' }}
                          onChange={handlePhotoUpload}
                        />
                      </label>
                      <label className="experience-photo-add-btn" style={{ flex: '1 1 140px', justifyContent: 'center' }}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                        <span>Enviar da galeria</span>
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={handlePhotoUpload}
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* 5. MARCA SE AUTORIZA COMPARTILHAR */}
                <label className="experience-share-checkbox-card">
                  <input
                    type="checkbox"
                    checked={shareOnMural}
                    onChange={(e) => setShareOnMural(e.target.checked)}
                  />
                  <div>
                    <span className="experience-share-checkbox-title">
                      Autorizo compartilhar no Mural de Conexões
                    </span>
                    <span className="experience-share-checkbox-desc">
                      Seu registro poderá aparecer no Mural público da comunidade (com seu primeiro nome: <strong>{firstName}</strong>) para valorizar e inspirar a rede. Sem isso, conta apenas internamente para a empresa.
                    </span>
                  </div>
                </label>

                {/* 6. ACEITE DOS TERMOS DE USO E POLÍTICA ANTI-ABUSO (Apple Guideline 1.2) */}
                <label className="experience-share-checkbox-card" style={{ marginBottom: 10 }}>
                  <input
                    type="checkbox"
                    checked={acceptedAntiAbuseTerms}
                    onChange={(e) => {
                      setAcceptedAntiAbuseTerms(e.target.checked);
                      if (e.target.checked) setTermsError(null);
                    }}
                  />
                  <div>
                    <span className="experience-share-checkbox-title">
                      Compromisso de Conduta & Termos de Uso *
                    </span>
                    <span className="experience-share-checkbox-desc">
                      Declaro que este relato é legítimo e respeita os{' '}
                      <a
                        href={UGC_TERMS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: '#4b161b', fontWeight: 700, textDecoration: 'underline' }}
                      >
                        Termos de Uso e Política Anti-Abuso
                      </a>
                      . Conteúdos ofensivos, falsos ou inadequados não são tolerados, serão removidos pela moderação e a conta infratora poderá ser suspensa.
                    </span>
                  </div>
                </label>

                {termsError && (
                  <p style={{ color: '#be123c', fontSize: '0.76rem', fontWeight: 700, margin: '0 0 10px' }}>
                    {termsError}
                  </p>
                )}

                {/* 7. AVISO DE VALIDAÇÃO PRÉVIA PELA EMPRESA E ADMIN */}
                <div className="experience-validation-alert-box">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="18" height="18">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                  <div className="experience-validation-alert-text">
                    <strong>Validação Prévia Obrigatória:</strong> A empresa e a administração da plataforma precisam validar o atendimento antes de a publicação ser exibida no Mural. Valores financeiros nunca são divulgados.
                  </div>
                </div>

                <div className="experience-modal-actions-row">
                  <button
                    type="button"
                    className="experience-cancel-btn"
                    onClick={handleResetAndClose}
                    disabled={submitting}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="experience-submit-btn"
                    disabled={submitting}
                  >
                    {submitting ? 'Enviando...' : 'Enviar para Validação'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function BusinessCard({
  business,
  onSelect,
  onZoomLogo,
  isFavorited,
  onToggleFavorite,
  onRefer,
  showBenefitBadge = false,
  showPedraSeal = true,
}: {
  business: MobileGuideSponsoredBusiness;
  onSelect?: (slug: string) => void;
  onZoomLogo?: (logoUrl: string, name: string, backgroundColor?: string | null) => void;
  isFavorited?: boolean;
  onToggleFavorite?: (slug: string, name?: string) => void;
  onRefer?: (name: string, slug: string) => void;
  showBenefitBadge?: boolean;
  showPedraSeal?: boolean;
}) {
  const [imgError, setImgError] = useState(false);
  const [coverError, setCoverError] = useState(false);
  const location = [business.city, business.state].filter(Boolean).join(', ');
  const coverSrc = (!coverError && business.cover_url) ? business.cover_url : '/capafallback.png';
  const coverOffsetY = typeof business.cover_offset_y === 'number' ? business.cover_offset_y : 0;
  const coverZoom = typeof business.cover_zoom === 'number' && business.cover_zoom >= 100 ? business.cover_zoom : 100;
  const coverFitMode = business.cover_fit_mode === 'contain' ? 'contain' : 'cover';

  return (
    <article
      className="business-card-web-replica"
      key={business.id}
      onClick={() => onSelect?.(business.slug)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.(business.slug);
        }
      }}
    >
      {/* 1. Capa / Banner do Card */}
      <div
        className="card-cover-container"
        style={business.cover_background_color ? { background: business.cover_background_color } : undefined}
      >
        <img
          src={coverSrc}
          alt={business.name}
          className="card-cover-img"
          loading="lazy"
          onError={() => setCoverError(true)}
          style={{
            objectFit: coverFitMode,
            objectPosition: `center ${coverOffsetY}%`,
            transform: coverZoom > 100 ? `scale(${coverZoom / 100})` : undefined,
            transformOrigin: `center ${coverOffsetY}%`,
          }}
        />
        {showBenefitBadge && (
          <span
            style={{
              position: 'absolute',
              top: 10,
              left: 10,
              zIndex: 5,
              background: 'linear-gradient(135deg, #c9a227, #9b751e)',
              color: '#ffffff',
              fontSize: '0.68rem',
              fontWeight: 800,
              padding: '4px 10px',
              borderRadius: 999,
              boxShadow: '0 2px 8px rgba(0,0,0,0.28)',
              letterSpacing: '0.03em',
            }}
          >
            🎁 Benefício Exclusivo
          </span>
        )}
        {/* Ações Flutuantes Discretas (Favoritar / Compartilhar como Indicação) */}
        <div className="card-cover-actions">
          <button
            type="button"
            className={`card-action-circle-btn ${isFavorited ? 'favorited' : ''}`}
            title={isFavorited ? 'Remover dos favoritos' : 'Favoritar empresa'}
            aria-label={isFavorited ? 'Remover dos favoritos' : 'Favoritar empresa'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite?.(business.slug, business.name);
            }}
          >
            <svg
              viewBox="0 0 24 24"
              fill={isFavorited ? '#e11d48' : 'none'}
              stroke={isFavorited ? '#e11d48' : '#3b0b14'}
              strokeWidth="2"
              width="16"
              height="16"
            >
              <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
            </svg>
          </button>
          <button
            type="button"
            className="card-action-circle-btn"
            title="Indicar esta empresa"
            aria-label="Indicar esta empresa"
            onClick={(e) => {
              e.stopPropagation();
              onRefer?.(business.name, business.slug);
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="#3b0b14" strokeWidth="2" width="16" height="16">
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
            </svg>
          </button>
        </div>
      </div>

      {/* 2. Transição da Capa para o Conteúdo: [ LOGO ] ... [ SELO PEDRA FUNDAMENTAL ] */}
      <div className="card-overlap-row">
        {/* Logo da Empresa */}
        {(() => {
          const customBg = getCustomLogoBackground(business.logo_background_color);
          return (
            <div
              className="card-logo-box"
              style={
                customBg
                  ? { backgroundColor: customBg, borderColor: customBg }
                  : undefined
              }
              onClick={(e) => {
                if (business.logo_url) {
                  e.stopPropagation();
                  onZoomLogo?.(business.logo_url, business.name, customBg ?? business.logo_background_color);
                }
              }}
              title="Toque para ampliar a logomarca"
            >
              {business.logo_url && !imgError ? (
                <img
                  src={business.logo_url}
                  alt={business.name}
                  className="card-logo-img"
                  loading="lazy"
                  onError={() => setImgError(true)}
                />
              ) : (
                <div className="card-logo-placeholder">
                  {business.name.charAt(0).toUpperCase()}
                </div>
              )}
            </div>
          );
        })()}

        {/* Selo Pedra Fundamental (Apenas se for Pedra Fundamental) */}
        {showPedraSeal && business.is_pedra_fundamental && (
          <div className="card-pedra-fundamental-seal-box" title="Condecoração Especial Pedra Fundamental">
            <img
              src={PEDRA_FUNDAMENTAL_ROUND_SEAL}
              alt="Pedra Fundamental"
              className="card-pedra-seal-img"
              onError={(e) => {
                e.currentTarget.src = PEDRA_FUNDAMENTAL_SEAL;
              }}
            />
          </div>
        )}
      </div>

      {/* 3. Informações da Empresa */}
      <div className="card-content-body">
        <h3 className="card-company-name">{business.name}</h3>

        {location && (
          <div className="card-info-line">
            <svg viewBox="0 0 24 24" fill="none" stroke="#78716c" strokeWidth="2" width="14" height="14">
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span>{location}</span>
          </div>
        )}

        {business.category_name && (
          <div className="card-info-line">
            <svg viewBox="0 0 24 24" fill="none" stroke="#78716c" strokeWidth="2" width="14" height="14">
              <rect width="20" height="14" x="2" y="7" rx="2" />
              <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
            </svg>
            <span>{business.category_name}</span>
          </div>
        )}

        {typeof business.views_count === 'number' && (
          <div className="card-info-line" style={{ marginTop: 2 }}>
            <span className="card-views-pill">
              <svg viewBox="0 0 24 24" fill="none" stroke="#8c671d" strokeWidth="2" width="13" height="13">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>{business.views_count} {business.views_count === 1 ? 'visualização' : 'visualizações'}</span>
            </span>
          </div>
        )}
      </div>

      {/* 4. Rodapé do Card: Ações rápidas e "Ver empresa" */}
      <div className="card-footer-row">
        <button
          type="button"
          className="card-footer-refer-btn"
          onClick={(e) => {
            e.stopPropagation();
            onRefer?.(business.name, business.slug);
          }}
          title="Indicar esta empresa com seu nome"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="#8c671d" strokeWidth="2" width="13" height="13">
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
          </svg>
          <span>Indicar</span>
        </button>
        <span className="card-btn-ver-empresa">
          Ver empresa →
        </span>
      </div>
    </article>
  );
}

function AnuncioModal({
  isOpen,
  onClose,
  detail,
  isFavorited,
  onToggleFavorite,
  onRefer,
}: {
  isOpen: boolean;
  onClose: () => void;
  detail: MobileBusinessDetail | null;
  isFavorited?: boolean;
  onToggleFavorite?: (slug: string, name?: string) => void;
  onRefer?: (name: string, slug: string) => void;
}) {
  if (!isOpen || !detail) return null;

  const plan = normalizePlanCode(detail.effective_plan_code);
  const anuncioPhotoMedia = (detail.media ?? []).filter(
    (m) => m.media_type !== 'video' && isSafeImageCoverUrl(m.url)
  );
  const isCustomCover = isSafeImageCoverUrl(detail.cover_url);
  const flyerUrl =
    (isCustomCover ? detail.cover_url : null) ||
    anuncioPhotoMedia[0]?.url ||
    null;

  const contacts = detail.contacts ?? [];
  const whatsappContact =
    contacts.find((c) => c.type.toLowerCase().includes('whatsapp')) ||
    (detail.responsible?.whatsapp
      ? { value: detail.responsible.whatsapp, label: 'WhatsApp', type: 'whatsapp', id: 'resp-wa' }
      : null);
  const phoneContact = contacts.find(
    (c) =>
      c.type.toLowerCase().includes('phone') ||
      c.type.toLowerCase().includes('telefone') ||
      c.type.toLowerCase().includes('celular')
  );
  const emailContact = contacts.find(
    (c) => c.type.toLowerCase().includes('email') || c.type.toLowerCase().includes('e-mail')
  );
  const instagramContact = contacts.find((c) => c.type.toLowerCase().includes('instagram'));
  const facebookContact = contacts.find((c) => c.type.toLowerCase().includes('facebook'));
  const linkedinContact = contacts.find((c) => c.type.toLowerCase().includes('linkedin'));
  const youtubeContact = contacts.find((c) => c.type.toLowerCase().includes('youtube'));
  const websiteContact = contacts.find(
    (c) =>
      c.type.toLowerCase().includes('site') ||
      c.type.toLowerCase().includes('web') ||
      c.type.toLowerCase().includes('url')
  );

  const cleanWaNumber = whatsappContact?.value ? whatsappContact.value.replace(/\D/g, '') : '';
  const waUrl = cleanWaNumber
    ? `https://wa.me/${cleanWaNumber.length <= 11 ? '55' + cleanWaNumber : cleanWaNumber}?text=${encodeURIComponent(
      `Olá! Vi seu anúncio no app da Conexão Maçônica e gostaria de mais informações.`
    )}`
    : null;

  const locationQuery = [detail.business_name, detail.address, detail.city, detail.state]
    .filter(Boolean)
    .join(', ');
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(locationQuery)}`;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Anúncio Oficial da Empresa"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{ zIndex: 2400 }}
    >
      <div className="anuncio-modal-sheet">
        <div className="anuncio-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '1.2rem' }}>🪧</span>
            <h3>Anúncio Oficial</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className={`top-nav-circle-action-btn ${isFavorited ? 'favorited' : ''}`}
              title={isFavorited ? 'Remover dos favoritos' : 'Favoritar empresa'}
              onClick={() => onToggleFavorite?.(detail.business_slug, detail.business_name)}
              aria-label={isFavorited ? 'Remover dos favoritos' : 'Favoritar empresa'}
            >
              <svg
                viewBox="0 0 24 24"
                fill={isFavorited ? '#ffffff' : 'none'}
                stroke={isFavorited ? '#ffffff' : '#f3eedd'}
                strokeWidth="2"
                width="16"
                height="16"
              >
                <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
              </svg>
            </button>
            <button
              type="button"
              className="top-nav-circle-action-btn"
              title="Indicar esta empresa"
              onClick={() => onRefer?.(detail.business_name, detail.business_slug)}
              aria-label="Indicar esta empresa"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="#f3eedd" strokeWidth="2" width="16" height="16">
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
              </svg>
            </button>
            <button
              type="button"
              className="modal-close-btn"
              onClick={onClose}
              aria-label="Fechar Anúncio"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="anuncio-body">
          {/* Capa / Flyer Comercial */}
          <div
            className="anuncio-flyer-wrapper"
            style={isCustomCover && detail.cover_background_color ? { background: detail.cover_background_color } : undefined}
          >
            {flyerUrl ? (
              <img
                src={flyerUrl}
                alt={`Anúncio ${detail.business_name}`}
                className="anuncio-flyer-img"
                style={
                  isCustomCover
                    ? {
                        objectFit: detail.cover_fit_mode === 'contain' ? 'contain' : 'cover',
                        objectPosition: `center ${typeof detail.cover_offset_y === 'number' ? detail.cover_offset_y : 50}%`,
                        transform: typeof detail.cover_zoom === 'number' && detail.cover_zoom > 100 ? `scale(${detail.cover_zoom / 100})` : undefined,
                        transformOrigin: `center ${typeof detail.cover_offset_y === 'number' ? detail.cover_offset_y : 50}%`,
                      }
                    : undefined
                }
              />
            ) : (
              <div
                style={{
                  width: '100%',
                  height: 180,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'linear-gradient(135deg, #4b161b, #2b060d)',
                  color: '#fff',
                  padding: 16,
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '2rem', marginBottom: 6 }}>🏛️</div>
                <h4 style={{ margin: 0, font: '700 1.1rem/1.2 Georgia, serif', color: '#c9a227' }}>
                  {detail.business_name}
                </h4>
                <p style={{ margin: '4px 0 0', fontSize: '.8rem', color: '#f3e8d7' }}>
                  Anúncio Oficial na Conexão Maçônica
                </p>
              </div>
            )}
          </div>

          {/* Dados Rápidos da Empresa */}
          <div className="anuncio-business-info">
            {detail.logo_url ? (
              (() => {
                const customBg = getCustomLogoBackground(detail.logo_background_color);
                return (
                  <img
                    src={detail.logo_url}
                    alt={detail.business_name}
                    className="anuncio-logo-thumb"
                    style={customBg ? { backgroundColor: customBg, borderColor: customBg } : undefined}
                  />
                );
              })()
            ) : (
              <div
                className="anuncio-logo-thumb"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.4rem',
                  fontWeight: 800,
                  color: '#4b161b',
                }}
              >
                {detail.business_name.charAt(0).toUpperCase()}
              </div>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <h4
                style={{
                  margin: '0 0 4px',
                  fontSize: '1rem',
                  fontWeight: 800,
                  color: '#4b161b',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {detail.business_name}
              </h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <PlanSealBadge plan={plan} />
                {detail.is_pedra_fundamental && <PedraFundamentalSealBadge sealOnly />}
              </div>
            </div>
          </div>

          {/* Botão Traçar Rota de Alto Destaque */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="anuncio-actions-title">Como Chegar</span>
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="btn-rota-gps"
              title="Abrir trajeto no GPS / Google Maps"
            >
              <span style={{ fontSize: '1.2rem' }}>📍</span>
              <span>Traçar Rota no GPS</span>
            </a>
          </div>

          {/* Contatos Rápidos */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="anuncio-actions-title">Contatos Rápidos</span>
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                className="whatsapp-primary-btn"
                onClick={() => {
                  if (detail?.business_id) {
                    trackMobileEvent({
                      businessId: detail.business_id,
                      eventType: 'whatsapp',
                      city: detail.city,
                      state: detail.state,
                    });
                  }
                }}
              >
                <span>💬</span>
                <span>Falar no WhatsApp</span>
              </a>
            )}

            <div className="detail-fraternal-actions-row">
              <button
                type="button"
                className="btn-indicar-fraterno"
                onClick={() => {
                  if (detail?.business_id) {
                    trackMobileEvent({
                      businessId: detail.business_id,
                      eventType: 'share',
                      city: detail.city,
                      state: detail.state,
                    });
                  }
                  onRefer?.(detail.business_name, detail.business_slug);
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="#d4af37" strokeWidth="2" width="18" height="18">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                </svg>
                <div className="btn-indicar-text">
                  <strong>Indicar Empresa</strong>
                  <small>Com seu nome</small>
                </div>
              </button>

              <button
                type="button"
                className={`btn-favoritar-fraterno ${isFavorited ? 'favorited' : ''}`}
                onClick={() => onToggleFavorite?.(detail.business_slug, detail.business_name)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill={isFavorited ? '#e11d48' : 'none'}
                  stroke={isFavorited ? '#e11d48' : '#4b161b'}
                  strokeWidth="2"
                  width="18"
                  height="18"
                >
                  <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                </svg>
                <div className="btn-favoritar-text">
                  <strong>{isFavorited ? 'Favoritada' : 'Favoritar'}</strong>
                  <small>{isFavorited ? 'Salva' : 'Salvar'}</small>
                </div>
              </button>
            </div>

            <div className="contacts-grid">
              {phoneContact && (
                <a
                  href={`tel:${phoneContact.value.replace(/\D/g, '')}`}
                  className="contact-item-btn"
                >
                  <span>📞</span>
                  <span>Ligar</span>
                </a>
              )}
              {emailContact && (
                <a href={`mailto:${emailContact.value}`} className="contact-item-btn">
                  <span>✉️</span>
                  <span>E-mail</span>
                </a>
              )}
            </div>
          </div>

          {/* Redes Sociais & Web */}
          {(instagramContact || websiteContact || facebookContact || linkedinContact || youtubeContact) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span className="anuncio-actions-title">Redes Sociais & Web</span>
              <div className="contacts-grid">
                {instagramContact && (
                  <a
                    href={resolveSocialLink(instagramContact.value, 'instagram')}
                    target="_blank"
                    rel="noreferrer"
                    className="contact-item-btn"
                  >
                    <span>📸</span>
                    <span>Instagram</span>
                  </a>
                )}
                {websiteContact && (
                  <a
                    href={resolveSocialLink(websiteContact.value, 'website')}
                    target="_blank"
                    rel="noreferrer"
                    className="contact-item-btn"
                  >
                    <span>🌐</span>
                    <span>Site Oficial</span>
                  </a>
                )}
                {facebookContact && (
                  <a
                    href={resolveSocialLink(facebookContact.value, 'facebook')}
                    target="_blank"
                    rel="noreferrer"
                    className="contact-item-btn"
                  >
                    <span>📘</span>
                    <span>Facebook</span>
                  </a>
                )}
                {linkedinContact && (
                  <a
                    href={resolveSocialLink(linkedinContact.value, 'linkedin')}
                    target="_blank"
                    rel="noreferrer"
                    className="contact-item-btn"
                  >
                    <span>💼</span>
                    <span>LinkedIn</span>
                  </a>
                )}
                {youtubeContact && (
                  <a
                    href={resolveSocialLink(youtubeContact.value, 'youtube')}
                    target="_blank"
                    rel="noreferrer"
                    className="contact-item-btn"
                  >
                    <span>▶️</span>
                    <span>YouTube</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function BenefitVoucherModal({
  voucher,
  onClose,
  onToast,
}: {
  voucher: MobileBenefitRedemption | null;
  onClose: () => void;
  onToast?: (msg: string) => void;
}) {
  const [downloading, setDownloading] = useState(false);

  if (!voucher) return null;

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const ok = await downloadBenefitVoucher(voucher);
      if (ok) {
        onToast?.('✓ Comprovante PNG baixado com sucesso!');
      } else {
        onToast?.('Não foi possível gerar a imagem do comprovante.');
      }
    } catch {
      onToast?.('Erro ao salvar o comprovante.');
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = async () => {
    const textToShare = `🎁 Benefício Exclusivo Conexão Maçônica!\nEmpresa: ${voucher.businessName}\nBenefício: ${voucher.title}${voucher.discountPercentage ? ` (${voucher.discountPercentage}% OFF)` : ''}\nCódigo de Resgate: ${voucher.code}\nValidade: ${formatVoucherExpiration(voucher.expiresAt)}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Benefício - ${voucher.businessName}`,
          text: textToShare,
        });
      } catch { }
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(voucher.code);
        onToast?.('✓ Código copiado para a área de transferência!');
      } catch {
        onToast?.(`Código: ${voucher.code}`);
      }
    } else {
      onToast?.(`Código: ${voucher.code}`);
    }
  };

  const cleanWaNumber = voucher.businessWhatsapp ? voucher.businessWhatsapp.replace(/\D/g, '') : '';
  const waUrl = cleanWaNumber
    ? `https://wa.me/${cleanWaNumber.length <= 11 ? '55' + cleanWaNumber : cleanWaNumber}?text=${encodeURIComponent(
      `Olá! Resgatei o benefício "${voucher.title}" com o código ${voucher.code} pelo aplicativo da Conexão Maçônica e gostaria de utilizá-lo.`
    )}`
    : null;

  return (
    <div
      className="voucher-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Comprovante de Benefício Resgatado"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="voucher-modal-card">
        <div className="voucher-modal-header">
          <button
            type="button"
            className="voucher-close-btn"
            onClick={onClose}
            aria-label="Fechar comprovante"
          >
            ✕
          </button>

          <img
            src="/logoconexao_red.png"
            alt="Conexão Maçônica"
            className="voucher-logo-img"
            onError={(e) => {
              (e.currentTarget as HTMLElement).style.display = 'none';
            }}
          />

          <p className="voucher-eyebrow">BENEFÍCIO RESGATADO</p>
          <h3 className="voucher-biz-name">{voucher.businessName}</h3>
          <p className="voucher-benefit-title">{voucher.title}</p>

          {voucher.discountPercentage ? (
            <div className="voucher-discount-highlight">
              {voucher.discountPercentage}% Desconto
            </div>
          ) : null}

          <div className="voucher-code-box">
            <p className="voucher-code-label">CÓDIGO DE UTILIZAÇÃO</p>
            <p className="voucher-code-val">{voucher.code}</p>
          </div>

          <p className="voucher-validity">
            <span>📅</span>
            <span>Validade: {formatVoucherExpiration(voucher.expiresAt)}</span>
          </p>
        </div>

        <div className="voucher-modal-body">
          <p className="voucher-instructions">
            Salve o comprovante ou apresente o código acima na empresa no momento da compra ou atendimento.
          </p>

          <button
            type="button"
            className="voucher-btn-primary"
            onClick={handleDownload}
            disabled={downloading}
          >
            <span>📥</span>
            <span>{downloading ? 'Gerando Imagem...' : 'Baixar Comprovante em PNG'}</span>
          </button>

          <button
            type="button"
            className="voucher-btn-secondary"
            onClick={handleShare}
          >
            <span>🔗</span>
            <span>Compartilhar ou Copiar Código</span>
          </button>

          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noreferrer"
              className="voucher-btn-whatsapp"
              onClick={() => {
                if (voucher.businessId) {
                  trackMobileEvent({
                    businessId: voucher.businessId,
                    eventType: 'whatsapp',
                  });
                }
              }}
            >
              <span>💬</span>
              <span>Apresentar pelo WhatsApp da Empresa</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function BusinessDetailModal({
  slug,
  onClose,
  onZoomLogo,
  isFavorited,
  onToggleFavorite,
  onRefer,
  onShareExperience,
  initialTab,
  memberUser,
  onOpenMemberLogin,
  onOpenVoucherModal,
  onRequestRedeemWithLogin,
  onBusinessViewsUpdated,
}: {
  slug: string | null;
  onClose: () => void;
  onZoomLogo?: (url: string, name: string, backgroundColor?: string | null) => void;
  isFavorited?: boolean;
  onToggleFavorite?: (slug: string, name?: string) => void;
  onRefer?: (name: string, slug: string) => void;
  onShareExperience?: (slug: string) => void;
  initialTab?: 'sobre' | 'selos' | 'servicos' | 'fotos' | 'beneficio' | 'comentarios' | 'localizacao';
  memberUser?: { id: string; name: string; email: string } | null;
  onOpenMemberLogin?: () => void;
  onOpenVoucherModal?: (voucher: MobileBenefitRedemption) => void;
  onRequestRedeemWithLogin?: (
    benefit: MobileBenefitItem,
    businessName: string,
    businessSlug: string,
    businessId?: string,
    businessWhatsapp?: string | null
  ) => void;
  onBusinessViewsUpdated?: (businessId: string, viewsCount: number) => void;
}) {
  const [detail, setDetail] = useState<MobileBusinessDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pullState, setPullState] = useState<'idle' | 'pulling' | 'ready'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [isAnuncioOpen, setIsAnuncioOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'sobre' | 'selos' | 'servicos' | 'fotos' | 'beneficio' | 'comentarios' | 'localizacao'>(
    initialTab || 'sobre'
  );
  const [activePhotoIndex, setActivePhotoIndex] = useState<number | null>(null);
  const [zoomedSeal, setZoomedSeal] = useState<MobileSealDialogInfo | null>(null);
  const [zoomedPerson, setZoomedPerson] = useState<{ url: string; name: string; subtitle?: string | null } | null>(null);

  const guideServiceRef = useRef(createMobileGuideService());
  const detailScrollRef = useRef<HTMLDivElement | null>(null);
  const touchPullRef = useRef<{ x: number; y: number } | null>(null);
  const pullDistanceRef = useRef(0);
  const loadRequestIdRef = useRef(0);
  const activeOpenCycleRef = useRef<{ slug: string; cycleId: string } | null>(null);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const loadDetailAndTrack = async (targetSlug: string, forceNewViewCycle = false) => {
    const requestId = ++loadRequestIdRef.current;
    if (forceNewViewCycle) {
      setIsRefreshing(true);
    } else {
      setLoading(true);
      setError(null);
    }

    try {
      const cycleForRequest =
        forceNewViewCycle || activeOpenCycleRef.current?.slug !== targetSlug
          ? createFreshMobileCycleId()
          : activeOpenCycleRef.current.cycleId;
      activeOpenCycleRef.current = { slug: targetSlug, cycleId: cycleForRequest };

      // Ao atualizar manualmente com a empresa já carregada, registra +1 visualização antes de buscar os dados frescos
      let preTrackRes: Awaited<ReturnType<typeof trackMobileEvent>> | null = null;
      if (forceNewViewCycle && detail?.business_id) {
        resetMobileCycleId(detail.business_id);
        preTrackRes = await trackMobileEvent({
          businessId: detail.business_id,
          eventType: 'view',
          city: detail.city,
          state: detail.state,
          cycleId: cycleForRequest,
        });
        if (loadRequestIdRef.current !== requestId) return;
      }

      const data = await guideServiceRef.current.loadBusinessDetail(targetSlug);
      if (loadRequestIdRef.current !== requestId) return;

      if (!data) {
        if (!forceNewViewCycle) {
          setError('Empresa não encontrada ou temporariamente indisponível.');
        }
        return;
      }

      setDetail(data);

      if (data.business_id) {
        const trackRes =
          preTrackRes ??
          (await trackMobileEvent({
            businessId: data.business_id,
            eventType: 'view',
            city: data.city,
            state: data.state,
            cycleId: cycleForRequest,
          }));
        if (loadRequestIdRef.current !== requestId) return;

        const baseViews = typeof data.views_count === 'number' ? data.views_count : 0;
        const nextViews =
          typeof trackRes.viewsCount === 'number'
            ? Math.max(trackRes.viewsCount, baseViews)
            : trackRes.ok && !trackRes.deduplicated && !trackRes.skipped
              ? Math.max(1, baseViews + (preTrackRes ? 0 : 1))
              : data.views_count;

        if (typeof nextViews === 'number') {
          setDetail((prev) =>
            prev && prev.business_id === data.business_id
              ? { ...prev, views_count: Math.max(nextViews, prev.views_count ?? 0) }
              : prev
          );
          onBusinessViewsUpdated?.(data.business_id, nextViews);
        }
      }

      if (!forceNewViewCycle && initialTab === 'beneficio') {
        setTimeout(() => {
          document.getElementById('section-beneficio')?.scrollIntoView({ behavior: 'smooth' });
        }, 300);
      }
    } catch {
      if (loadRequestIdRef.current === requestId && !forceNewViewCycle) {
        setError('Não foi possível carregar os dados desta empresa.');
      }
    } finally {
      if (loadRequestIdRef.current === requestId) {
        setLoading(false);
        setIsRefreshing(false);
        pullDistanceRef.current = 0;
        setPullState('idle');
      }
    }
  };

  useEffect(() => {
    if (!slug) {
      loadRequestIdRef.current++;
      activeOpenCycleRef.current = null;
      if (detail?.business_id) {
        resetMobileCycleId(detail.business_id);
      }
      setDetail(null);
      setError(null);
      setIsAnuncioOpen(false);
      setIsRefreshing(false);
      pullDistanceRef.current = 0;
      setPullState('idle');
      setActiveTab('sobre');
      setActivePhotoIndex(null);
      setZoomedSeal(null);
      setZoomedPerson(null);
      return;
    }
    void loadDetailAndTrack(slug, false);
    return () => {
      activeOpenCycleRef.current = null;
    };
  }, [slug]);

  // Revalidação passiva (somente leitura) quando o usuário retorna ao app com a empresa aberta
  const refreshDetailCountsOnly = async (targetSlug: string) => {
    try {
      const fresh = await guideServiceRef.current.loadBusinessDetail(targetSlug);
      if (!fresh || slug !== targetSlug) return;
      setDetail((prev) => {
        if (!prev || prev.business_slug !== fresh.business_slug) return prev;
        const freshViews = typeof fresh.views_count === 'number' ? fresh.views_count : prev.views_count;
        return {
          ...prev,
          views_count: typeof freshViews === 'number' ? Math.max(freshViews, prev.views_count ?? 0) : prev.views_count,
        };
      });
      if (fresh.business_id && typeof fresh.views_count === 'number') {
        onBusinessViewsUpdated?.(fresh.business_id, fresh.views_count);
      }
    } catch {
      // Silencioso ao voltar para o app
    }
  };

  useForegroundResume(() => {
    if (slug && !loading && !isRefreshing) {
      void refreshDetailCountsOnly(slug);
    }
  }, Boolean(slug));

  const onDetailTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const scrollEl = detailScrollRef.current;
    if (!scrollEl || scrollEl.scrollTop <= 8) {
      touchPullRef.current = {
        x: e.touches[0]?.clientX ?? 0,
        y: e.touches[0]?.clientY ?? 0,
      };
    } else {
      touchPullRef.current = null;
    }
  };

  const onDetailTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    const start = touchPullRef.current;
    const scrollEl = detailScrollRef.current;
    if (!start || isRefreshing || loading || (scrollEl && scrollEl.scrollTop > 8)) return;
    const dy = (e.touches[0]?.clientY ?? 0) - start.y;
    const dx = Math.abs((e.touches[0]?.clientX ?? 0) - start.x);
    if (dy > 14 && dy > dx * 1.1) {
      pullDistanceRef.current = dy;
      const nextState = dy >= 34 ? 'ready' : 'pulling';
      setPullState((prev) => (prev === nextState ? prev : nextState));
    } else if (dy <= 4 && pullDistanceRef.current > 0) {
      pullDistanceRef.current = 0;
      setPullState((prev) => (prev === 'idle' ? prev : 'idle'));
    }
  };

  const finishDetailPull = (dy: number, dx: number) => {
    const scrollEl = detailScrollRef.current;
    const maxDy = Math.max(dy, pullDistanceRef.current);
    const pulledEnough = maxDy >= 34 && dx < 100;
    pullDistanceRef.current = 0;
    setPullState('idle');
    if (!isRefreshing && !loading && slug && (!scrollEl || scrollEl.scrollTop <= 8) && pulledEnough) {
      void loadDetailAndTrack(slug, true);
    }
  };

  const onDetailTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = touchPullRef.current;
    touchPullRef.current = null;
    if (!start) {
      pullDistanceRef.current = 0;
      setPullState('idle');
      return;
    }
    const endTouch = e.changedTouches[0];
    const dy = (endTouch?.clientY ?? 0) - start.y;
    const dx = Math.abs((endTouch?.clientX ?? 0) - start.x);
    finishDetailPull(dy, dx);
  };

  const onDetailTouchCancel = () => {
    const hadPull = Boolean(touchPullRef.current) && pullDistanceRef.current >= 34;
    touchPullRef.current = null;
    if (hadPull) {
      finishDetailPull(50, 0);
    } else {
      pullDistanceRef.current = 0;
      setPullState('idle');
    }
  };

  if (!slug) return null;

  const plan = normalizePlanCode(detail?.effective_plan_code);
  const isAcacia = plan === 'acacia';
  const isCompasso = plan === 'compasso';

  const locationText = [detail?.city, detail?.state].filter(Boolean).join(' - ');

  // Contatos
  const contacts = detail?.contacts ?? [];
  const whatsappContact =
    contacts.find((c) => c.type.toLowerCase().includes('whatsapp')) ||
    (detail?.responsible?.whatsapp
      ? { value: detail.responsible.whatsapp, label: 'WhatsApp', type: 'whatsapp', id: 'resp-wa' }
      : null);
  const phoneContact = contacts.find(
    (c) =>
      c.type.toLowerCase().includes('phone') ||
      c.type.toLowerCase().includes('telefone') ||
      c.type.toLowerCase().includes('celular')
  );
  const emailContact = contacts.find(
    (c) => c.type.toLowerCase().includes('email') || c.type.toLowerCase().includes('e-mail')
  );
  const instagramContact = contacts.find((c) => c.type.toLowerCase().includes('instagram'));
  const facebookContact = contacts.find((c) => c.type.toLowerCase().includes('facebook'));
  const linkedinContact = contacts.find((c) => c.type.toLowerCase().includes('linkedin'));
  const youtubeContact = contacts.find((c) => c.type.toLowerCase().includes('youtube'));
  const websiteContact = contacts.find(
    (c) =>
      c.type.toLowerCase().includes('site') ||
      c.type.toLowerCase().includes('web') ||
      c.type.toLowerCase().includes('url')
  );

  const cleanWaNumber = whatsappContact?.value ? whatsappContact.value.replace(/\D/g, '') : '';
  const waUrl = cleanWaNumber
    ? `https://wa.me/${cleanWaNumber.length <= 11 ? '55' + cleanWaNumber : cleanWaNumber}?text=${encodeURIComponent(
      `Olá! Vi sua empresa no app da Conexão Maçônica e gostaria de mais informações.`
    )}`
    : null;

  // Mídias
  const mediaList = detail?.media ?? [];
  const videoMedia = mediaList.find(
    (m) => m.media_type === 'video' || !isSafeImageCoverUrl(m.url)
  );
  const photoMedia = mediaList.filter(
    (m) => m !== videoMedia && m.media_type !== 'video' && isSafeImageCoverUrl(m.url)
  );

  const heroCoverUrl =
    (isSafeImageCoverUrl(detail?.cover_url) ? detail.cover_url : null) ||
    photoMedia[0]?.url ||
    null;

  return (
    <>
      <div
        className="modal-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Perfil da Empresa"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="business-detail-sheet"
          onTouchStart={onDetailTouchStart}
          onTouchMove={onDetailTouchMove}
          onTouchEnd={onDetailTouchEnd}
          onTouchCancel={onDetailTouchCancel}
        >
          <div className="detail-top-nav">
            <button
              type="button"
              className="modal-close-btn"
              onClick={onClose}
              aria-label="Fechar"
            >
              ✕
            </button>
            {detail && (
              <>
                <span className="detail-top-nav-title">{detail.business_name}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className={`top-nav-circle-action-btn ${isFavorited ? 'favorited' : ''}`}
                    title={isFavorited ? 'Remover dos favoritos' : 'Favoritar empresa'}
                    onClick={() => onToggleFavorite?.(detail.business_slug, detail.business_name)}
                    aria-label={isFavorited ? 'Remover dos favoritos' : 'Favoritar empresa'}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill={isFavorited ? '#ffffff' : 'none'}
                      stroke={isFavorited ? '#ffffff' : '#f3eedd'}
                      strokeWidth="2"
                      width="16"
                      height="16"
                    >
                      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="top-nav-circle-action-btn"
                    title="Indicar esta empresa"
                    onClick={() => onRefer?.(detail.business_name, detail.business_slug)}
                    aria-label="Indicar esta empresa"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="#f3eedd" strokeWidth="2" width="16" height="16">
                      <circle cx="18" cy="5" r="3" />
                      <circle cx="6" cy="12" r="3" />
                      <circle cx="18" cy="19" r="3" />
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="btn-ver-anuncio"
                    onClick={() => setIsAnuncioOpen(true)}
                    title="Ver anúncio com capa, contatos e traçar rota"
                  >
                    <span>🪧</span>
                    <span>Ver Anúncio</span>
                  </button>
                </div>
              </>
            )}
          </div>

          {(pullState !== 'idle' || isRefreshing) && (
            <div className="detail-pull-refresh-banner" role="status" aria-live="polite">
              {isRefreshing ? (
                <>
                  <span className="detail-pull-spinner" aria-hidden="true" />
                  <span>Atualizando empresa...</span>
                </>
              ) : (
                <span>
                  {pullState === 'ready' ? '↓ Solte para atualizar a empresa' : '↓ Puxe para atualizar'}
                </span>
              )}
            </div>
          )}

          <div
            ref={detailScrollRef}
            className="detail-scroll-container"
          >
            {loading && (
              <div style={{ padding: 48, textAlign: 'center', color: '#7a6e67' }}>
                <span className="pull-refresh-spinner" style={{ margin: '0 auto 16px' }} />
                <p style={{ margin: 0, fontWeight: 750, fontSize: '.9rem' }}>
                  Carregando perfil da empresa...
                </p>
              </div>
            )}

            {error && !loading && (
              <div style={{ padding: 32, textAlign: 'center' }}>
                <p style={{ color: '#8c2424', fontWeight: 750 }}>{error}</p>
                <button
                  type="button"
                  className="gps-action-btn"
                  style={{ marginTop: 12 }}
                  onClick={onClose}
                >
                  Voltar
                </button>
              </div>
            )}

            {detail && !loading && (
              <>
                {/* Capa com padrão visual de acordo com o plano (Acácia ganha hero bordô premium) */}
                <div
                  className={`detail-hero-banner hero-${plan} ${isAcacia ? 'hero-acacia-premium' : ''}`}
                  style={detail.cover_background_color ? { background: detail.cover_background_color } : undefined}
                >
                  {heroCoverUrl ? (
                    <img
                      src={heroCoverUrl}
                      alt=""
                      loading="lazy"
                      style={{
                        objectFit: detail.cover_fit_mode === 'contain' ? 'contain' : 'cover',
                        objectPosition: `center ${typeof detail.cover_offset_y === 'number' ? detail.cover_offset_y : 50}%`,
                        transform: typeof detail.cover_zoom === 'number' && detail.cover_zoom > 100 ? `scale(${detail.cover_zoom / 100})` : undefined,
                        transformOrigin: `center ${typeof detail.cover_offset_y === 'number' ? detail.cover_offset_y : 50}%`,
                      }}
                    />
                  ) : null}
                  <div className="detail-hero-overlay" />
                </div>

                {/* Informações da Marca e Cabeçalho: Bordô nobre para Acácia, Branco para Compasso e Esquadro */}
                <div className={`detail-header-card ${isAcacia ? 'header-card-acacia' : 'header-card-standard'}`}>
                  {/* Caixa Branca Centralizada da Logomarca */}
                  <div
                    className="detail-logo-white-box"
                    style={detail.logo_background_color ? { backgroundColor: detail.logo_background_color } : undefined}
                  >
                    {detail.logo_url ? (
                      <button
                        type="button"
                        className="detail-logo-inner-btn"
                        onClick={() => onZoomLogo?.(detail.logo_url!, detail.business_name, detail.logo_background_color)}
                        title="Toque para ampliar a logomarca"
                      >
                        <img
                          className="detail-logo-img"
                          src={detail.logo_url}
                          alt={detail.business_name}
                          style={{
                            transform: detail.logo_zoom && detail.logo_zoom !== 1 ? `scale(${detail.logo_zoom})` : undefined,
                            transformOrigin: `center ${detail.logo_offset_y ?? 50}%`,
                            objectPosition: `center ${detail.logo_offset_y ?? 50}%`,
                            objectFit: detail.logo_fit_mode || 'contain',
                          }}
                        />
                      </button>
                    ) : (
                      <div className="detail-logo-placeholder">
                        {detail.business_name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <h1 className="detail-company-title">{detail.business_name}</h1>

                  {detail.primary_category_name && (
                    <p className="detail-company-category">{detail.primary_category_name}</p>
                  )}

                  {/* Linha de Selos Horizontais Oficiais no Cabeçalho (igual ao Web: clicáveis para ampliar) */}
                  {(() => {
                    const pedraCatalog = resolveRecognitionEntry(detail.recognitions, 'pedra_fundamental');
                    const planCatalog = resolveRecognitionEntry(detail.recognitions, getPlanCatalogKey(plan));
                    const pedraHorizontalUrl = pedraCatalog?.compact_seal_url || PEDRA_FUNDAMENTAL_HORIZONTAL_SEAL;
                    const pedraFullUrl = pedraCatalog?.seal_url || PEDRA_FUNDAMENTAL_SEAL;
                    const planHorizontalUrl = planCatalog?.compact_seal_url || PLAN_HORIZONTAL_SEALS[plan];
                    const planFullUrl = planCatalog?.seal_url || PLAN_FULL_SEALS[plan];
                    const pedraDesc =
                      pedraCatalog?.description ||
                      'Condecoração histórica destinada às empresas fundadoras da Conexão Maçônica.';
                    const planTitle = planCatalog?.title || `Plano ${getPlanDisplayName(plan)}`;
                    const planDesc =
                      planCatalog?.description ||
                      `Identificação comercial das empresas ativas no Plano ${getPlanDisplayName(plan)}.`;

                    return (
                      <div className="detail-seals-header-row">
                        {detail.is_pedra_fundamental && (
                          <button
                            type="button"
                            className="header-horizontal-seal-btn"
                            title="Condecoração Especial Pedra Fundamental (Toque para ampliar)"
                            onClick={() =>
                              setZoomedSeal({
                                badgeLabel: 'Condecoração Histórica',
                                title: pedraCatalog?.title || 'Pedra Fundamental',
                                description: pedraDesc,
                                imageUrl: pedraFullUrl,
                                fallbackUrl: PEDRA_FUNDAMENTAL_FULL_FALLBACK,
                              })
                            }
                          >
                            <img
                              src={pedraHorizontalUrl}
                              alt="Pedra Fundamental"
                              className="header-seal-img"
                              onError={(e) => {
                                const img = e.currentTarget;
                                if (img.getAttribute('data-fb') !== '1') {
                                  img.setAttribute('data-fb', '1');
                                  img.src = PEDRA_FUNDAMENTAL_HORIZONTAL_FALLBACK;
                                }
                              }}
                            />
                          </button>
                        )}

                        <button
                          type="button"
                          className="header-horizontal-seal-btn"
                          title={`${planTitle} (Toque para ampliar)`}
                          onClick={() =>
                            setZoomedSeal({
                              badgeLabel: 'Plano Comercial',
                              title: planTitle,
                              description: planDesc,
                              imageUrl: planFullUrl,
                              fallbackUrl: PLAN_FULL_FALLBACKS[plan],
                            })
                          }
                        >
                          <img
                            src={planHorizontalUrl}
                            alt={planTitle}
                            className="header-seal-img"
                            onError={(e) => {
                              const img = e.currentTarget;
                              if (img.getAttribute('data-fb') !== '1') {
                                img.setAttribute('data-fb', '1');
                                img.src = PLAN_HORIZONTAL_FALLBACKS[plan];
                              }
                            }}
                          />
                        </button>

                        {detail.is_verified && (
                          <span
                            className="header-verified-badge"
                            title="Empresa Verificada pela curadoria Conexão Maçônica"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              width="12"
                              height="12"
                              aria-hidden="true"
                            >
                              <path
                                d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                                fill="currentColor"
                                fillOpacity="0.2"
                              />
                              <path d="m9 12 2 2 4-4" />
                            </svg>
                            <span>VERIFICADA</span>
                          </span>
                        )}
                        {plan === 'acacia' &&
                          (detail.certifications || []).map((cert) => (
                            <button
                              key={cert.id}
                              type="button"
                              className="header-certification-btn"
                              title="Certificação (Toque para ampliar)"
                              aria-label="Ampliar certificação da empresa"
                              onClick={() =>
                                setZoomedSeal({
                                  badgeLabel: 'Certificação de mercado',
                                  title: `Certificação de ${detail.business_name}`,
                                  description: 'Certificação de mercado conquistada pela empresa.',
                                  imageUrl: cert.url,
                                })
                              }
                            >
                              <img
                                src={cert.url}
                                alt={`Certificação de ${detail.business_name}`}
                                className="header-certification-img"
                                style={{ transform: `scale(${Math.min(3, Math.max(1, (cert.zoom_percent || 100) / 100))})` }}
                              />
                            </button>
                          ))}
                      </div>
                    );
                  })()}

                  {/* Responsável + Loja Maçônica no Cabeçalho (igual ao web/mobile) */}
                  {(detail.responsible?.name || detail.lodge_name) && (
                    <div className="header-responsible-lodge-line">
                      {detail.responsible?.name && (
                        <span>
                          Responsável: <strong>{detail.responsible.community_label ? `${detail.responsible.community_label} ` : 'Ir.∴ '}{detail.responsible.name}</strong>
                        </span>
                      )}
                      {detail.lodge_name && (
                        <span className="header-lodge-span">
                          <span>🏛️</span>
                          <span>Loja: <strong>{detail.lodge_name}</strong></span>
                        </span>
                      )}
                    </div>
                  )}

                  {locationText && (
                    <p className="header-location-line">{locationText}</p>
                  )}

                  <div className="detail-views-badge" title="Total de visualizações da página">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="14" height="14">
                      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    <span>
                      {typeof detail.views_count === 'number' && detail.views_count > 0 ? detail.views_count : 1}{' '}
                      {(detail.views_count ?? 1) === 1 ? 'visualização' : 'visualizações'}
                    </span>
                  </div>
                </div>

                {/* Ações de Contato Direto */}
                <div className="detail-actions-group">
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="whatsapp-primary-btn"
                      onClick={() => {
                        if (detail.business_id) {
                          trackMobileEvent({
                            businessId: detail.business_id,
                            eventType: 'whatsapp',
                            city: detail.city,
                            state: detail.state,
                          });
                        }
                      }}
                    >
                      <span>💬</span>
                      <span>Falar no WhatsApp</span>
                    </a>
                  )}

                  <div className="detail-fraternal-actions-row">
                    <button
                      type="button"
                      className="btn-indicar-fraterno"
                      onClick={() => {
                        if (detail.business_id) {
                          trackMobileEvent({
                            businessId: detail.business_id,
                            eventType: 'share',
                            city: detail.city,
                            state: detail.state,
                          });
                        }
                        onRefer?.(detail.business_name, detail.business_slug);
                      }}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="#d4af37" strokeWidth="2" width="18" height="18">
                        <circle cx="18" cy="5" r="3" />
                        <circle cx="6" cy="12" r="3" />
                        <circle cx="18" cy="19" r="3" />
                        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                      </svg>
                      <div className="btn-indicar-text">
                        <strong>Indicar Empresa</strong>
                        <small>Gerar link com seu nome</small>
                      </div>
                    </button>

                    <button
                      type="button"
                      className={`btn-favoritar-fraterno ${isFavorited ? 'favorited' : ''}`}
                      onClick={() => onToggleFavorite?.(detail.business_slug, detail.business_name)}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill={isFavorited ? '#e11d48' : 'none'}
                        stroke={isFavorited ? '#e11d48' : '#4b161b'}
                        strokeWidth="2"
                        width="18"
                        height="18"
                      >
                        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                      </svg>
                      <div className="btn-favoritar-text">
                        <strong>{isFavorited ? 'Favoritada' : 'Favoritar'}</strong>
                        <small>{isFavorited ? 'Salva na sua lista' : 'Salvar nos favoritos'}</small>
                      </div>
                    </button>
                  </div>

                  <div className="contacts-grid">
                    {phoneContact && (
                      <a
                        href={`tel:${phoneContact.value.replace(/\D/g, '')}`}
                        className="contact-item-btn"
                        onClick={() => {
                          if (detail.business_id) {
                            trackMobileEvent({
                              businessId: detail.business_id,
                              eventType: 'phone',
                              city: detail.city,
                              state: detail.state,
                            });
                          }
                        }}
                      >
                        <span>📞</span>
                        <span>Ligar</span>
                      </a>
                    )}
                    {emailContact && (
                      <a href={`mailto:${emailContact.value}`} className="contact-item-btn">
                        <span>✉️</span>
                        <span>E-mail</span>
                      </a>
                    )}
                    {instagramContact && (
                      <a
                        href={resolveSocialLink(instagramContact.value, 'instagram')}
                        target="_blank"
                        rel="noreferrer"
                        className="contact-item-btn"
                        onClick={() => {
                          if (detail.business_id) {
                            trackMobileEvent({
                              businessId: detail.business_id,
                              eventType: 'instagram',
                              city: detail.city,
                              state: detail.state,
                            });
                          }
                        }}
                      >
                        <span>📸</span>
                        <span>Instagram</span>
                      </a>
                    )}
                    {websiteContact && (
                      <a
                        href={resolveSocialLink(websiteContact.value, 'website')}
                        target="_blank"
                        rel="noreferrer"
                        className="contact-item-btn"
                        onClick={() => {
                          if (detail.business_id) {
                            trackMobileEvent({
                              businessId: detail.business_id,
                              eventType: 'website',
                              city: detail.city,
                              state: detail.state,
                            });
                          }
                        }}
                      >
                        <span>🌐</span>
                        <span>Site Oficial</span>
                      </a>
                    )}
                    {facebookContact && (
                      <a
                        href={resolveSocialLink(facebookContact.value, 'facebook')}
                        target="_blank"
                        rel="noreferrer"
                        className="contact-item-btn"
                      >
                        <span>📘</span>
                        <span>Facebook</span>
                      </a>
                    )}
                    {linkedinContact && (
                      <a
                        href={resolveSocialLink(linkedinContact.value, 'linkedin')}
                        target="_blank"
                        rel="noreferrer"
                        className="contact-item-btn"
                      >
                        <span>💼</span>
                        <span>LinkedIn</span>
                      </a>
                    )}
                    {youtubeContact && (
                      <a
                        href={resolveSocialLink(youtubeContact.value, 'youtube')}
                        target="_blank"
                        rel="noreferrer"
                        className="contact-item-btn"
                      >
                        <span>▶️</span>
                        <span>YouTube</span>
                      </a>
                    )}
                    {hasPhysicalAddress(detail) && (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                          `${detail.business_name} ${detail.address || ''} ${detail.city || ''}`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="contact-item-btn"
                        onClick={() => {
                          if (detail.business_id) {
                            trackMobileEvent({
                              businessId: detail.business_id,
                              eventType: 'route',
                              city: detail.city,
                              state: detail.state,
                            });
                          }
                        }}
                      >
                        <span>📍</span>
                        <span>Como Chegar</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* Barra de Navegação Interna com Abas */}
                <div className="profile-tabs-bar" role="tablist">
                  <button
                    type="button"
                    className={`profile-tab-btn ${activeTab === 'sobre' ? 'active' : ''}`}
                    onClick={() => {
                      setActiveTab('sobre');
                      document.getElementById('section-sobre')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  >
                    Sobre
                  </button>
                  <button
                    type="button"
                    className={`profile-tab-btn ${activeTab === 'selos' ? 'active' : ''}`}
                    onClick={() => {
                      setActiveTab('selos');
                      document.getElementById('section-selos')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  >
                    Selos
                  </button>
                  {(detail.responsible || detail.lodge_name) && (
                    <button
                      type="button"
                      className={`profile-tab-btn ${activeTab === 'servicos' ? 'active' : ''}`}
                      onClick={() => {
                        document.getElementById('section-responsavel')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                    >
                      Responsável
                    </button>
                  )}
                  {detail.services.length > 0 && (
                    <button
                      type="button"
                      className={`profile-tab-btn ${activeTab === 'servicos' ? 'active' : ''}`}
                      onClick={() => {
                        setActiveTab('servicos');
                        document.getElementById('section-servicos')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                    >
                      Serviços
                    </button>
                  )}
                  {photoMedia.length > 0 && (
                    <button
                      type="button"
                      className={`profile-tab-btn ${activeTab === 'fotos' ? 'active' : ''}`}
                      onClick={() => {
                        setActiveTab('fotos');
                        document.getElementById('section-fotos')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                    >
                      Fotos & Vídeo
                    </button>
                  )}
                  {detail.benefits.length > 0 && (
                    <button
                      type="button"
                      className={`profile-tab-btn ${activeTab === 'beneficio' ? 'active' : ''}`}
                      onClick={() => {
                        setActiveTab('beneficio');
                        document.getElementById('section-beneficio')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                    >
                      Benefícios ({detail.benefits.length})
                    </button>
                  )}
                  <button
                    type="button"
                    className={`profile-tab-btn ${activeTab === 'comentarios' ? 'active' : ''}`}
                    onClick={() => {
                      setActiveTab('comentarios');
                      document.getElementById('section-comentarios')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  >
                    Comentários
                  </button>
                  {hasPhysicalAddress(detail) && (
                    <button
                      type="button"
                      className={`profile-tab-btn ${activeTab === 'localizacao' ? 'active' : ''}`}
                      onClick={() => {
                        setActiveTab('localizacao');
                        document.getElementById('section-localizacao')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                    >
                      Localização
                    </button>
                  )}
                </div>

                {/* 1. SOBRE A EMPRESA (Vem logo após os contatos e abas) */}
                <div id="section-sobre" className="detail-section-block">
                  <h3 className="detail-section-title">Sobre a Empresa</h3>
                  <MobileFormattedText
                    content={
                      detail.description ||
                      'Empresa participante da rede Conexão Maçônica, comprometida com a ética, qualidade no atendimento e pontualidade em seus serviços.'
                    }
                    className="detail-about-formatted"
                  />
                </div>

                {/* 2. CARD COM OS SELOS OFICIAIS (Grandes e Clicáveis para Ampliar, igual ao Web) */}
                {(() => {
                  const pedraCatalog = resolveRecognitionEntry(detail.recognitions, 'pedra_fundamental');
                  const planCatalog = resolveRecognitionEntry(detail.recognitions, getPlanCatalogKey(plan));
                  const pedraSealUrl = pedraCatalog?.seal_url || PEDRA_FUNDAMENTAL_SEAL;
                  const planSealUrl = planCatalog?.seal_url || PLAN_FULL_SEALS[plan];
                  const pedraTitle = pedraCatalog?.title || 'Pedra Fundamental';
                  const pedraDesc =
                    pedraCatalog?.description ||
                    'Reconhecimento para as empresas que participam do início do projeto. Identificação e reconhecimento especial dentro da plataforma.';
                  const planTitle = planCatalog?.title || `Plano ${getPlanDisplayName(plan)}`;
                  const planDesc =
                    planCatalog?.description ||
                    `Identificação comercial das empresas ativas no Plano ${getPlanDisplayName(plan)}.`;

                  return (
                    <div id="section-selos" className="detail-section-block">
                      <h3 className="detail-section-title">Selos & Reconhecimentos</h3>
                      <div className="seals-catalog-card">
                        <div className="seals-grid-clean">
                          {/* Selo Pedra Fundamental (se for) */}
                          {detail.is_pedra_fundamental && (
                            <button
                              type="button"
                              className="seal-clean-card-btn"
                              title={`${pedraTitle} — Toque para ampliar`}
                              onClick={() =>
                                setZoomedSeal({
                                  badgeLabel: 'Condecoração Histórica',
                                  title: pedraTitle,
                                  description: pedraDesc,
                                  imageUrl: pedraSealUrl,
                                  fallbackUrl: PEDRA_FUNDAMENTAL_FULL_FALLBACK,
                                })
                              }
                            >
                              <img
                                src={pedraSealUrl}
                                alt={pedraTitle}
                                className="seal-clean-img"
                                onError={(e) => {
                                  const img = e.currentTarget;
                                  if (img.getAttribute('data-fb') !== '1') {
                                    img.setAttribute('data-fb', '1');
                                    img.src = PEDRA_FUNDAMENTAL_FULL_FALLBACK;
                                  }
                                }}
                              />
                              <span className="seal-clean-caption">{pedraTitle}</span>
                              <span className="seal-clean-zoom-hint">Toque para ampliar</span>
                            </button>
                          )}

                          {/* Selo do Plano */}
                          <button
                            type="button"
                            className="seal-clean-card-btn"
                            title={`${planTitle} — Toque para ampliar`}
                            onClick={() =>
                              setZoomedSeal({
                                badgeLabel: 'Plano Comercial',
                                title: planTitle,
                                description: planDesc,
                                imageUrl: planSealUrl,
                                fallbackUrl: PLAN_FULL_FALLBACKS[plan],
                              })
                            }
                          >
                            <img
                              src={planSealUrl}
                              alt={planTitle}
                              className="seal-clean-img"
                              onError={(e) => {
                                const img = e.currentTarget;
                                if (img.getAttribute('data-fb') !== '1') {
                                  img.setAttribute('data-fb', '1');
                                  img.src = PLAN_FULL_FALLBACKS[plan];
                                }
                              }}
                            />
                            <span className="seal-clean-caption">{planTitle}</span>
                            <span className="seal-clean-zoom-hint">Toque para ampliar</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* 2B. CERTIFICAÇÕES DE MERCADO (ISO etc.) — exclusivo Plano Acácia, ampliáveis ao toque */}
                {plan === 'acacia' && (detail.certifications || []).length > 0 && (
                  <div id="section-certificacoes" className="detail-section-block">
                    <h3 className="detail-section-title">Certificações</h3>
                    <div className="seals-catalog-card">
                      <div className="seals-grid-clean">
                        {(detail.certifications || []).map((cert) => (
                          <button
                            key={cert.id}
                            type="button"
                            className="seal-clean-card-btn"
                            title="Toque para ampliar"
                            aria-label="Ampliar certificação da empresa"
                            onClick={() =>
                              setZoomedSeal({
                                badgeLabel: 'Certificação de mercado',
                                title: `Certificação de ${detail.business_name}`,
                                description: 'Certificação de mercado conquistada pela empresa.',
                                imageUrl: cert.url,
                              })
                            }
                          >
                            <span className="certification-card-tile">
                              <img
                                src={cert.url}
                                alt={`Certificação de ${detail.business_name}`}
                                className="certification-card-img"
                                style={{ transform: `scale(${Math.min(3, Math.max(1, (cert.zoom_percent || 100) / 100))})` }}
                              />
                            </span>
                            <span className="seal-clean-zoom-hint">Toque para ampliar</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. CARD DO RESPONSÁVEL (Título "Responsável", foto ampliável ao clicar, título Ir./Cunhada/Sobrinho, loja e telefone) */}
                {(detail.responsible || detail.lodge_name) && (
                  <div id="section-responsavel" className="detail-section-block">
                    <h3 className="detail-section-title">Responsável</h3>
                    <div className="responsible-card-enhanced">
                      <div className="responsible-header-flex">
                        {detail.responsible?.avatar_url ? (
                          <button
                            type="button"
                            className="responsible-avatar-wrapper responsible-avatar-clickable"
                            title="Toque para ampliar a foto do responsável"
                            aria-label="Ampliar foto do responsável"
                            onClick={() =>
                              setZoomedPerson({
                                url: detail.responsible!.avatar_url!,
                                name: `${detail.responsible?.community_label ? `${detail.responsible.community_label} ` : 'Ir∴ '}${detail.responsible?.name || 'Responsável'}`,
                                subtitle: [
                                  detail.responsible?.business_role,
                                  detail.lodge_name ? `Loja: ${detail.lodge_name}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' • '),
                              })
                            }
                          >
                            <img
                              src={detail.responsible.avatar_url}
                              alt={detail.responsible.name || 'Responsável'}
                              className="responsible-avatar-img"
                            />
                            <span className="responsible-zoom-pill" aria-hidden="true">🔍</span>
                          </button>
                        ) : (
                          <div className="responsible-avatar-wrapper">
                            <span>{detail.responsible?.name ? detail.responsible.name.charAt(0).toUpperCase() : '🏛️'}</span>
                          </div>
                        )}
                        <div className="responsible-meta-box">
                          <h4 className="responsible-title-name">
                            {detail.responsible?.community_label ? `${detail.responsible.community_label} ` : 'Ir∴ '}
                            {detail.responsible?.name || 'Irmão Responsável'}
                          </h4>
                          {detail.responsible?.business_role && (
                            <span className="responsible-role-tag">{detail.responsible.business_role}</span>
                          )}
                          {detail.lodge_name && (
                            <span className="responsible-lodge-line">
                              <span>🏛️</span>
                              <span>Loja: {detail.lodge_name}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {detail.responsible?.whatsapp && (
                        <div className="responsible-contact-line">
                          <a
                            href={`https://wa.me/${detail.responsible.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(
                              `Olá ${detail.responsible.community_label || 'Ir∴'} ${detail.responsible.name || ''}, vi seu contato no aplicativo da Conexão Maçônica.`
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="responsible-phone-btn"
                          >
                            <span>📞</span>
                            <span>Contato Pessoal: {detail.responsible.whatsapp}</span>
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 4. SERVIÇOS & SOLUÇÕES (Apresentação melhorada com cartões e solicitação de orçamento) */}
                {(isAcacia || isCompasso) && detail.services.length > 0 && (
                  <div id="section-servicos" className="detail-section-block">
                    <h3 className="detail-section-title">Serviços & Soluções</h3>
                    <div className="services-grid-enhanced">
                      {detail.services.map((svc, idx) => {
                        const serviceTitle = svc.title || svc.name || `Serviço ${idx + 1}`;
                        const priceLabel =
                          svc.price !== undefined && svc.price > 0
                            ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(svc.price)
                            : svc.price_info || '';
                        return (
                          <div className="service-card-enhanced" key={svc.id || `${serviceTitle}-${idx}`}>
                            <div className="service-header-row">
                              <h4 className="service-card-title">{serviceTitle}</h4>
                              {priceLabel && (svc.action_url ? (
                                requestsVehiclePlate(svc.action_url) ? (
                                  <VehiclePlateProposal url={svc.action_url} label={priceLabel} className="service-card-price" />
                                ) : <a className="service-card-price" href={new URL(svc.action_url, 'https://www.conexaomaconica.com.br').href} target="_blank" rel="noopener noreferrer">{priceLabel}</a>
                              ) : <span
                                className="service-card-price"
                                style={
                                  svc.price !== undefined && svc.price > 0
                                    ? undefined
                                    : { background: '#f5f0e6', borderColor: '#e1d5c5', color: '#685950' }
                                }
                              >
                                {priceLabel}
                              </span>)}
                            </div>
                            {svc.description && (
                              <MobileFormattedText content={svc.description} className="service-card-desc" />
                            )}
                            {svc.image_url && (
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomedPerson({
                                    url: svc.image_url!,
                                    name: serviceTitle,
                                    subtitle: priceLabel,
                                  })
                                }
                                style={{
                                  marginTop: 8,
                                  width: '100%',
                                  padding: 4,
                                  borderRadius: 12,
                                  overflow: 'hidden',
                                  border: '1px solid #e1d5c5',
                                  background: '#faf7f2',
                                  cursor: 'pointer',
                                  position: 'relative',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                                title="Toque para ampliar a imagem do serviço"
                              >
                                <img
                                  src={svc.image_url}
                                  alt={serviceTitle}
                                  loading="lazy"
                                  style={{ width: '100%', height: 'auto', maxHeight: 340, objectFit: 'contain', display: 'block', borderRadius: 8 }}
                                />
                                <span
                                  style={{
                                    position: 'absolute',
                                    bottom: 10,
                                    right: 10,
                                    background: 'rgba(20, 10, 12, 0.78)',
                                    color: '#fff',
                                    fontSize: '.68rem',
                                    fontWeight: 700,
                                    padding: '3px 8px',
                                    borderRadius: 8,
                                  }}
                                >
                                  🔍 Ampliar
                                </span>
                              </button>
                            )}
                            {waUrl && (
                              <a
                                href={`${waUrl}&text=${encodeURIComponent(`Olá! Gostaria de um orçamento para o serviço "${serviceTitle}".`)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="service-quote-btn"
                                onClick={() => {
                                  if (detail.business_id) {
                                    trackMobileEvent({
                                      businessId: detail.business_id,
                                      eventType: 'whatsapp',
                                      city: detail.city,
                                      state: detail.state,
                                    });
                                  }
                                }}
                              >
                                <span>💬</span>
                                <span>Solicitar Orçamento no WhatsApp</span>
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 5. GALERIA DE FOTOS COM ZOOM E SWIPE */}
                {(isAcacia || isCompasso) && photoMedia.length > 0 && (
                  <div id="section-fotos" className="detail-section-block">
                    <h3 className="detail-section-title">Galeria de Fotos</h3>
                    <p style={{ margin: '0 0 10px', fontSize: '.78rem', color: '#7a6e67' }}>
                      Toque em qualquer foto para ampliar e arrastar para o lado.
                    </p>
                    <div className="gallery-scroll-row">
                      {photoMedia.map((photo, index) => (
                        <div
                          className="gallery-thumb-item"
                          key={photo.id || photo.url}
                          onClick={() => setActivePhotoIndex(index)}
                          style={{ cursor: 'pointer' }}
                          role="button"
                          tabIndex={0}
                        >
                          <img src={photo.url} alt={photo.title || detail.business_name} loading="lazy" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 6. BENEFÍCIOS E OFERTAS EXCLUSIVAS */}
                {detail.benefits.length > 0 && (
                  <div id="section-beneficio" className="detail-section-block">
                    <div className="detail-benefits-container">
                      <div className="detail-benefits-header">
                        <span className="detail-benefit-badge">✨ Clube de Vantagens Fraterno</span>
                        <h3 className="detail-section-title" style={{ marginTop: 6, marginBottom: 4 }}>
                          Benefícios e Ofertas Exclusivas
                        </h3>
                        <p style={{ margin: 0, fontSize: '.82rem', color: '#685950' }}>
                          Condições especiais para membros da rede e familiares. Resgate seu cupom e apresente no estabelecimento.
                        </p>
                      </div>

                      <div className="benefits-cards-grid">
                        {detail.benefits.map((b) => {
                          const voucher = getRedeemedBenefit(b.id);
                          const isRedeemed = Boolean(voucher);

                          return (
                            <div key={b.id || b.title} className="mobile-benefit-card">
                              <div className="mobile-benefit-header">
                                <div className="mobile-benefit-tags">
                                  <span className="mobile-benefit-tag">
                                    🏷️ {formatBenefitBadgeLabel(b.badge_text, b.benefit_type)}
                                  </span>
                                </div>
                                {b.discount_percentage ? (
                                  <span className="mobile-benefit-discount-pill">
                                    {b.discount_percentage}% Desconto
                                  </span>
                                ) : null}
                              </div>

                              <h4 className="mobile-benefit-title">{b.title}</h4>
                              {b.description && (
                                <p className="mobile-benefit-desc">{b.description}</p>
                              )}
                              {b.external_url && (
                                <a
                                  href={/^https?:\/\//i.test(b.external_url) ? b.external_url : `https://${b.external_url}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    marginTop: 6,
                                    fontSize: '.78rem',
                                    fontWeight: 700,
                                    color: '#E7C65D',
                                    textDecoration: 'underline',
                                  }}
                                >
                                  <span>🔗</span>
                                  <span>Acessar link do benefício</span>
                                </a>
                              )}

                              <div className="mobile-benefit-footer">
                                <div className="mobile-benefit-status">
                                  {isRedeemed ? (
                                    <span className="benefit-code-badge">
                                      ✓ Código: <b>{voucher?.code}</b>
                                    </span>
                                  ) : (
                                    <span className="benefit-hint-text">
                                      Código pessoal gerado no resgate
                                    </span>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  className={`benefit-redeem-btn ${isRedeemed ? 'redeemed' : ''}`}
                                  onClick={() => {
                                    if (isRedeemed && voucher) {
                                      onOpenVoucherModal?.(voucher);
                                      return;
                                    }
                                    if (!memberUser) {
                                      if (onRequestRedeemWithLogin) {
                                        onRequestRedeemWithLogin(
                                          b,
                                          detail.business_name,
                                          detail.business_slug,
                                          detail.business_id,
                                          whatsappContact?.value || null
                                        );
                                      } else if (onOpenMemberLogin) {
                                        onOpenMemberLogin();
                                      }
                                      return;
                                    }
                                    const newVoucher = redeemBenefit({
                                      benefit: b,
                                      businessName: detail.business_name,
                                      businessSlug: detail.business_slug,
                                      businessId: detail.business_id,
                                      businessWhatsapp: whatsappContact?.value || null,
                                      user: memberUser,
                                    });
                                    if (detail.business_id) {
                                      trackMobileEvent({
                                        businessId: detail.business_id,
                                        eventType: 'view',
                                        city: detail.city,
                                        state: detail.state,
                                      });
                                    }
                                    onOpenVoucherModal?.(newVoucher);
                                  }}
                                >
                                  <span>{isRedeemed ? 'Ver Comprovante' : 'Resgatar Benefício'}</span>
                                  <span>{isRedeemed ? '🎫' : '⚡'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* 7. VÍDEO DE APRESENTAÇÃO INSTITUCIONAL (Plano Acácia) */}
                {isAcacia && videoMedia && (() => {
                  const parsedVideo = parseInstitutionalVideoUrl(videoMedia.url);
                  if (!parsedVideo) return null;
                  return (
                    <div className="detail-section-block">
                      <h3 className="detail-section-title">Apresentação Institucional</h3>
                      {parsedVideo.kind === 'youtube' ? (
                        Capacitor.getPlatform() === 'ios' ? (
                          <a
                            href={parsedVideo.watchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="detail-video-wrapper detail-video-youtube-wrapper detail-video-ios-card"
                            aria-label={`Assistir vídeo institucional de ${detail.business_name} no YouTube`}
                          >
                            <div className="detail-video-iframe-box">
                              <img
                                src={parsedVideo.thumbnailUrl}
                                alt={videoMedia.title || `Vídeo institucional — ${detail.business_name}`}
                                className="detail-video-thumb-img"
                                loading="lazy"
                              />
                              <span className="detail-video-play-overlay" aria-hidden="true">
                                ▶
                              </span>
                            </div>
                            <div className="detail-video-external-bar">
                              <span className="detail-video-external-link">
                                <span>▶️</span>
                                <span>Assistir no YouTube</span>
                              </span>
                            </div>
                          </a>
                        ) : (
                          <div className="detail-video-wrapper detail-video-youtube-wrapper">
                            <div className="detail-video-iframe-box">
                              <iframe
                                src={parsedVideo.embedUrl}
                                title={videoMedia.title || `Apresentação Institucional — ${detail.business_name}`}
                                className="detail-video-iframe"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                referrerPolicy="strict-origin-when-cross-origin"
                                allowFullScreen
                              />
                            </div>
                            <div className="detail-video-external-bar">
                              <a
                                href={parsedVideo.watchUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="detail-video-external-link"
                              >
                                <span>▶️</span>
                                <span>Assistir no YouTube</span>
                              </a>
                            </div>
                          </div>
                        )
                      ) : parsedVideo.kind === 'direct' ? (
                        <div className="detail-video-wrapper">
                          <video
                            src={parsedVideo.src}
                            controls
                            playsInline
                            preload="metadata"
                            className="detail-video-player"
                          />
                        </div>
                      ) : (
                        <div className="detail-video-wrapper detail-video-external-only">
                          <a
                            href={parsedVideo.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="detail-video-external-link"
                          >
                            <span>▶️</span>
                            <span>Assistir Vídeo Institucional</span>
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* 7B. EVENTOS DA EMPRESA */}
                {(detail.events || []).length > 0 && (
                  <div id="section-eventos-empresa" className="detail-section-block">
                    <h3 className="detail-section-title">Eventos da Empresa</h3>
                    <div className="services-grid-enhanced">
                      {(detail.events || []).map((ev, idx) => {
                        const startDate = ev.starts_at ? new Date(ev.starts_at) : null;
                        const startLabel =
                          startDate && !Number.isNaN(startDate.getTime())
                            ? startDate.toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : ev.starts_at || null;
                        return (
                          <div className="service-card-enhanced" key={ev.id || `ev-${idx}`}>
                            {ev.cover_image_url && (
                              <div
                                style={{
                                  marginBottom: 8,
                                  borderRadius: 10,
                                  overflow: 'hidden',
                                  border: '1px solid #e1d5c5',
                                  background: '#faf7f2',
                                }}
                              >
                                <img
                                  src={ev.cover_image_url}
                                  alt={ev.title}
                                  loading="lazy"
                                  style={{ width: '100%', height: 'auto', maxHeight: 240, objectFit: 'contain', display: 'block' }}
                                />
                              </div>
                            )}
                            <h4 className="service-card-title">{ev.title}</h4>
                            {startLabel && (
                              <div style={{ fontSize: '.76rem', fontWeight: 700, color: '#4b161b', marginTop: 4 }}>
                                📅 {startLabel}
                              </div>
                            )}
                            {ev.location_name && (
                              <div style={{ fontSize: '.76rem', color: '#685950', marginTop: 2 }}>
                                📍 {ev.location_name}
                              </div>
                            )}
                            {ev.description && (
                              <p className="service-card-desc" style={{ whiteSpace: 'pre-line', marginTop: 6 }}>
                                {ev.description}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 7C. PUBLICAÇÕES & NOVIDADES DA EMPRESA */}
                {(detail.posts || []).length > 0 && (
                  <div id="section-publicacoes-empresa" className="detail-section-block">
                    <h3 className="detail-section-title">Publicações &amp; Novidades</h3>
                    <div className="services-grid-enhanced">
                      {(detail.posts || []).map((post, idx) => {
                        const pubDate = post.published_at ? new Date(post.published_at) : null;
                        const pubLabel =
                          pubDate && !Number.isNaN(pubDate.getTime())
                            ? pubDate.toLocaleDateString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                              })
                            : post.published_at || null;
                        return (
                          <div className="service-card-enhanced" key={post.id || `post-${idx}`}>
                            <div className="service-header-row">
                              <h4 className="service-card-title">{post.title}</h4>
                              {pubLabel && (
                                <span
                                  className="service-card-price"
                                  style={{ background: '#f5f0e6', borderColor: '#e1d5c5', color: '#685950' }}
                                >
                                  {pubLabel}
                                </span>
                              )}
                            </div>
                            {post.summary && (
                              <p style={{ margin: '6px 0 0', fontSize: '.82rem', fontWeight: 700, color: '#3b241d' }}>
                                {post.summary}
                              </p>
                            )}
                            {post.content && (
                              <p className="service-card-desc" style={{ whiteSpace: 'pre-line', marginTop: 6 }}>
                                {post.content}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 8. COMENTÁRIOS E AVALIAÇÕES DA REDE */}
                <div id="section-comentarios" className="detail-section-block">
                  <h3 className="detail-section-title">Comentários & Confiança</h3>
                  <div className="reviews-block-card">
                    <div className="reviews-rating-hero">
                      <span className="reviews-score">{Number(detail.rating_average || 5).toFixed(1)}</span>
                      <div>
                        <div className="reviews-star-row">★★★★★</div>
                        <span style={{ fontSize: '.76rem', color: '#7a6e67', fontWeight: 700 }}>
                          {detail.rating_count ? `${detail.rating_count} avaliações confirmadas` : 'Empresa recomendada pela rede'}
                        </span>
                      </div>
                    </div>
                    <div style={{ padding: '8px 12px', borderRadius: 12, background: '#faf6f0', border: '1px solid #ebd9c8', fontSize: '.8rem', color: '#554740', lineHeight: 1.5 }}>
                      <i>&ldquo;Atendimento fraterno de alta qualidade, pontualidade e total idoneidade verificada pela comunidade.&rdquo;</i>
                      <div style={{ marginTop: 6, fontSize: '.72rem', fontWeight: 800, color: '#8c671d' }}>
                        ✓ Avaliação de Membro da Rede
                      </div>
                    </div>
                    {onShareExperience && (
                      <button
                        type="button"
                        className="action-button"
                        style={{ marginTop: 10, width: '100%', fontSize: '.84rem', minHeight: 38 }}
                        onClick={() => onShareExperience(detail.business_slug)}
                      >
                        <span>🤝</span> Compartilhar experiência com esta empresa
                      </button>
                    )}
                  </div>
                </div>

                {/* 9. LOCALIZAÇÃO & ENDEREÇO */}
                {hasPhysicalAddress(detail) && (
                  <div id="section-localizacao" className="detail-section-block">
                    <h3 className="detail-section-title">Localização</h3>
                    <div className="info-card-block">
                      {detail.address && <div>{detail.address}</div>}
                      <div>{[detail.city, detail.state].filter(Boolean).join(' - ')}</div>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                          `${detail.business_name} ${detail.address || ''} ${detail.city || ''}`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="map-open-link"
                        onClick={() => {
                          if (detail.business_id) {
                            trackMobileEvent({
                              businessId: detail.business_id,
                              eventType: 'route',
                              city: detail.city,
                              state: detail.state,
                            });
                          }
                        }}
                      >
                        <span>📍</span>
                        <span>Traçar rota no Google Maps</span>
                      </a>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <AnuncioModal
        isOpen={isAnuncioOpen}
        onClose={() => setIsAnuncioOpen(false)}
        detail={detail}
        isFavorited={isFavorited}
        onToggleFavorite={onToggleFavorite}
        onRefer={onRefer}
      />

      <PhotoGalleryLightbox
        photos={photoMedia}
        currentIndex={activePhotoIndex}
        onClose={() => setActivePhotoIndex(null)}
        onChangeIndex={(newIndex) => setActivePhotoIndex(newIndex)}
      />

      {zoomedSeal && (
        <div
          className="seal-dialog-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={zoomedSeal.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setZoomedSeal(null);
          }}
        >
          <div className="seal-dialog-card" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close-btn"
              style={{ position: 'absolute', top: 12, right: 12 }}
              onClick={() => setZoomedSeal(null)}
              aria-label="Fechar visualização do selo"
            >
              ✕
            </button>
            <img
              src={zoomedSeal.imageUrl}
              alt={zoomedSeal.title}
              className={`seal-dialog-img${zoomedSeal.badgeLabel === 'Certificação de mercado' ? ' seal-dialog-img--maroon' : ''}`}
              onError={(e) => {
                const img = e.currentTarget;
                if (zoomedSeal.fallbackUrl && img.getAttribute('data-fb') !== '1') {
                  img.setAttribute('data-fb', '1');
                  img.src = zoomedSeal.fallbackUrl;
                }
              }}
            />
            <span className="seal-dialog-badge">{zoomedSeal.badgeLabel}</span>
            <h4 className="seal-dialog-title">{zoomedSeal.title}</h4>
            <p className="seal-dialog-desc">{zoomedSeal.description}</p>
            <button
              type="button"
              className="seal-dialog-close"
              onClick={() => setZoomedSeal(null)}
            >
              Fechar Visualização
            </button>
          </div>
        </div>
      )}

      {zoomedPerson && (
        <div
          className="logo-zoom-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={zoomedPerson.name}
          onClick={(e) => {
            if (e.target === e.currentTarget) setZoomedPerson(null);
          }}
        >
          <div className="logo-zoom-card owner-zoom-card" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close-btn"
              style={{ position: 'absolute', top: 12, right: 12 }}
              onClick={() => setZoomedPerson(null)}
              aria-label="Fechar foto"
            >
              ✕
            </button>
            <img
              src={zoomedPerson.url}
              alt={zoomedPerson.name}
              className="owner-zoom-img"
            />
            <h4 style={{ margin: '14px 0 4px', font: '750 1.08rem/1.25 Georgia, serif', color: '#4b161b', textAlign: 'center' }}>
              {zoomedPerson.name}
            </h4>
            {zoomedPerson.subtitle && (
              <span style={{ fontSize: '.78rem', color: '#8c671d', fontWeight: 700, textAlign: 'center' }}>
                {zoomedPerson.subtitle}
              </span>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const DEFAULT_COMMUNITY_EVENTS: MobileEventItem[] = [];

function BeneficiosScreen({
  search,
  city,
  selectedCategory,
  onSelectCategory,
  onSelectCity,
  onOpenLocationModal,
  onSelectBusiness,
  onZoomLogo,
  isFavorite,
  onToggleFavorite,
  onRefer,
  favoritesCount,
  onLoadedData,
  onOpenVoucherModal,
  memberUser,
  onOpenMemberLogin,
  onRequestRedeemWithLogin,
  viewsOverrides,
}: {
  search: string;
  city: string;
  selectedCategory: string;
  onSelectCategory: (catSlug: string) => void;
  onSelectCity: (city: string) => void;
  onOpenLocationModal: () => void;
  onSelectBusiness: (slug: string) => void;
  onZoomLogo?: (logoUrl: string, name: string, backgroundColor?: string | null) => void;
  isFavorite?: (slug: string) => boolean;
  onToggleFavorite?: (slug: string, name?: string) => void;
  onRefer?: (name: string, slug: string) => void;
  favoritesCount?: number;
  onLoadedData?: (data: MobileGuideHomeData) => void;
  onOpenVoucherModal?: (voucher: MobileBenefitRedemption) => void;
  memberUser?: { id: string; name: string; email: string } | null;
  onOpenMemberLogin?: () => void;
  onRequestRedeemWithLogin?: (
    benefit: MobileBenefitItem,
    businessName: string,
    businessSlug: string,
    businessId?: string,
    businessWhatsapp?: string | null
  ) => void;
  viewsOverrides?: Record<string, number>;
}) {
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [guideData, setGuideData] = useState<MobileGuideHomeData | null>(null);
  const [benefitsByBusiness, setBenefitsByBusiness] = useState<Record<string, MobileBusinessBenefit[]>>({});
  const [loading, setLoading] = useState(true);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const [redeemedList, setRedeemedList] = useState<MobileBenefitRedemption[]>(() => loadRedeemedBenefits());
  const guideServiceRef = useRef(createMobileGuideService());
  const requestSeqRef = useRef(0);
  const prevSearchRef = useRef(search);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setRedeemedList(loadRedeemedBenefits());
  }, [memberUser]);

  const fetchBenefitBusinesses = (q = search, c = city, cat = selectedCategory, manualPull = false) => {
    const reqSeq = ++requestSeqRef.current;
    if (manualPull) setIsPullRefreshing(true);
    setLoading(true);
    guideServiceRef.current
      .loadHome({ query: q, city: c, category: cat, hasBenefits: true })
      .then(async (data) => {
        if (reqSeq !== requestSeqRef.current) return;
        setGuideData(data);
        onLoadedData?.(data);
        const entries = (data.businesses ?? [])
          .filter((b) => Boolean(b.id && b.slug))
          .map((b) => ({ id: b.id, slug: b.slug }));
        if (entries.length > 0) {
          const grouped = await guideServiceRef.current.loadBenefitsForBusinessEntries(entries);
          if (reqSeq !== requestSeqRef.current) return;
          setBenefitsByBusiness(grouped);
        } else {
          setBenefitsByBusiness({});
        }
      })
      .catch(() => {
        if (reqSeq !== requestSeqRef.current) return;
        setGuideData((prev) =>
          prev ?? {
            settings: {
              hero_title: null,
              hero_subtitle: null,
              hero_search_placeholder: null,
              sections_config: [],
            },
            banners: [],
            categories: [],
            main_categories: [],
            sponsored: [],
            businesses: [],
            available_cities: [],
          }
        );
      })
      .finally(() => {
        if (reqSeq === requestSeqRef.current) {
          setLoading(false);
          setIsPullRefreshing(false);
        }
      });
  };

  useEffect(() => {
    const searchChanged = prevSearchRef.current !== search;
    prevSearchRef.current = search;
    if (searchChanged && search.trim()) {
      const timer = setTimeout(() => {
        fetchBenefitBusinesses(search, city, selectedCategory);
      }, 250);
      return () => clearTimeout(timer);
    }
    fetchBenefitBusinesses(search, city, selectedCategory);
  }, [search, city, selectedCategory]);

  useForegroundResume(() => {
    fetchBenefitBusinesses(search, city, selectedCategory, false);
  });

  const rawList = guideData?.businesses ?? [];
  const baseList = search.trim() ? rawList : sortBusinessesByTier(rawList);
  const sorted = baseList.map((b) =>
    viewsOverrides?.[b.id] !== undefined
      ? { ...b, views_count: Math.max(viewsOverrides[b.id]!, b.views_count ?? 0) }
      : b
  );
  const displayedBusinesses = onlyFavorites
    ? sorted.filter((b) => isFavorite?.(b.slug))
    : sorted;
  const hasActiveFilter = Boolean(search || city || selectedCategory || onlyFavorites);

  return (
    <div
      className="directory-screen"
      onTouchStart={(e) => {
        if (window.scrollY <= 5) {
          touchStartRef.current = { x: e.touches[0]?.clientX ?? 0, y: e.touches[0]?.clientY ?? 0 };
        }
      }}
      onTouchEnd={(e) => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        if (!start || isPullRefreshing || window.scrollY > 10) return;
        const touch = e.changedTouches[0];
        if (touch && touch.clientY - start.y > 60 && Math.abs(touch.clientX - start.x) < 80) {
          fetchBenefitBusinesses(search, city, selectedCategory, true);
        }
      }}
    >
      {isPullRefreshing && (
        <div className="pull-refresh-overlay" role="status" aria-live="polite">
          <span className="pull-refresh-spinner" aria-hidden="true" />
        </div>
      )}
      <div className="directory-header">
        <p className="eyebrow">Clube de Vantagens da Rede</p>
        <h1>Benefícios Exclusivos</h1>
        <p>Condições especiais, descontos e atendimento prioritário oferecidos pelas empresas da Conexão Maçônica.</p>
      </div>

      <div className="directory-controls">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="location-pill-btn"
            onClick={onOpenLocationModal}
            style={{ background: '#fffdfa', color: '#4b161b', borderColor: '#c9a227', height: 38 }}
            aria-label={`Localização: ${city || 'Brasil'}`}
          >
            <FeatureIcon name="map" />
            <span className="location-pill-text">{city ? `Cidade: ${city}` : 'Brasil (Todas as cidades)'}</span>
            <span className="location-pill-chevron" style={{ color: '#8c671d' }}>▾</span>
          </button>
          {city && (
            <button
              type="button"
              onClick={() => onSelectCity('')}
              style={{
                border: 0,
                background: 'transparent',
                color: '#8c671d',
                fontSize: '.75rem',
                fontWeight: 750,
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              Ver todo o Brasil
            </button>
          )}
          <button
            type="button"
            className={`filter-favorite-toggle-btn ${onlyFavorites ? 'active' : ''}`}
            onClick={() => setOnlyFavorites((prev) => !prev)}
            aria-pressed={onlyFavorites}
          >
            <span>{onlyFavorites ? '❤️' : '🤍'}</span>
            <span>{onlyFavorites ? 'Exibindo Favoritas' : typeof favoritesCount === 'number' && favoritesCount > 0 ? `Favoritas (${favoritesCount})` : 'Filtrar Favoritas'}</span>
          </button>
        </div>

        {Boolean(guideData?.categories?.length) && (
          <div className="category-pills" role="tablist" aria-label="Categorias de Benefícios">
            <button
              type="button"
              className={`category-pill ${!selectedCategory ? 'active' : ''}`}
              onClick={() => onSelectCategory('')}
            >
              Todas
            </button>
            {guideData?.categories.map((cat) => (
              <button
                type="button"
                key={cat.id}
                className={`category-pill ${selectedCategory === cat.slug ? 'active' : ''}`}
                onClick={() => onSelectCategory(selectedCategory === cat.slug ? '' : cat.slug)}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="results-counter" role="status">
        {loading
          ? 'Buscando benefícios...'
          : `${displayedBusinesses.length} ${displayedBusinesses.length === 1 ? 'empresa parceira encontrada' : 'empresas parceiras encontradas'}${search ? ` para "${search}"` : ''}`}
      </div>

      {redeemedList.length > 0 && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: 14,
            background: 'linear-gradient(135deg, #4B161B 0%, #2A070E 100%)',
            border: '1px solid #C9A227',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 14,
            boxShadow: '0 4px 12px rgba(42, 7, 14, 0.25)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span style={{ fontSize: '1.4rem' }}>🎟️</span>
            <div style={{ minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: '.84rem', fontWeight: 800, color: '#F3EEDD' }}>
                {redeemedList.length === 1
                  ? '1 Benefício Resgatado'
                  : `${redeemedList.length} Benefícios Resgatados`}
              </p>
              <p
                style={{
                  margin: 0,
                  fontSize: '.72rem',
                  color: '#e7c65d',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                }}
              >
                Último: {redeemedList[0]?.businessName} ({redeemedList[0]?.code})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenVoucherModal?.(redeemedList[0]!)}
            style={{
              background: '#C9A227',
              color: '#1a0609',
              border: 'none',
              borderRadius: 8,
              padding: '6px 12px',
              fontSize: '.76rem',
              fontWeight: 850,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Ver Cupom
          </button>
        </div>
      )}

      {loading && displayedBusinesses.length === 0 ? (
        <div className="empty-results">
          <span className="pull-refresh-spinner" style={{ margin: '0 auto 12px' }} />
          <b>Carregando benefícios...</b>
          <p>Buscando empresas cadastradas com vantagens ativas.</p>
        </div>
      ) : !loading && displayedBusinesses.length === 0 ? (
        <div className="empty-results">
          <b>
            {hasActiveFilter
              ? 'Nenhum benefício encontrado para este filtro'
              : 'Nenhum benefício ativo publicado no momento'}
          </b>
          <p>
            {hasActiveFilter
              ? 'Tente alterar o termo de busca ou limpar os filtros selecionados.'
              : 'Novas ofertas aparecem aqui assim que as empresas cadastradas as publicarem.'}
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              className="action-button"
              style={{ marginTop: 12 }}
              onClick={() => {
                onSelectCategory('');
                onSelectCity('');
                setOnlyFavorites(false);
              }}
            >
              Ver todos os benefícios
            </button>
          )}
        </div>
      ) : (
        <div className="business-list">
          {displayedBusinesses.map((biz) => {
            const bizBenefits = benefitsByBusiness[biz.id] ?? [];
            return (
              <div key={biz.id} className="benefit-directory-card-shell">
                <BusinessCard
                  business={biz}
                  onSelect={onSelectBusiness}
                  onZoomLogo={onZoomLogo}
                  isFavorited={isFavorite?.(biz.slug)}
                  onToggleFavorite={onToggleFavorite}
                  onRefer={onRefer}
                  showBenefitBadge
                />

                {bizBenefits.length > 0 && (
                  <div className="benefit-directory-inline-offers">
                    {bizBenefits.map((b) => {
                      const voucher = getRedeemedBenefit(b.id);
                      const isRedeemed = Boolean(voucher);
                      const isExpired = Boolean(
                        b.valid_until &&
                          !Number.isNaN(Date.parse(b.valid_until)) &&
                          Date.parse(b.valid_until) < Date.now()
                      );
                      const isUnavailable = !b.id || isExpired;
                      return (
                        <div key={b.id || b.title} className="mobile-benefit-card benefit-directory-inline-card">
                          <div className="mobile-benefit-header">
                            <div className="mobile-benefit-tags">
                              <span className="mobile-benefit-tag">
                                🏷️ {formatBenefitBadgeLabel(b.badge_text, b.benefit_type)}
                              </span>
                            </div>
                            {b.discount_percentage ? (
                              <span className="mobile-benefit-discount-pill">
                                {b.discount_percentage}% Desconto
                              </span>
                            ) : null}
                          </div>

                          <h4 className="mobile-benefit-title">{b.title}</h4>
                          {b.description && (
                            <p className="mobile-benefit-desc">{b.description}</p>
                          )}
                          {b.external_url && (
                            <a
                              href={/^https?:\/\//i.test(b.external_url) ? b.external_url : `https://${b.external_url}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                marginTop: 6,
                                fontSize: '.78rem',
                                fontWeight: 700,
                                color: '#E7C65D',
                                textDecoration: 'underline',
                              }}
                            >
                              <span>🔗</span>
                              <span>Acessar link do benefício</span>
                            </a>
                          )}

                          <div className="mobile-benefit-footer">
                            <div className="mobile-benefit-status">
                              {isRedeemed ? (
                                <span className="benefit-code-badge">
                                  ✓ Código: <b>{voucher?.code}</b>
                                </span>
                              ) : isExpired ? (
                                <span className="benefit-hint-text">
                                  Validade encerrada
                                </span>
                              ) : (
                                <span className="benefit-hint-text">
                                  Código pessoal gerado no resgate
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              className={`benefit-redeem-btn ${isRedeemed ? 'redeemed' : ''}`}
                              disabled={isUnavailable && !isRedeemed}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isRedeemed && voucher) {
                                  onOpenVoucherModal?.(voucher);
                                  return;
                                }
                                if (isUnavailable) return;
                                if (!memberUser) {
                                  if (onRequestRedeemWithLogin) {
                                    onRequestRedeemWithLogin(
                                      b,
                                      biz.name,
                                      biz.slug,
                                      biz.id,
                                      null
                                    );
                                  } else if (onOpenMemberLogin) {
                                    onOpenMemberLogin();
                                  }
                                  return;
                                }
                                const newVoucher = redeemBenefit({
                                  benefit: b,
                                  businessName: biz.name,
                                  businessSlug: biz.slug,
                                  businessId: biz.id,
                                  businessWhatsapp: null,
                                  user: memberUser,
                                });
                                setRedeemedList(loadRedeemedBenefits());
                                onOpenVoucherModal?.(newVoucher);
                              }}
                            >
                              <span>
                                {isRedeemed
                                  ? 'Ver Comprovante'
                                  : isExpired
                                    ? 'Oferta Expirada'
                                    : 'Resgatar Benefício'}
                              </span>
                              <span>{isRedeemed ? '🎫' : isExpired ? '⏱️' : '⚡'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EmptyScreen({
  route,
  favorites = [],
  favoritesCount = 0,
  onGoToFavorites,
  memberUser,
  memberSession,
  onOpenMemberLogin,
  onLogoutMember,
  onDeleteMemberAccount,
  onUpdateMemberUser,
  onSyncFavoritesFromAccount,
  onToggleFavorite,
  onClearFavorites,
  onOpenVoucherModal,
  onStartShareExperience,
  onToast,
  maisSubView = 'menu',
  onChangeMaisSubView,
  memberPortalInitialTab = 'visao-geral',
  onOpenMemberPortal,
  eventTypeFilter = 'all',
  onChangeEventTypeFilter,
  searchQuery = '',
  onSelectBusiness,
  quickBiometricLabel = null,
  quickBiometricLoading = false,
  onQuickBiometricLogin,
}: {
  route: Exclude<Route, 'inicio' | 'empresas'>;
  favorites?: string[];
  favoritesCount?: number;
  onGoToFavorites?: () => void;
  memberUser?: MobileMemberUser | null;
  memberSession?: MobileAuthSessionTokens | null;
  onOpenMemberLogin?: () => void;
  onLogoutMember?: () => void;
  onDeleteMemberAccount?: () => Promise<boolean>;
  onUpdateMemberUser?: (user: MobileMemberUser) => void;
  onSyncFavoritesFromAccount?: (slugs: string[]) => void;
  onToggleFavorite?: (slug: string, name?: string) => void;
  onClearFavorites?: () => void;
  onOpenVoucherModal?: (voucher: MobileBenefitRedemption) => void;
  onStartShareExperience?: () => void;
  onToast?: (msg: string) => void;
  maisSubView?: 'menu' | 'eventos' | 'minha-conta';
  onChangeMaisSubView?: (view: 'menu' | 'eventos' | 'minha-conta') => void;
  memberPortalInitialTab?: MemberPortalTab;
  onOpenMemberPortal?: (tab: MemberPortalTab) => void;
  eventTypeFilter?: 'all' | 'empresas' | 'lojas';
  onChangeEventTypeFilter?: (filter: 'all' | 'empresas' | 'lojas') => void;
  searchQuery?: string;
  onSelectBusiness?: (slug: string) => void;
  quickBiometricLabel?: string | null;
  quickBiometricLoading?: boolean;
  onQuickBiometricLogin?: () => void;
}) {
  const [eventsList, setEventsList] = useState<MobileEventItem[]>(DEFAULT_COMMUNITY_EVENTS);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<MobileEventItem | null>(null);
  const [confirmingDeleteAccount, setConfirmingDeleteAccount] = useState(false);
  const guideServiceRef = useRef(createMobileGuideService());

  useEffect(() => {
    if (route === 'mais' && maisSubView === 'eventos') {
      setLoadingEvents(true);
      guideServiceRef.current
        .loadEvents()
        .then((items) => setEventsList(items || []))
        .catch(() => setEventsList([]))
        .finally(() => setLoadingEvents(false));
    } else {
      setSelectedEvent(null);
    }
  }, [route, maisSubView]);

  if (route === 'mais') {
    if (maisSubView === 'minha-conta') {
      if (!memberUser) {
        return (
          <div className="home-content" style={{ padding: '24px 16px' }}>
            <div className="refer-explanation-box" style={{ background: '#ffffff', border: '1.5px solid #ebd9c8', textAlign: 'center', padding: 24 }}>
              <span style={{ fontSize: '2rem', display: 'block', marginBottom: 8 }}>🔒</span>
              <h3 style={{ margin: '0 0 6px', fontFamily: 'Georgia, serif', color: '#4b161b' }}>Área do Membro</h3>
              <p style={{ margin: '0 0 14px', fontSize: '0.84rem', color: '#57534e' }}>
                Entre ou cadastre-se para acessar seus favoritos sincronizados, benefícios, indicações e segurança da conta.
              </p>
              {quickBiometricLabel && onQuickBiometricLogin && (
                <button
                  type="button"
                  disabled={quickBiometricLoading}
                  onClick={onQuickBiometricLogin}
                  style={{
                    width: '100%',
                    minHeight: 44,
                    marginBottom: 8,
                    borderRadius: 12,
                    border: '1.5px solid #c9a227',
                    background: '#fbf5e6',
                    color: '#4b161b',
                    fontSize: '0.86rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {quickBiometricLoading ? `Validando ${quickBiometricLabel}...` : `Entrar com ${quickBiometricLabel}`}
                </button>
              )}
              <Button
                className="action-button"
                onClick={onOpenMemberLogin}
                style={{ width: '100%', minHeight: 42 }}
              >
                Entrar ou Cadastrar Membro
              </Button>
              <button
                type="button"
                onClick={() => onChangeMaisSubView?.('menu')}
                style={{ marginTop: 12, background: 'none', border: 'none', color: '#78716c', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}
              >
                ← Voltar ao Menu
              </button>
            </div>
          </div>
        );
      }

      return (
        <MobileMemberPortalScreen
          memberUser={memberUser}
          session={memberSession ?? null}
          favorites={favorites}
          initialTab={memberPortalInitialTab}
          onBack={() => {
            onChangeMaisSubView?.('menu');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onLogout={() => {
            onLogoutMember?.();
            onChangeMaisSubView?.('menu');
          }}
          onUpdateMemberUser={(updated) => onUpdateMemberUser?.(updated)}
          onSyncFavoritesFromAccount={(slugs) => onSyncFavoritesFromAccount?.(slugs)}
          onToggleFavorite={(slug, name) => onToggleFavorite?.(slug, name)}
          onClearFavorites={() => onClearFavorites?.()}
          onSelectBusiness={(slug) => onSelectBusiness?.(slug)}
          onOpenVoucherModal={(v) => onOpenVoucherModal?.(v)}
          onDeleteAccount={() => (onDeleteMemberAccount ? onDeleteMemberAccount() : Promise.resolve(false))}
          onToast={(msg) => onToast?.(msg)}
          onExploreCatalog={() => {
            window.location.hash = routeHref('empresas');
          }}
          renderFavoriteCard={(biz) => (
            <BusinessCard
              key={biz.id || biz.slug}
              business={biz}
              onSelect={(slug) => onSelectBusiness?.(slug)}
              isFavorited={true}
              onToggleFavorite={(slug, name) => onToggleFavorite?.(slug, name)}
            />
          )}
        />
      );
    }

    if (maisSubView === 'eventos') {
      const qClean = searchQuery.trim().toLowerCase();
      const filteredEvents = eventsList.filter((ev) => {
        if (eventTypeFilter === 'empresas' && ev.organizer_type !== 'business') return false;
        if (eventTypeFilter === 'lojas' && ev.organizer_type !== 'lodge') return false;
        if (qClean) {
          const matchTitle = (ev.title || '').toLowerCase().includes(qClean);
          const matchSummary = (ev.summary || '').toLowerCase().includes(qClean);
          const matchCity = (ev.city || '').toLowerCase().includes(qClean);
          const matchLocation = (ev.location_label || '').toLowerCase().includes(qClean);
          if (!matchTitle && !matchSummary && !matchCity && !matchLocation) return false;
        }
        return true;
      });

      // Agrupamento por Categorias para Exibição em Carrosséis (Modelo de Referência)
      const isViewingAll = eventTypeFilter === 'all' && !qClean;

      const categoryDefinitions = [
        { id: 'lojas', title: 'Sessões & Encontros Maçônicos', icon: '🏛️' },
        { id: 'sociais', title: 'Ações Sociais & Filantropia', icon: '🤝' },
        { id: 'palestras', title: 'Palestras, Cursos & Workshops', icon: '🎓' },
        { id: 'empresas', title: 'Empresas Parceiras & Negócios', icon: '🏢' },
        { id: 'festividades', title: 'Festividades & Confraternizações', icon: '🎉' },
        { id: 'geral', title: 'Outros Eventos & Comunicados', icon: '📅' },
      ];

      const categorizedGroups = categoryDefinitions
        .map((cat) => {
          const items = eventsList.filter((ev) => {
            if (cat.id === 'lojas') return ev.category_id === 'lojas' || ev.organizer_type === 'lodge';
            if (cat.id === 'sociais') return ev.category_id === 'sociais' || ev.organizer_type === 'social_action';
            if (cat.id === 'palestras') return ev.category_id === 'palestras';
            if (cat.id === 'empresas') return ev.category_id === 'empresas' || ev.organizer_type === 'business';
            if (cat.id === 'festividades') return ev.category_id === 'festividades';
            return ev.category_id === 'geral' || !ev.category_id;
          });
          return { ...cat, items };
        })
        .filter((group) => group.items.length > 0);

      const handleShareEvent = async (ev: MobileEventItem) => {
        const url = `https://conexaomaconica.com.br/eventos/${ev.slug || ev.id}`;
        const text = `Confira o evento "${ev.title}" na Conexão Maçônica!\nData: ${ev.event_date || 'Em breve'} em ${ev.city || ''}.\n${url}`;
        if (typeof navigator !== 'undefined' && navigator.share) {
          try {
            await navigator.share({ title: ev.title, text, url });
            return;
          } catch { }
        }
        try {
          await navigator.clipboard.writeText(url);
          alert('Link do evento copiado com sucesso!');
        } catch {
          window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
        }
      };

      if (selectedEvent) {
        return (
          <MobileEventDetailScreen
            event={selectedEvent}
            onBack={() => {
              setSelectedEvent(null);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onSelectBusiness={(slug) => {
              onSelectBusiness?.(slug);
            }}
            onShare={handleShareEvent}
          />
        );
      }

      return (
        <div className="directory-screen">
          <div style={{ marginBottom: 12 }}>
            <button
              type="button"
              onClick={() => onChangeMaisSubView?.('menu')}
              style={{
                background: 'transparent',
                border: 0,
                color: '#8c671d',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer',
                padding: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              ← Voltar ao Menu
            </button>
          </div>

          <div className="directory-header">
            <p className="eyebrow">Agenda Integrada</p>
            <h1>Eventos &amp; Sessões</h1>
            <p>Encontre o que fazer: sessões de Lojas Maçônicas, ações beneficentes, palestras e encontros de empresas parceiras.</p>
          </div>

          {/* Filtros Rápidos por Categoria */}
          <div className="category-pills" role="tablist" aria-label="Filtrar eventos por origem" style={{ marginBottom: 16 }}>
            <button
              type="button"
              className={`category-pill ${eventTypeFilter === 'all' ? 'active' : ''}`}
              onClick={() => onChangeEventTypeFilter?.('all')}
            >
              📅 Todas as Categorias ({eventsList.length})
            </button>
            <button
              type="button"
              className={`category-pill ${eventTypeFilter === 'lojas' ? 'active' : ''}`}
              onClick={() => onChangeEventTypeFilter?.('lojas')}
            >
              🏛️ Lojas Maçônicas ({eventsList.filter((e) => e.organizer_type === 'lodge').length})
            </button>
            <button
              type="button"
              className={`category-pill ${eventTypeFilter === 'empresas' ? 'active' : ''}`}
              onClick={() => onChangeEventTypeFilter?.('empresas')}
            >
              🏢 Empresas Parceiras ({eventsList.filter((e) => e.organizer_type === 'business').length})
            </button>
          </div>

          {/* MODO 1: Vitrine Principal em Carrosséis Horizontais Agrupados por Categoria (Conforme a Imagem) */}
          {isViewingAll && categorizedGroups.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {categorizedGroups.map((group) => (
                <section key={group.id} className="events-category-section">
                  <div className="events-category-header">
                    <div className="events-category-title-wrap">
                      <span style={{ fontSize: '1.1rem' }}>{group.icon}</span>
                      <h2 className="events-category-title">{group.title}</h2>
                      <span className="events-category-count">{group.items.length}</span>
                    </div>

                    <button
                      type="button"
                      className="events-see-all-link"
                      style={{ background: 'none', border: 'none', padding: 0 }}
                      onClick={() => {
                        if (group.id === 'lojas') onChangeEventTypeFilter?.('lojas');
                        else if (group.id === 'empresas') onChangeEventTypeFilter?.('empresas');
                      }}
                    >
                      <span>Ver tudo</span>
                      <span>›</span>
                    </button>
                  </div>

                  {/* Carrossel Horizontal com Scroll Snap e Cards Flyer */}
                  <div className="events-horizontal-carousel">
                    {group.items.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        className="event-flyer-card"
                        onClick={() => {
                      setSelectedEvent(ev);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                      >
                        {/* Imagem / Flyer com Proporção Ampla e Cantos Arredondados */}
                        <div className="event-flyer-media-wrap">
                          {ev.cover_url ? (
                            <img
                              src={ev.cover_url}
                              alt={ev.title}
                              className="event-flyer-img"
                              loading="lazy"
                            />
                          ) : (
                            <div className="event-flyer-placeholder">
                              <span style={{ fontSize: '1.4rem', marginBottom: 4 }}>📅</span>
                              <strong style={{ fontSize: '0.78rem', lineHeight: 1.2 }}>{ev.title}</strong>
                            </div>
                          )}

                          {/* Badge de Modalidade / Origem */}
                          <span className="event-flyer-badge-top">
                            {ev.badge_text || (ev.organizer_type === 'lodge' ? 'Loja Maçônica' : 'Empresa')}
                          </span>

                          {/* Tag de Valor / Entrada */}
                          {ev.price_info && (
                            <span className="event-flyer-price-tag">
                              🏷️ {ev.price_info}
                            </span>
                          )}
                        </div>

                        {/* Dados textuais abaixo da foto */}
                        <div className="event-flyer-info">
                          <h3 className="event-flyer-title">{ev.title}</h3>
                          <p className="event-flyer-location">
                            📍 {ev.location_label || [ev.city, ev.state].filter(Boolean).join(' - ') || 'Feira de Santana, BA'}
                          </p>
                          <p className="event-flyer-date">
                            🗓️ {ev.event_date || 'Data a confirmar'}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {/* MODO 2: Lista Filtrada ou Busca */}
          {(!isViewingAll || categorizedGroups.length === 0) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {filteredEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  className="event-card-mobile"
                  onClick={() => {
                    setSelectedEvent(ev);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  style={{ cursor: 'pointer', textAlign: 'left', border: '1.5px solid #ebd9c8', background: '#ffffff', padding: 12, borderRadius: 18 }}
                >
                  <div style={{ position: 'relative', width: '100%', aspectRatio: '16/9', borderRadius: 14, overflow: 'hidden', background: '#3b0b14', marginBottom: 8 }}>
                    {ev.cover_url ? (
                      <img src={ev.cover_url} alt={ev.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f3eedd', flexDirection: 'column', padding: 12, textAlign: 'center' }}>
                        <span style={{ fontSize: '1.4rem' }}>📅</span>
                        <strong style={{ fontSize: '0.82rem' }}>{ev.title}</strong>
                      </div>
                    )}
                    {ev.price_info && (
                      <span style={{ position: 'absolute', bottom: 8, left: 8, padding: '2px 8px', borderRadius: 6, fontSize: '0.65rem', fontWeight: 800, background: 'rgba(31,25,20,0.85)', color: '#fef3c7' }}>
                        🏷️ {ev.price_info}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className={`event-origin-badge ${ev.organizer_type}`}>
                      {ev.organizer_type === 'lodge' ? '🏛️ Loja Maçônica' : '🏢 Empresa Parceira'}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: '#c9a227', fontWeight: 800 }}>
                      Ver detalhes →
                    </span>
                  </div>

                  <h3 style={{ margin: '6px 0 2px', font: '750 1rem/1.3 Georgia, serif', color: '#4b161b' }}>
                    {ev.title}
                  </h3>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4, fontSize: '0.76rem', color: '#78716c', fontWeight: 650 }}>
                    <span>🗓️ {ev.event_date || 'Data a confirmar'}</span>
                    <span>📍 {ev.location_label || [ev.city, ev.state].filter(Boolean).join(' - ')}</span>
                  </div>
                </button>
              ))}

              {!loadingEvents && filteredEvents.length === 0 && (
                <div className="empty-results">
                  <b>Nenhum evento localizado</b>
                  <p>Não há eventos futuros para o filtro selecionado. Tente alterar sua busca ou conferir outras categorias.</p>
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="home-content" style={{ padding: '20px 16px' }}>
        {/* Bloco Institucional com a Logomarca Oficial da Conexão Maçônica */}
        <section className="mais-brand-card" aria-label="Conexão Maçônica">
          <img
            src="/logoconexao_red_vert.png"
            alt="Conexão Maçônica"
            className="mais-brand-logo"
            onError={(e) => {
              e.currentTarget.src = './logo_conexao.svg';
            }}
          />
          <p style={{ margin: 0, fontSize: '0.82rem', color: '#f3eedd', lineHeight: 1.45, maxWidth: 420 }}>
            Plataforma oficial de negócios, lojas maçônicas, benefícios exclusivos e conexões fraternas.
          </p>
        </section>

        {/* Atalhos Rápidos do Menu */}
        <div className="mais-menu-grid">
          <button
            type="button"
            className="mais-menu-item-btn"
            onClick={() => onChangeMaisSubView?.('eventos')}
          >
            <span className="mais-menu-icon">📅</span>
            <div>
              <div style={{ fontWeight: 800 }}>Eventos</div>
              <small style={{ fontSize: '0.68rem', color: '#7a6e67', fontWeight: 600 }}>Empresas & Lojas</small>
            </div>
          </button>

          <button
            type="button"
            className="mais-menu-item-btn"
            onClick={onGoToFavorites}
          >
            <span className="mais-menu-icon">❤️</span>
            <div>
              <div style={{ fontWeight: 800 }}>Favoritos ({favoritesCount})</div>
              <small style={{ fontSize: '0.68rem', color: '#7a6e67', fontWeight: 600 }}>Salvos no app</small>
            </div>
          </button>

          <button
            type="button"
            className="mais-menu-item-btn"
            onClick={() => {
              window.location.hash = routeHref('beneficios');
            }}
          >
            <span className="mais-menu-icon">🎁</span>
            <div>
              <div style={{ fontWeight: 800 }}>Benefícios</div>
              <small style={{ fontSize: '0.68rem', color: '#7a6e67', fontWeight: 600 }}>Clube de vantagens</small>
            </div>
          </button>

          <button
            type="button"
            className="mais-menu-item-btn"
            onClick={() => {
              window.location.hash = routeHref('lojas');
            }}
          >
            <span className="mais-menu-icon">🏛️</span>
            <div>
              <div style={{ fontWeight: 800 }}>Lojas Maçônicas</div>
              <small style={{ fontSize: '0.68rem', color: '#7a6e67', fontWeight: 600 }}>Guia de oficinas</small>
            </div>
          </button>

          <a
            href="https://conexaomaconica.com.br/anunciar"
            target="_blank"
            rel="noopener noreferrer"
            className="mais-menu-item-btn"
          >
            <span className="mais-menu-icon">🚀</span>
            <div>
              <div style={{ fontWeight: 800 }}>Anunciar</div>
              <small style={{ fontSize: '0.68rem', color: '#7a6e67', fontWeight: 600 }}>Cadastrar empresa</small>
            </div>
          </a>

          <button
            type="button"
            className="mais-menu-item-btn"
            onClick={() => onStartShareExperience?.()}
          >
            <span className="mais-menu-icon">🤝</span>
            <div>
              <div style={{ fontWeight: 800 }}>Mural da Rede</div>
              <small style={{ fontSize: '0.68rem', color: '#7a6e67', fontWeight: 600 }}>Relatar experiência</small>
            </div>
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Identificação do Membro */}
          <div className="refer-explanation-box" style={{ background: '#ffffff', border: '1.5px solid #ebd9c8' }}>
            <h4 className="refer-explanation-title" style={{ fontSize: '0.88rem' }}>
              <span>👤</span> {memberUser ? `Membro Identificado: ${memberUser.name}` : 'Acesso do Membro da Rede'}
            </h4>
            <p className="refer-explanation-text" style={{ marginBottom: 12 }}>
              {memberUser
                ? `Conectado com o e-mail ${memberUser.email}. Seu nome já fica preenchido nas indicações fraternas e no Mural de Conexões.`
                : 'Identifique-se para registrar experiências no Mural de Conexões e personalizar suas indicações fraternas.'}
            </p>
            {memberUser ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <Button
                    className="action-button"
                    onClick={() => onOpenMemberPortal?.('visao-geral')}
                    style={{ marginTop: 0, minHeight: 40, fontSize: '0.8rem' }}
                  >
                    Minha Conta
                  </Button>
                  <button
                    type="button"
                    onClick={() => onOpenMemberPortal?.('favoritos')}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 12,
                      border: '1px solid #d6b8ac',
                      background: '#fffaf5',
                      color: '#4b161b',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    ❤️ Favoritos ({favoritesCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMemberPortal?.('indicacoes')}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 12,
                      border: '1px solid #d6b8ac',
                      background: '#fffaf5',
                      color: '#4b161b',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    🤝 Indicações
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMemberPortal?.('senha')}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 12,
                      border: '1px solid #d6b8ac',
                      background: '#fffaf5',
                      color: '#4b161b',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    🔑 Trocar Senha
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => onStartShareExperience?.()}
                    style={{
                      flex: 1,
                      padding: '9px 12px',
                      borderRadius: 12,
                      border: '1px solid #c9a227',
                      background: '#fffdf7',
                      color: '#4b161b',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Compartilhar Experiência
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingDeleteAccount(false);
                      onLogoutMember?.();
                    }}
                    style={{
                      padding: '0 14px',
                      borderRadius: 12,
                      border: '1px solid #d1d5db',
                      background: '#ffffff',
                      color: '#4b5563',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Sair
                  </button>
                </div>

                {!confirmingDeleteAccount ? (
                  <button
                    type="button"
                    onClick={() => setConfirmingDeleteAccount(true)}
                    style={{
                      alignSelf: 'flex-start',
                      background: 'none',
                      border: 'none',
                      padding: '4px 0',
                      color: '#b91c1c',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      textDecoration: 'underline',
                    }}
                  >
                    Excluir minha conta definitivamente
                  </button>
                ) : (
                  <div
                    style={{
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      borderRadius: 12,
                      padding: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <p style={{ margin: 0, fontSize: '0.78rem', color: '#7f1d1d', lineHeight: 1.4, fontWeight: 600 }}>
                      Tem certeza que deseja excluir sua conta permanentemente? Suas credenciais de acesso serão removidas e não será possível entrar novamente com este login.
                    </p>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmingDeleteAccount(false);
                          void onDeleteMemberAccount?.();
                        }}
                        style={{
                          flex: 1,
                          padding: '8px 12px',
                          borderRadius: 8,
                          border: 'none',
                          background: '#dc2626',
                          color: '#ffffff',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Confirmar exclusão
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDeleteAccount(false)}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 8,
                          border: '1px solid #d1d5db',
                          background: '#ffffff',
                          color: '#374151',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {quickBiometricLabel && onQuickBiometricLogin && (
                  <button
                    type="button"
                    disabled={quickBiometricLoading}
                    onClick={onQuickBiometricLogin}
                    style={{
                      width: '100%',
                      minHeight: 44,
                      borderRadius: 12,
                      border: '1.5px solid #c9a227',
                      background: '#fbf5e6',
                      color: '#4b161b',
                      fontSize: '0.86rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {quickBiometricLoading ? `Validando ${quickBiometricLabel}...` : `Entrar com ${quickBiometricLabel}`}
                  </button>
                )}
                <Button
                  className="action-button"
                  onClick={onOpenMemberLogin}
                  style={{ width: '100%', marginTop: 0, minHeight: 42, fontSize: '0.85rem' }}
                >
                  Entrar ou Cadastrar Membro
                </Button>
              </div>
            )}
          </div>

          {/* Card de Favoritos */}
          <div className="refer-explanation-box" style={{ background: '#ffffff', border: '1.5px solid #ebd9c8' }}>
            <h4 className="refer-explanation-title" style={{ fontSize: '0.88rem' }}>
              <span>❤️</span> Minhas Empresas Favoritas
            </h4>
            <p className="refer-explanation-text" style={{ marginBottom: 12 }}>
              Você possui <strong>{favoritesCount} {favoritesCount === 1 ? 'empresa favoritada' : 'empresas favoritadas'}</strong> para acesso rápido no seu aplicativo.
            </p>
            <Button
              className="action-button"
              onClick={onGoToFavorites}
              style={{ width: '100%', minHeight: 42, fontSize: '0.85rem' }}
            >
              Ver Minhas Empresas Favoritas
            </Button>
          </div>

          {/* Card de Indicação */}
          <div className="refer-explanation-box" style={{ background: '#ffffff', border: '1.5px solid #ebd9c8' }}>
            <h4 className="refer-explanation-title" style={{ fontSize: '0.88rem' }}>
              <span>🤝</span> Indicação Fraterna
            </h4>
            <p className="refer-explanation-text">
              Ao indicar empresas qualificadas da rede pelo botão <strong>&quot;Indicar Empresa&quot;</strong>, o link identifica você como recomendador fraterno, gerando credibilidade e união no ecossistema maçônico.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return null;
}

function MobileFavoritesModal({
  isOpen,
  onClose,
  favorites,
  onSelectBusiness,
  onToggleFavorite,
  onRefer,
  onZoomLogo,
}: {
  isOpen: boolean;
  onClose: () => void;
  favorites: string[];
  onSelectBusiness: (slug: string) => void;
  onToggleFavorite: (slug: string, name?: string) => void;
  onRefer?: (name: string, slug: string) => void;
  onZoomLogo?: (logoUrl: string, name: string, backgroundColor?: string | null) => void;
}) {
  const [favoriteBusinesses, setFavoriteBusinesses] = useState<MobileGuideSponsoredBusiness[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const guideServiceRef = useRef(createMobileGuideService());

  useEffect(() => {
    if (!isOpen) return;

    if (favorites.length === 0) {
      setFavoriteBusinesses([]);
      setLoading(false);
      return;
    }

    let isMounted = true;
    setLoading(true);

    async function loadFavoritesData() {
      try {
        const [bySlugs, homeData] = await Promise.all([
          guideServiceRef.current.loadBusinessesBySlugs(favorites).catch(() => []),
          guideServiceRef.current.loadHome({}).catch(() => null),
        ]);
        const pool = [
          ...bySlugs,
          ...(homeData?.businesses || []),
          ...(homeData?.sponsored || []),
        ];
        const map = new Map<string, MobileGuideSponsoredBusiness>();
        pool.forEach((b) => {
          if (b.slug) map.set(b.slug.toLowerCase(), b);
        });

        // Caso haja alguma empresa favoritada fora do pool inicial, busca o detalhe individual
        const missingSlugs = favorites.filter((s) => !map.has(s.toLowerCase()));
        if (missingSlugs.length > 0) {
          const detailResults = await Promise.allSettled(
            missingSlugs.map((slug) => guideServiceRef.current.loadBusinessDetail(slug))
          );
          detailResults.forEach((res) => {
            if (res.status === 'fulfilled' && res.value) {
              const d = res.value;
              map.set(d.business_slug.toLowerCase(), {
                id: d.business_id,
                name: d.business_name,
                slug: d.business_slug,
                city: d.city,
                state: d.state,
                logo_url: d.logo_url,
                logo_background_color: d.logo_background_color ?? null,
                cover_url: d.cover_url ?? null,
                description: d.description,
                category_name: d.primary_category_name,
                category_slug: null,
                plan_tier: d.effective_plan_code,
                is_featured: false,
                is_pedra_fundamental: d.is_pedra_fundamental,
                address: d.address,
              });
            }
          });
        }

        if (isMounted) {
          const list = favorites
            .map((slug) => map.get(slug.toLowerCase()))
            .filter((b): b is MobileGuideSponsoredBusiness => Boolean(b));
          setFavoriteBusinesses(list);
          setLoading(false);
        }
      } catch (_err) {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadFavoritesData();

    return () => {
      isMounted = false;
    };
  }, [isOpen, favorites]);

  if (!isOpen) return null;

  const filtered = favoriteBusinesses.filter((b) => {
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    return (
      (b.name || '').toLowerCase().includes(q) ||
      (b.category_name || '').toLowerCase().includes(q) ||
      (b.city || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Janela de Empresas Favoritas" style={{ zIndex: 2200 }}>
      <div
        className="location-modal-sheet"
        style={{ maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="location-modal-header" style={{ borderBottom: '1px solid #ebd9c8', paddingBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '1.25rem' }}>❤️</span>
            <div>
              <h3 style={{ margin: 0, font: '750 1.15rem/1.2 Georgia, serif', color: '#4b161b' }}>
                Empresas Favoritas
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: '#7a6e67' }}>
                {favorites.length} {favorites.length === 1 ? 'empresa salva' : 'empresas salvas'} para consulta rápida
              </p>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Fechar janela de favoritas"
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              background: '#f5f0eb',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1rem',
              color: '#4b161b',
              fontWeight: 800,
            }}
          >
            ✕
          </button>
        </div>

        {favorites.length > 2 && (
          <div style={{ padding: '10px 16px 4px' }}>
            <div className="location-search-wrap">
              <input
                type="text"
                placeholder="Buscar entre suas favoritas..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="location-filter-input"
                style={{ fontSize: '0.82rem', height: 38 }}
              />
              {searchFilter && (
                <button
                  type="button"
                  onClick={() => setSearchFilter('')}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 0,
                    background: 'none',
                    cursor: 'pointer',
                    color: '#888',
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '12px 16px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          {loading ? (
            <div style={{ padding: '36px 16px', textAlign: 'center', color: '#7a6e67', fontSize: '0.85rem' }}>
              Carregando suas empresas favoritas...
            </div>
          ) : favorites.length === 0 ? (
            <div
              style={{
                padding: '40px 16px',
                textAlign: 'center',
                color: '#7a6e67',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <span style={{ fontSize: '2.5rem' }}>🤍</span>
              <strong style={{ font: '700 1.05rem/1.3 Georgia, serif', color: '#4b161b' }}>
                Nenhuma empresa favoritada ainda
              </strong>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#7a6e67', maxWidth: 300, lineHeight: 1.5 }}>
                Ao navegar pelo guia ou perfil das empresas parceiras, toque no ícone de coração para salvá-las aqui.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: '30px 16px', textAlign: 'center', color: '#7a6e67', fontSize: '0.82rem' }}>
              Nenhuma empresa favorita corresponde a &quot;{searchFilter}&quot;.
            </div>
          ) : (
            filtered.map((biz) => (
              <BusinessCard
                key={biz.id || biz.slug}
                business={biz}
                onSelect={(slug) => {
                  onClose();
                  onSelectBusiness(slug);
                }}
                onZoomLogo={onZoomLogo}
                isFavorited={true}
                onToggleFavorite={onToggleFavorite}
                onRefer={onRefer}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function LocationModal({
  isOpen,
  onClose,
  selectedCity,
  onSelectCity,
  availableCities,
  businesses = [],
}: {
  isOpen: boolean;
  onClose: () => void;
  selectedCity: string;
  onSelectCity: (city: string) => void;
  availableCities: string[];
  businesses?: Array<{ city?: string | null; state?: string | null }>;
}) {
  const [filter, setFilter] = useState('');
  const [selectedStateUf, setSelectedStateUf] = useState('');
  const [geoState, setGeoState] = useState<{
    status: 'idle' | 'loading' | 'success' | 'error';
    message?: string;
    detectedCity?: string;
    detectedState?: string;
    matchedCity?: string | null;
  }>({ status: 'idle' });

  const citiesByState = useMemo(
    () => buildMobileCitiesByState(businesses, availableCities, LODGE_CITIES_BY_STATE),
    [businesses, availableCities],
  );
  const registeredCities = useMemo(
    () => Array.from(new Set([...Object.values(citiesByState).flat(), ...availableCities])).filter(Boolean),
    [citiesByState, availableCities],
  );

  useEffect(() => {
    if (!isOpen) {
      setGeoState({ status: 'idle' });
      setFilter('');
      setSelectedStateUf('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDetectGPS = () => {
    if (!navigator.geolocation) {
      setGeoState({ status: 'error', message: 'Geolocalização não suportada neste dispositivo.' });
      return;
    }
    setGeoState({ status: 'loading', message: 'Identificando sua localização via GPS...' });
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const resp = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10`,
            { headers: { Accept: 'application/json' } }
          );
          if (!resp.ok) throw new Error('Falha no serviço');
          const data = (await resp.json()) as {
            address?: {
              city?: string;
              town?: string;
              municipality?: string;
              village?: string;
              state?: string;
            };
          };
          const cityName =
            data.address?.city ||
            data.address?.town ||
            data.address?.municipality ||
            data.address?.village ||
            '';
          const stateName = data.address?.state || '';

          const matched = registeredCities.find(
            (c) =>
              cityName &&
              (c.toLowerCase().includes(cityName.toLowerCase()) ||
                cityName.toLowerCase().includes(c.toLowerCase()))
          );

          setGeoState({
            status: 'success',
            detectedCity: cityName || 'Localização Atual',
            detectedState: stateName,
            matchedCity: matched || null,
            message: matched
              ? `Você está em ${cityName}${stateName ? `, ${stateName}` : ''}. Cidade com empresas cadastradas!`
              : `Você está em ${cityName || 'sua região'}${stateName ? `, ${stateName}` : ''}. Ainda não temos empresas cadastradas aqui.`,
          });
        } catch {
          setGeoState({
            status: 'error',
            message: 'Localização obtida, mas não foi possível identificar o nome da cidade. Escolha sua cidade abaixo.',
          });
        }
      },
      (err) => {
        setGeoState({
          status: 'error',
          message:
            err.code === 1
              ? 'Permissão de localização negada pelo dispositivo.'
              : 'Não foi possível obter sua posição via GPS. Escolha sua cidade na lista abaixo.',
        });
      },
      { timeout: 10000, enableHighAccuracy: false }
    );
  };

  const trimmedFilter = filter.trim();
  const quickLocations = trimmedFilter ? filterMobileLocations(trimmedFilter, citiesByState) : null;
  const stateCities = selectedStateUf ? citiesByState[selectedStateUf] || [] : [];

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Escolher localização"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="location-modal-sheet">
        <div className="location-modal-header">
          <div>
            <h2>Escolha sua Localização</h2>
            <p>Busque por nome ou selecione Brasil, estado e cidade</p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Fechar janela"
          >
            ✕
          </button>
        </div>

        <div className="location-modal-body">
          <div className="gps-detect-card">
            <button
              type="button"
              className="gps-detect-btn"
              onClick={handleDetectGPS}
              disabled={geoState.status === 'loading'}
            >
              <FeatureIcon name="map" />
              {geoState.status === 'loading'
                ? 'Detectando sua localização...'
                : 'Usar minha localização atual (GPS)'}
            </button>

            {geoState.status === 'loading' && (
              <div className="gps-result-box">
                <span>{geoState.message}</span>
              </div>
            )}

            {geoState.status === 'error' && (
              <div className="gps-result-box" style={{ color: '#8c2424' }}>
                <span>{geoState.message}</span>
              </div>
            )}

            {geoState.status === 'success' && (
              <div className="gps-result-box">
                <b>📍 {geoState.detectedCity} {geoState.detectedState ? `(${geoState.detectedState})` : ''}</b>
                <span>{geoState.message}</span>
                {geoState.matchedCity ? (
                  <button
                    type="button"
                    className="gps-action-btn"
                    onClick={() => {
                      onSelectCity(geoState.matchedCity!);
                    }}
                  >
                    Selecionar {geoState.matchedCity}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="gps-action-btn"
                    onClick={() => onSelectCity('')}
                  >
                    Ver empresas de todo o Brasil
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="location-section-title">Buscar localidade</div>
          <div className="location-search-input-wrap">
            <input
              type="text"
              className="city-search-input"
              placeholder="Buscar estado ou cidade digitando o nome..."
              aria-label="Buscar estado ou cidade digitando o nome"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            {filter && (
              <button
                type="button"
                className="location-search-clear-btn"
                onClick={() => setFilter('')}
                aria-label="Limpar busca de localização"
              >
                ✕
              </button>
            )}
          </div>

          {quickLocations ? (
            <div className="cities-list" style={{ marginTop: 10 }}>
              {quickLocations.matchesBrazil && (
                <button
                  type="button"
                  className={`location-option-btn ${!selectedCity ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedStateUf('');
                    setFilter('');
                    onSelectCity('');
                  }}
                >
                  <span>🇧🇷 Todo o Brasil (Todas as cidades)</span>
                  {!selectedCity && <span className="location-check">✓</span>}
                </button>
              )}

              {quickLocations.matchedCities.length > 0 && (
                <>
                  <div className="location-section-title">Cidades cadastradas</div>
                  {quickLocations.matchedCities.map((item) => {
                    const isSelected = selectedCity === item.city;
                    return (
                      <button
                        type="button"
                        key={`${item.uf}-${item.city}`}
                        className={`location-option-btn ${isSelected ? 'active' : ''}`}
                        onClick={() => {
                          setFilter('');
                          onSelectCity(item.city);
                        }}
                      >
                        <span>{item.city}</span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="city-state-badge">{item.uf}</span>
                          {isSelected && <span className="location-check">✓</span>}
                        </span>
                      </button>
                    );
                  })}
                </>
              )}

              {quickLocations.matchedStates.length > 0 && (
                <>
                  <div className="location-section-title">Estados</div>
                  {quickLocations.matchedStates.map((st) => (
                    <button
                      type="button"
                      key={st.uf}
                      className="location-option-btn"
                      onClick={() => {
                        setSelectedStateUf(st.uf);
                        setFilter('');
                      }}
                    >
                      <span>{st.name} ({st.uf})</span>
                      <span className="city-state-badge">
                        {st.cityCount > 0 ? `${st.cityCount} cidade${st.cityCount > 1 ? 's' : ''}` : 'Abrir'}
                      </span>
                    </button>
                  ))}
                </>
              )}

              {!quickLocations.matchesBrazil &&
                quickLocations.matchedCities.length === 0 &&
                quickLocations.matchedStates.length === 0 && (
                  <p style={{ textAlign: 'center', color: '#776b65', fontSize: '.82rem', margin: '10px 0' }}>
                    Nenhuma localidade encontrada para &quot;{trimmedFilter}&quot;.
                  </p>
                )}
            </div>
          ) : (
            <>
              <div className="location-section-title">Todas as localidades</div>
              <button
                type="button"
                className={`location-option-btn ${!selectedCity ? 'active' : ''}`}
                onClick={() => {
                  setSelectedStateUf('');
                  onSelectCity('');
                }}
              >
                <span>🇧🇷 Todo o Brasil (Todas as cidades)</span>
                {!selectedCity && <span className="location-check">✓</span>}
              </button>

              <div className="location-section-title">Escolher Estado</div>
              <select
                className="city-search-input"
                aria-label="Escolher Estado"
                value={selectedStateUf}
                onChange={(e) => {
                  setSelectedStateUf(e.target.value);
                  setFilter('');
                }}
              >
                <option value="">Selecione um estado do Brasil...</option>
                {MOBILE_BRAZIL_STATES.map((st) => {
                  const count = (citiesByState[st.uf] || []).length;
                  return (
                    <option key={st.uf} value={st.uf}>
                      {st.name} ({st.uf}){count > 0 ? ` • ${count} ${count === 1 ? 'cidade' : 'cidades'}` : ''}
                    </option>
                  );
                })}
              </select>

              {selectedStateUf && (
                <>
                  <div className="location-section-title">
                    Cidades cadastradas em {STATE_NAMES[selectedStateUf] || selectedStateUf}
                  </div>
                  <div className="city-search-box">
                    <div className="cities-list">
                      {stateCities.map((cityName) => {
                        const isSelected = selectedCity === cityName;
                        return (
                          <button
                            type="button"
                            key={cityName}
                            className={`location-option-btn ${isSelected ? 'active' : ''}`}
                            onClick={() => onSelectCity(cityName)}
                          >
                            <span>{cityName}</span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span className="city-state-badge">{selectedStateUf}</span>
                              {isSelected && <span className="location-check">✓</span>}
                            </span>
                          </button>
                        );
                      })}
                      {stateCities.length === 0 && (
                        <p style={{ textAlign: 'center', color: '#776b65', fontSize: '.82rem', margin: '8px 0' }}>
                          Ainda não há empresas cadastradas em {STATE_NAMES[selectedStateUf] || selectedStateUf}. Em breve novas cidades!
                        </p>
                      )}
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   GUIA DE LOJAS MAÇÔNICAS (Constantes, Helpers, Cards, Seção Home, Tela, Modal)
   ========================================================================== */

const STATE_NAMES: Record<string, string> = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal',
  ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí',
  RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima',
  SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
};

const LODGE_CITIES_BY_STATE: Record<string, string[]> = {
  AC: ['Rio Branco', 'Cruzeiro do Sul', 'Sena Madureira'],
  AL: ['Maceió', 'Arapiraca', 'Palmeira dos Índios', 'Rio Largo'],
  AP: ['Macapá', 'Santana', 'Laranjal do Jari'],
  AM: ['Manaus', 'Parintins', 'Itacoatiara', 'Manacapuru'],
  BA: ['Feira de Santana', 'Salvador', 'Itapebi', 'Riachão do Jacuípe', 'Santo Amaro', 'São Sebastião do Passé', 'Vitória da Conquista', 'Camaçari', 'Itabuna', 'Ilhéus', 'Juazeiro', 'Porto Seguro', 'Barreiras', 'Jequié', 'Alagoinhas', 'Teixeira de Freitas'],
  CE: ['Fortaleza', 'Caucaia', 'Juazeiro do Norte', 'Maracanaú', 'Sobral', 'Crato'],
  DF: ['Brasília', 'Ceilândia', 'Taguatinga', 'Samambaia', 'Plano Piloto', 'Águas Claras', 'Gama'],
  ES: ['Barra de São Francisco', 'Ecoporanga', 'Venda Nova do Imigrante', 'Viana', 'Vitória', 'Vila Velha', 'Serra', 'Cariacica', 'Cachoeiro de Itapemirim', 'Linhares', 'São Mateus', 'Colatina', 'Guarapari'],
  GO: ['Goiânia', 'Aparecida de Goiânia', 'Anápolis', 'Rio Verde', 'Luziânia', 'Águas Lindas de Goiás', 'Valparaíso de Goiás'],
  MA: ['São Luís', 'Imperatriz', 'São José de Ribamar', 'Timon', 'Caxias'],
  MT: ['Porto Esperidião', 'Tangará da Serra', 'Cuiabá', 'Várzea Grande', 'Rondonópolis', 'Sinop', 'Sorriso'],
  MS: ['Ivinhema', 'Mundo Novo', 'Campo Grande', 'Dourados', 'Três Lagoas', 'Corumbá', 'Ponta Porã'],
  MG: ['Belo Horizonte', 'Uberlândia', 'Contagem', 'Juiz de Fora', 'Betim', 'Montes Claros', 'Ribeirão das Neves', 'Uberaba', 'Governador Valadares', 'Ipatinga', 'Sete Lagoas', 'Divinópolis'],
  PA: ['Belém', 'Ananindeua', 'Santarém', 'Marabá', 'Parauapebas', 'Castanhal'],
  PB: ['João Pessoa', 'Piancó', 'Campina Grande', 'Santa Rita', 'Patos', 'Bayeux', 'Sousa', 'Cajazeiras'],
  PR: ['Curitiba', 'Maringá', 'Toledo', 'Londrina', 'Ponta Grossa', 'Cascavel', 'São José dos Pinhais', 'Foz do Iguaçu'],
  PE: ['Gravatá', 'Olinda', 'Recife', 'Jaboatão dos Guararapes', 'Caruaru', 'Petrolina', 'Paulista', 'Cabo de Santo Agostinho'],
  PI: ['Teresina', 'Parnaíba', 'Picos', 'Piripiri', 'Floriano'],
  RJ: ['Rio de Janeiro', 'Vassouras', 'São Gonçalo', 'Duque de Caxias', 'Nova Iguaçu', 'Niterói', 'Belford Roxo', 'Campos dos Goytacazes', 'São João de Meriti', 'Petrópolis', 'Volta Redonda', 'Macaé', 'Magé', 'Itaboraí', 'Cabo Frio', 'Angra dos Reis', 'Nova Friburgo', 'Barra Mansa', 'Mesquita', 'Teresópolis'],
  RN: ['Pau dos Ferros', 'Natal', 'Mossoró', 'Parnamirim', 'São Gonçalo do Amarante', 'Ceará-Mirim', 'Macaíba', 'Caicó'],
  RS: ['Porto Alegre', 'Caxias do Sul', 'Canoas', 'Pelotas', 'Santa Maria', 'Gravataí', 'Viamão', 'Novo Hamburgo', 'São Leopoldo', 'Rio Grande', 'Passo Fundo'],
  RO: ['Colorado do Oeste', 'Porto Velho', 'Ji-Paraná', 'Ariquemes', 'Vilhena', 'Cacoal'],
  RR: ['Boa Vista', 'Caracaraí', 'Rorainópolis'],
  SC: ['Florianópolis', 'Joinville', 'Blumenau', 'São José', 'Chapecó', 'Itajaí', 'Criciúma', 'Jaraguá do Sul', 'Palhoça', 'Lages', 'Balneário Camboriú', 'Brusque'],
  SP: ['Andradina', 'Capão Bonito', 'Catanduva', 'Espírito Santo do Pinhal', 'Itirapina', 'Juquiá', 'Pradópolis', 'São Paulo', 'Tatuí', 'Teodoro Sampaio', 'Guarulhos', 'Campinas', 'São Bernardo do Campo', 'Santo André', 'São José dos Campos', 'Osasco', 'Ribeirão Preto', 'Sorocaba', 'Santos', 'São José do Rio Preto', 'Mogi das Cruzes', 'Jundiaí', 'Piracicaba', 'Bauru', 'Franca', 'Itaquaquecetuba', 'São Vicente', 'Carapicuíba', 'Praia Grande'],
  SE: ['Aracaju', 'Nossa Senhora do Socorro', 'Lagarto', 'Itabaiana', 'São Cristóvão', 'Estância'],
  TO: ['Palmas', 'Araguaína', 'Gurupi', 'Porto Nacional'],
};

const DAYS_OF_WEEK = [
  { value: 'segunda', label: 'Segunda-feira' },
  { value: 'terca', label: 'Terça-feira' },
  { value: 'quarta', label: 'Quarta-feira' },
  { value: 'quinta', label: 'Quinta-feira' },
  { value: 'sexta', label: 'Sexta-feira' },
  { value: 'sabado', label: 'Sábado' },
  { value: 'domingo', label: 'Domingo' },
];

const DEFAULT_POTENCIES = [
  { slug: 'GOB', name: 'Grande Oriente do Brasil (GOB)', abbreviation: 'GOB' },
  { slug: 'CMSB', name: 'Confederação da Maçonaria Simbólica do Brasil (CMSB)', abbreviation: 'CMSB' },
  { slug: 'COMAB', name: 'Confederação Maçônica do Brasil (COMAB)', abbreviation: 'COMAB' },
  { slug: 'GOSP', name: 'Grande Oriente de São Paulo (GOSP)', abbreviation: 'GOSP' },
];

const DEFAULT_RITES = [
  { slug: 'reaa', name: 'Rito Escocês Antigo e Aceito (REAA)' },
  { slug: 'york', name: 'Rito York' },
  { slug: 'moderno', name: 'Rito Moderno ou Francês' },
  { slug: 'adonhiramita', name: 'Rito Adonhiramita' },
  { slug: 'brasileiro', name: 'Rito Brasileiro' },
  { slug: 'schroeder', name: 'Rito de Schröder' },
];

function canonicalPotencyCode(raw?: string | null): string {
  const original = String(raw ?? '').trim();
  if (!original) return '';
  const upper = original.toUpperCase();
  if (upper.includes('MESTRE') || upper.includes('APRENDIZ') || upper.includes('COMPANHEIRO')) return '';
  if (upper.includes('CMSB') || upper.includes('GLEB') || upper.includes('GLMMG') || upper.includes('GLESP') || upper.includes('GLMERJ') || upper.includes('GLSC') || upper.includes('GRANDE LOJA')) return 'CMSB';
  if (upper.includes('GOSP') || upper.includes('GRANDE ORIENTE DE SÃO PAULO') || upper.includes('GRANDE ORIENTE DE SAO PAULO')) return 'GOSP';
  if (upper.includes('COMAB') || upper.includes('GOP') || upper.includes('GRANDE ORIENTE - COMAB')) return 'COMAB';
  if (upper.includes('GOB') || upper.includes('GRANDE ORIENTE DO BRASIL')) return 'GOB';
  const text = original
    .replace(/\s*\([^)]*\)?\s*$/, '')
    .replace(/\s*\)+\s*$/, '')
    .replace(/\s*[-–—]\s*$/, '')
    .trim();
  if (!text) return '';
  const ufs = 'AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO';
  const ufSuffix = new RegExp('^(.+?)[\\s/\\-–]+(?:' + ufs + ')\\s*$', 'i');
  const base = text.match(ufSuffix)?.[1]?.trim() || text;
  return /^[A-Za-zÀ-ÿ0-9.]+$/.test(base) ? base.toUpperCase() : base;
}

const GENERIC_CRESTS: Record<string, string> = {
  GOB: './lojas/genericos/logo-generico-gob-baiano.jpg',
  COMAB: './lojas/genericos/logo-generico-comab.png',
  GOSP: './lojas/genericos/logo-generico-gosp.jpg',
  CMSB: './lojas/genericos/logo-generico-cmsb.webp',
};

function genericCrestForPotency(potency?: string | null): string | null {
  const raw = String(potency ?? '').trim();
  if (!raw) return null;
  const code = canonicalPotencyCode(raw).toUpperCase();
  if (GENERIC_CRESTS[code]) return GENERIC_CRESTS[code];
  const words = raw.toUpperCase().split(/[^A-ZÀ-Ý0-9]+/).filter(Boolean);
  const bySigla = words.find((w) => GENERIC_CRESTS[w]);
  if (bySigla) return GENERIC_CRESTS[bySigla] || null;
  const lower = raw.toLowerCase();
  if (lower.includes('oriente do brasil') || lower.includes('gob')) return GENERIC_CRESTS.GOB || null;
  if (lower.includes('grande loja') || lower.includes('cmsb') || lower.includes('gleb') || lower.includes('glmmg') || lower.includes('glesp')) return GENERIC_CRESTS.CMSB || null;
  if (lower.includes('comab') || lower.includes('independente')) return GENERIC_CRESTS.COMAB || null;
  return null;
}

function formatMeetingTime(time?: string | null): string | null {
  const text = (time ?? '').trim();
  if (!text) return null;
  const match = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return text;
  const hour = Number(match[1]);
  const minutes = match[2];
  return minutes === '00' ? `${hour}h` : `${hour}h${minutes}`;
}

const DAY_LABELS: Record<string, string> = {
  segunda: 'Segunda-feira',
  terca: 'Terça-feira',
  quarta: 'Quarta-feira',
  quinta: 'Quinta-feira',
  sexta: 'Sexta-feira',
  sabado: 'Sábado',
  domingo: 'Domingo',
};

function formatMeetingDay(day?: string | null, label?: string | null): string | null {
  const raw = (day ?? '').trim();
  if (!raw) return null;
  const base = DAY_LABELS[raw.toLowerCase()] || raw;
  const rule = (label ?? '').match(/^(.+?)\s+do mês$/i)?.[1];
  return rule ? `${rule} ${base}` : base;
}

const DEFAULT_LODGES: MobileLodgeCardData[] = [
  {
    id: 'lodge-1',
    slug: 'fraternidade-feirense-35',
    name: 'Fraternidade Feirense',
    code_number: 35,
    potency: 'GLEB',
    potency_name: 'Grande Loja Maçônica da Bahia (GLEB)',
    rite: 'R.E.A.A.',
    city: 'Feira de Santana',
    state: 'BA',
    address: 'Rua Visconde de Mauá, 120 - Centro',
    primary_meeting: { day: 'segunda', time: '20:00', label: 'Semanal' },
    worshipful_master_name: 'Ir. Carlos Alberto Mendes',
    is_featured: true,
    logo_url: null,
    cover_url: null,
  },
  {
    id: 'lodge-2',
    slug: 'harmonia-e-verdade-12',
    name: 'Harmonia e Verdade',
    code_number: 12,
    potency: 'GOB',
    potency_name: 'Grande Oriente do Brasil (GOB)',
    rite: 'R.E.A.A.',
    city: 'Feira de Santana',
    state: 'BA',
    address: 'Av. Senhor dos Passos, 840 - Centro',
    primary_meeting: { day: 'terca', time: '19:30', label: 'Semanal' },
    worshipful_master_name: 'Ir. José Eduardo Ribeiro',
    is_featured: true,
    logo_url: null,
    cover_url: null,
  },
  {
    id: 'lodge-3',
    slug: 'luz-e-sabedoria-88',
    name: 'Luz e Sabedoria',
    code_number: 88,
    potency: 'GOB',
    potency_name: 'Grande Oriente do Brasil (GOB)',
    rite: 'York',
    city: 'Salvador',
    state: 'BA',
    address: 'Rua Chile, 45 - Centro Histórico',
    primary_meeting: { day: 'quarta', time: '20:00', label: 'Semanal' },
    worshipful_master_name: 'Ir. Antônio Marcos Santana',
    is_featured: true,
    logo_url: null,
    cover_url: null,
  },
  {
    id: 'lodge-4',
    slug: 'vigilantes-do-oriente-104',
    name: 'Vigilantes do Oriente',
    code_number: 104,
    potency: 'GLEB',
    potency_name: 'Grande Loja Maçônica da Bahia (GLEB)',
    rite: 'Schröder',
    city: 'Salvador',
    state: 'BA',
    address: 'Av. Tancredo Neves, 1200 - Caminho das Árvores',
    primary_meeting: { day: 'quinta', time: '20:00', label: 'Semanal' },
    worshipful_master_name: 'Ir. Marcos Vinícius Neves',
    is_featured: false,
    logo_url: null,
    cover_url: null,
  },
  {
    id: 'lodge-5',
    slug: 'piratininga-1',
    name: 'Piratininga',
    code_number: 1,
    potency: 'GOB',
    potency_name: 'Grande Oriente do Brasil (GOB)',
    rite: 'Moderno',
    city: 'São Paulo',
    state: 'SP',
    address: 'Rua São Bento, 300 - Centro',
    primary_meeting: { day: 'terca', time: '20:00', label: 'Semanal' },
    worshipful_master_name: 'Ir. Fernando de Abreu Silva',
    is_featured: true,
    logo_url: null,
    cover_url: null,
  },
  {
    id: 'lodge-6',
    slug: 'acacia-paulistana-45',
    name: 'Acácia Paulistana',
    code_number: 45,
    potency: 'CMSB',
    potency_name: 'Grande Loja do Estado de São Paulo (GLESP)',
    rite: 'R.E.A.A.',
    city: 'São Paulo',
    state: 'SP',
    address: 'Rua Pamplona, 650 - Jardim Paulista',
    primary_meeting: { day: 'quarta', time: '20:00', label: 'Semanal' },
    worshipful_master_name: 'Ir. Paulo Roberto Silveira',
    is_featured: false,
    logo_url: null,
    cover_url: null,
  },
  {
    id: 'lodge-7',
    slug: 'uniao-e-trabalho-67',
    name: 'União e Trabalho',
    code_number: 67,
    potency: 'GLMMG',
    potency_name: 'Grande Loja Maçônica de Minas Gerais (GLMMG)',
    rite: 'Adonhiramita',
    city: 'Belo Horizonte',
    state: 'MG',
    address: 'Av. Afonso Pena, 1500 - Funcionários',
    primary_meeting: { day: 'sexta', time: '19:30', label: 'Semanal' },
    worshipful_master_name: 'Ir. Rodrigo Guimarães Castro',
    is_featured: false,
    logo_url: null,
    cover_url: null,
  },
  {
    id: 'lodge-8',
    slug: 'estrela-do-sul-23',
    name: 'Estrela do Sul',
    code_number: 23,
    potency: 'COMAB',
    potency_name: 'Grande Oriente do Paraná (GOP)',
    rite: 'Brasileiro',
    city: 'Curitiba',
    state: 'PR',
    address: 'Rua XV de Novembro, 800 - Centro',
    primary_meeting: { day: 'segunda', time: '20:00', label: 'Semanal' },
    worshipful_master_name: 'Ir. Luiz Fernando Bastos',
    is_featured: false,
    logo_url: null,
    cover_url: null,
  },
];

function LodgeCardWebReplica({
  lodge,
  onSelect,
}: {
  lodge: MobileLodgeCardData;
  onSelect?: (slug: string) => void;
}) {
  const [imgError, setImgError] = useState(false);
  const crestSrc = !imgError && lodge.logo_url
    ? lodge.logo_url
    : genericCrestForPotency(lodge.potency) || null;

  const meetingDay = formatMeetingDay(lodge.primary_meeting?.day, lodge.primary_meeting?.label);
  const meetingTime = formatMeetingTime(lodge.primary_meeting?.time);

  const mapsUrl = lodge.latitude && lodge.longitude
    ? `https://www.google.com/maps/search/?api=1&query=${lodge.latitude},${lodge.longitude}`
    : lodge.address && lodge.city
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lodge.name}, ${lodge.address}, ${lodge.city} - ${lodge.state || ''}`)}`
      : null;

  const potencyCode = canonicalPotencyCode(lodge.potency);

  return (
    <article
      className="lodge-card-replica"
      onClick={() => onSelect?.(lodge.slug)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.(lodge.slug);
        }
      }}
    >
      <div className="lodge-card-cover">
        {lodge.cover_url ? (
          <img
            src={lodge.cover_url}
            alt={lodge.name}
            className="lodge-card-cover-img"
            loading="lazy"
          />
        ) : (
          <div className="lodge-card-cover-pattern" />
        )}

        {lodge.is_featured && (
          <div className="lodge-card-featured-badge">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" width="12" height="12">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>Loja em Destaque</span>
          </div>
        )}

        <div className="lodge-card-crest-wrapper">
          <div className="lodge-card-crest-box">
            {crestSrc ? (
              <img
                src={crestSrc}
                alt={`Brasão ${lodge.name}`}
                className="lodge-card-crest-img"
                loading="lazy"
                onError={() => setImgError(true)}
              />
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="#78350f" strokeWidth="1.8" width="36" height="36">
                <path d="M6.5 20 12 4l5.5 16M9 13h6" />
                <path d="m5 10 7 10 7-10M8 14h8" />
                <circle cx="12" cy="10" r="1.2" fill="#78350f" />
              </svg>
            )}
          </div>
        </div>
      </div>

      <div className="lodge-card-content">
        <div>
          <div className="lodge-card-tags-row">
            {potencyCode && (
              <span className="lodge-card-potency-badge">
                {potencyCode}
              </span>
            )}
            {lodge.rite && (
              <span className="lodge-card-rite-badge">
                {lodge.rite}
              </span>
            )}
          </div>

          <h3 className="lodge-card-title" style={{ marginTop: 6 }}>
            {lodge.name} {lodge.code_number ? `nº ${lodge.code_number}` : ''}
          </h3>

          {(lodge.city || lodge.state) && (
            <div className="lodge-card-location" style={{ marginTop: 4 }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="13" height="13">
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span>
                {lodge.city || ''}{lodge.city && lodge.state ? `, ${lodge.state}` : lodge.state || ''}
              </span>
            </div>
          )}
        </div>

        <div className="lodge-card-info-box">
          {meetingDay && (
            <div className="lodge-card-info-item">
              <svg viewBox="0 0 24 24" fill="none" stroke="#78350f" strokeWidth="2" width="13" height="13">
                <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
                <line x1="16" x2="16" y1="2" y2="6" />
                <line x1="8" x2="8" y1="2" y2="6" />
                <line x1="3" x2="21" y1="10" y2="10" />
              </svg>
              <span>
                Reuniões: <strong>{meetingDay}</strong>
                {meetingTime && ` • ${meetingTime}`}
              </span>
            </div>
          )}
          {lodge.worshipful_master_name && (
            <div className="lodge-card-info-item" style={{ fontSize: '0.72rem', color: '#57534e' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#a8a29e" strokeWidth="2" width="13" height="13">
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span>
                Venerável: <strong style={{ color: '#292524' }}>{lodge.worshipful_master_name}</strong>
              </span>
            </div>
          )}
        </div>

        <div className="lodge-card-actions">
          <button
            type="button"
            className="lodge-card-primary-btn"
            onClick={(e) => {
              e.stopPropagation();
              onSelect?.(lodge.slug);
            }}
          >
            <span>Ver informações</span>
            <span aria-hidden="true">→</span>
          </button>

          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="lodge-card-maps-btn"
              title="Abrir no Google Maps / Como chegar"
              aria-label="Abrir localização no Google Maps"
              onClick={(e) => e.stopPropagation()}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                <polygon points="3 11 22 2 13 21 11 13 3 11" />
              </svg>
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

function HomeLodgesSection({
  onSelectLodge,
  onNavigateToLojas,
}: {
  onSelectLodge?: (slug: string) => void;
  onNavigateToLojas?: () => void;
}) {
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [potency, setPotency] = useState('');
  const [rite, setRite] = useState('');
  const [day, setDay] = useState('');
  const [isSearched, setIsSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<MobileLodgeCardData[]>([]);
  const [totalCount, setTotalCount] = useState(0);

  const guideServiceRef = useRef(createMobileGuideService());

  const hasFilter = Boolean(state || city || potency || rite || day);

  const availableCities = useMemo(() => {
    if (state && LODGE_CITIES_BY_STATE[state]) {
      return LODGE_CITIES_BY_STATE[state];
    }
    const all = new Set<string>();
    Object.values(LODGE_CITIES_BY_STATE).forEach((cities) => cities.forEach((c) => all.add(c)));
    return Array.from(all).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [state]);

  const handleClear = () => {
    setState('');
    setCity('');
    setPotency('');
    setRite('');
    setDay('');
    setIsSearched(false);
    setResults([]);
    setTotalCount(0);
  };

  const handleSearch = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!hasFilter) return;

    setLoading(true);
    setIsSearched(true);

    try {
      const res = await guideServiceRef.current.searchLodges({
        state: state || undefined,
        city: city || undefined,
        potency: potency || undefined,
        rite: rite || undefined,
        meetingDay: day || undefined,
      }, 1, 6);

      if (res && res.items.length > 0) {
        setResults(res.items);
        setTotalCount(res.total);
      } else {
        const filtered = DEFAULT_LODGES.filter((lodge) => {
          if (state && lodge.state?.toLowerCase() !== state.toLowerCase()) return false;
          if (city && !lodge.city?.toLowerCase().includes(city.toLowerCase())) return false;
          if (potency && !lodge.potency?.toLowerCase().includes(potency.toLowerCase())) return false;
          if (rite && !lodge.rite?.toLowerCase().includes(rite.toLowerCase())) return false;
          if (day && lodge.primary_meeting?.day?.toLowerCase() !== day.toLowerCase()) return false;
          return true;
        });
        setResults(filtered);
        setTotalCount(filtered.length);
      }
    } catch {
      const filtered = DEFAULT_LODGES.filter((lodge) => {
        if (state && lodge.state?.toLowerCase() !== state.toLowerCase()) return false;
        if (city && !lodge.city?.toLowerCase().includes(city.toLowerCase())) return false;
        if (potency && !lodge.potency?.toLowerCase().includes(potency.toLowerCase())) return false;
        if (rite && !lodge.rite?.toLowerCase().includes(rite.toLowerCase())) return false;
        if (day && lodge.primary_meeting?.day?.toLowerCase() !== day.toLowerCase()) return false;
        return true;
      });
      setResults(filtered);
      setTotalCount(filtered.length);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="lodges-section-container" aria-labelledby="home-lodges-title">
      <div className="lodges-section-header">
        <div className="lodges-section-title-row">
          <span className="lodges-section-icon" aria-hidden="true">🏛️</span>
          <h2 id="home-lodges-title" className="lodges-section-title">Guia de Lojas Maçônicas</h2>
        </div>
        <p className="lodges-section-subtitle">
          Encontre lojas maçônicas em todo o Brasil e consulte informações para sua visita fraternal.
        </p>
      </div>

      <form onSubmit={handleSearch} className="lodges-filter-bar">
        <div className="lodges-filter-grid">
          <div className="lodges-filter-field">
            <label className="lodges-filter-label" htmlFor="home-lodge-state">Estado</label>
            <select
              id="home-lodge-state"
              className="lodges-filter-select"
              value={state}
              onChange={(e) => {
                const nextState = e.target.value;
                setState(nextState);
                if (nextState && city) {
                  const allowed = LODGE_CITIES_BY_STATE[nextState] || [];
                  if (!allowed.includes(city)) setCity('');
                }
              }}
            >
              <option value="">Todos os Estados</option>
              {Object.entries(STATE_NAMES).map(([uf, name]) => (
                <option key={uf} value={uf}>
                  {uf} — {name}
                </option>
              ))}
            </select>
          </div>

          <div className="lodges-filter-field">
            <label className="lodges-filter-label" htmlFor="home-lodge-city">Cidade</label>
            <select
              id="home-lodge-city"
              className="lodges-filter-select"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            >
              <option value="">{state ? `Todas as Cidades (${state})` : 'Todas as Cidades'}</option>
              {availableCities.map((cityName) => (
                <option key={cityName} value={cityName}>
                  {cityName}
                </option>
              ))}
            </select>
          </div>

          <div className="lodges-filter-field">
            <label className="lodges-filter-label" htmlFor="home-lodge-potency">Potência</label>
            <select
              id="home-lodge-potency"
              className="lodges-filter-select"
              value={potency}
              onChange={(e) => setPotency(e.target.value)}
            >
              <option value="">Todas as Potências</option>
              {DEFAULT_POTENCIES.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.abbreviation}
                </option>
              ))}
            </select>
          </div>

          <div className="lodges-filter-field">
            <label className="lodges-filter-label" htmlFor="home-lodge-rite">Rito</label>
            <select
              id="home-lodge-rite"
              className="lodges-filter-select"
              value={rite}
              onChange={(e) => setRite(e.target.value)}
            >
              <option value="">Todos os Ritos</option>
              {DEFAULT_RITES.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lodges-filter-field" style={{ gridColumn: 'span 2' }}>
            <label className="lodges-filter-label" htmlFor="home-lodge-day">Dia da Reunião</label>
            <select
              id="home-lodge-day"
              className="lodges-filter-select"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            >
              <option value="">Qualquer dia de reunião</option>
              {DAYS_OF_WEEK.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="lodges-filter-actions">
          {hasFilter && (
            <button type="button" onClick={handleClear} className="lodges-clear-btn">
              Limpar
            </button>
          )}
          <button
            type="submit"
            disabled={!hasFilter || loading}
            className="lodges-search-btn"
          >
            {loading ? 'Buscando...' : 'Buscar lojas'}
          </button>
        </div>
      </form>

      {!isSearched && !loading && (
        <div style={{
          background: '#ffffff',
          border: '1.5px dashed #e7e5e4',
          borderRadius: 14,
          padding: '24px 16px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
        }}>
          <span style={{ fontSize: '1.8rem' }}>🏛️</span>
          <p style={{ margin: 0, fontSize: '0.8rem', color: '#57534e', lineHeight: 1.4 }}>
            Escolha <strong>estado, cidade, potência, rito ou dia de reunião</strong> e clique em <strong>Buscar lojas</strong>.
          </p>
          <button
            type="button"
            onClick={onNavigateToLojas}
            className="lodges-view-all-link"
            style={{ background: 'none', border: 'none', cursor: 'pointer', marginTop: 4 }}
          >
            Ou veja o diretório completo de lojas →
          </button>
        </div>
      )}

      {loading && (
        <div style={{ textAlign: 'center', padding: '24px 16px', color: '#78350f', fontSize: '0.84rem' }}>
          <div className="pull-refresh-spinner" style={{ margin: '0 auto 8px' }} />
          Buscando lojas maçônicas...
        </div>
      )}

      {isSearched && !loading && results.length === 0 && (
        <div style={{
          background: '#ffffff',
          border: '1px solid #e7e5e4',
          borderRadius: 14,
          padding: '24px 16px',
          textAlign: 'center',
          color: '#6b7280',
          fontSize: '0.82rem',
        }}>
          Nenhuma Loja Maçônica encontrada com os filtros selecionados.
        </div>
      )}

      {isSearched && !loading && results.length > 0 && (
        <>
          <div className="lodges-cards-grid">
            {results.map((lodge) => (
              <LodgeCardWebReplica
                key={lodge.id}
                lodge={lodge}
                onSelect={onSelectLodge}
              />
            ))}
          </div>

          <div className="lodges-section-footer">
            <span>Mostrando {results.length} de {totalCount} {totalCount === 1 ? 'loja' : 'lojas'}.</span>
            <button
              type="button"
              onClick={onNavigateToLojas}
              className="lodges-view-all-link"
              style={{ background: 'none', border: 'none', cursor: 'pointer' }}
            >
              Ver no diretório →
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function LojasScreen({
  onSelectLodge,
  externalSearch = '',
  externalPotency = '',
  onChangeExternalPotency,
}: {
  onSelectLodge?: (slug: string) => void;
  externalSearch?: string;
  externalPotency?: string;
  onChangeExternalPotency?: (pot: string) => void;
}) {
  const [search, setSearch] = useState(externalSearch);
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [potency, setPotency] = useState(externalPotency);

  useEffect(() => {
    setSearch(externalSearch);
  }, [externalSearch]);

  useEffect(() => {
    setPotency(externalPotency);
  }, [externalPotency]);
  const [rite, setRite] = useState('');
  const [day, setDay] = useState('');
  const [lodges, setLodges] = useState<MobileLodgeCardData[]>(DEFAULT_LODGES);
  const [total, setTotal] = useState<number>(DEFAULT_LODGES.length);
  const [loading, setLoading] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  const guideServiceRef = useRef(createMobileGuideService());

  const hasFilter = Boolean(search || state || city || potency || rite || day);

  const performSearch = async () => {
    setLoading(true);
    try {
      const res = await guideServiceRef.current.searchLodges({
        state: state || undefined,
        city: city || undefined,
        potency: potency || undefined,
        rite: rite || undefined,
        meetingDay: day || undefined,
        query: search || undefined,
      }, 1, 24);

      const filterLocalLodges = () => {
        const queryClean = search.trim().toLowerCase();
        const terms = queryClean.split(/\s+/).filter(Boolean);
        return DEFAULT_LODGES.filter((lodge) => {
          if (terms.length > 0) {
            const haystack = [
              lodge.name,
              String(lodge.code_number || ''),
              lodge.city || '',
              lodge.state || '',
              lodge.potency || '',
              lodge.potency_name || '',
              canonicalPotencyCode(lodge.potency),
              lodge.rite || '',
              lodge.primary_meeting?.day || '',
              formatMeetingDay(lodge.primary_meeting?.day, lodge.primary_meeting?.label) || '',
            ]
              .join(' ')
              .toLowerCase();
            if (!terms.every((t) => haystack.includes(t))) return false;
          }
          if (state && lodge.state?.toLowerCase() !== state.toLowerCase()) return false;
          if (city && !lodge.city?.toLowerCase().includes(city.toLowerCase())) return false;
          if (potency) {
            const pTarget = canonicalPotencyCode(potency).toLowerCase();
            const pLodge = canonicalPotencyCode(lodge.potency).toLowerCase();
            if (pLodge !== pTarget && !lodge.potency?.toLowerCase().includes(potency.toLowerCase())) return false;
          }
          if (rite && !lodge.rite?.toLowerCase().includes(rite.toLowerCase())) return false;
          if (day && lodge.primary_meeting?.day?.toLowerCase() !== day.toLowerCase()) return false;
          return true;
        });
      };

      if (res && res.items.length > 0) {
        setLodges(res.items);
        setTotal(res.total);
      } else {
        const filtered = filterLocalLodges();
        setLodges(filtered);
        setTotal(filtered.length);
      }
    } catch {
      const queryClean = search.trim().toLowerCase();
      const terms = queryClean.split(/\s+/).filter(Boolean);
      const filtered = DEFAULT_LODGES.filter((lodge) => {
        if (terms.length > 0) {
          const haystack = [
            lodge.name,
            String(lodge.code_number || ''),
            lodge.city || '',
            lodge.state || '',
            lodge.potency || '',
            lodge.potency_name || '',
            canonicalPotencyCode(lodge.potency),
            lodge.rite || '',
            lodge.primary_meeting?.day || '',
            formatMeetingDay(lodge.primary_meeting?.day, lodge.primary_meeting?.label) || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!terms.every((t) => haystack.includes(t))) return false;
        }
        if (state && lodge.state?.toLowerCase() !== state.toLowerCase()) return false;
        if (city && !lodge.city?.toLowerCase().includes(city.toLowerCase())) return false;
        if (potency) {
          const pTarget = canonicalPotencyCode(potency).toLowerCase();
          const pLodge = canonicalPotencyCode(lodge.potency).toLowerCase();
          if (pLodge !== pTarget && !lodge.potency?.toLowerCase().includes(potency.toLowerCase())) return false;
        }
        if (rite && !lodge.rite?.toLowerCase().includes(rite.toLowerCase())) return false;
        if (day && lodge.primary_meeting?.day?.toLowerCase() !== day.toLowerCase()) return false;
        return true;
      });
      setLodges(filtered);
      setTotal(filtered.length);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    performSearch();
  }, [search, state, city, potency, rite, day]);

  const availableCities = useMemo(() => {
    if (state && LODGE_CITIES_BY_STATE[state]) {
      return LODGE_CITIES_BY_STATE[state];
    }
    const all = new Set<string>();
    Object.values(LODGE_CITIES_BY_STATE).forEach((cities) => cities.forEach((c) => all.add(c)));
    return Array.from(all).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [state]);

  const handleClearFilters = () => {
    setSearch('');
    setState('');
    setCity('');
    setPotency('');
    onChangeExternalPotency?.('');
    setRite('');
    setDay('');
  };

  return (
    <div className="lojas-screen">
      <div className="lojas-screen-header">
        <h1 className="lojas-screen-title">🏛️ Lojas Maçônicas</h1>
        <p className="lojas-screen-desc">
          Diretório oficial de Oficinas e Templos regulares. Pesquise por nome, número, cidade, potência, rito e dia da reunião.
        </p>
      </div>

      <form
        className="lojas-search-bar"
        onSubmit={(e) => {
          e.preventDefault();
          performSearch();
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="#78716c" strokeWidth="2" width="16" height="16">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="search"
          className="lojas-search-input"
          placeholder="Buscar por cidade, potência, dia da reunião ou nome da loja..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setIsFilterOpen(!isFilterOpen)}
          style={{
            background: isFilterOpen ? '#fef3c7' : '#f5f5f4',
            border: '1px solid',
            borderColor: isFilterOpen ? '#fde68a' : '#e7e5e4',
            borderRadius: 8,
            padding: '5px 9px',
            fontSize: '0.74rem',
            fontWeight: 700,
            color: isFilterOpen ? '#78350f' : '#44403c',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            cursor: 'pointer',
          }}
        >
          <span>Filtros</span>
          <span>{isFilterOpen ? '▲' : '▼'}</span>
        </button>
      </form>

      {isFilterOpen && (
        <div className="lodges-filter-bar" style={{ animation: 'fadeIn 0.2s ease-out' }}>
          <div className="lodges-filter-grid">
            <div className="lodges-filter-field">
              <label className="lodges-filter-label" htmlFor="lojas-filter-state">Estado</label>
              <select
                id="lojas-filter-state"
                className="lodges-filter-select"
                value={state}
                onChange={(e) => {
                  const nextState = e.target.value;
                  setState(nextState);
                  if (nextState && city) {
                    const allowed = LODGE_CITIES_BY_STATE[nextState] || [];
                    if (!allowed.includes(city)) setCity('');
                  }
                }}
              >
                <option value="">Todos os Estados</option>
                {Object.entries(STATE_NAMES).map(([uf, name]) => (
                  <option key={uf} value={uf}>
                    {uf} — {name}
                  </option>
                ))}
              </select>
            </div>

            <div className="lodges-filter-field">
              <label className="lodges-filter-label" htmlFor="lojas-filter-city">Cidade</label>
              <select
                id="lojas-filter-city"
                className="lodges-filter-select"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              >
                <option value="">{state ? `Todas as Cidades (${state})` : 'Todas as Cidades'}</option>
                {availableCities.map((cityName) => (
                  <option key={cityName} value={cityName}>
                    {cityName}
                  </option>
                ))}
              </select>
            </div>

            <div className="lodges-filter-field">
              <label className="lodges-filter-label" htmlFor="lojas-filter-potency">Potência</label>
              <select
                id="lojas-filter-potency"
                className="lodges-filter-select"
                value={potency}
                onChange={(e) => setPotency(e.target.value)}
              >
                <option value="">Todas as Potências</option>
                {DEFAULT_POTENCIES.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="lodges-filter-field">
              <label className="lodges-filter-label" htmlFor="lojas-filter-rite">Rito</label>
              <select
                id="lojas-filter-rite"
                className="lodges-filter-select"
                value={rite}
                onChange={(e) => setRite(e.target.value)}
              >
                <option value="">Todos os Ritos</option>
                {DEFAULT_RITES.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="lodges-filter-field" style={{ gridColumn: 'span 2' }}>
              <label className="lodges-filter-label" htmlFor="lojas-filter-day">Dia da Reunião</label>
              <select
                id="lojas-filter-day"
                className="lodges-filter-select"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              >
                <option value="">Qualquer dia de reunião</option>
                {DAYS_OF_WEEK.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="lodges-filter-actions">
            {hasFilter && (
              <button type="button" onClick={handleClearFilters} className="lodges-clear-btn">
                Limpar tudo
              </button>
            )}
            <button
              type="button"
              onClick={performSearch}
              className="lodges-search-btn"
            >
              Aplicar filtros
            </button>
          </div>
        </div>
      )}

      <div className="lojas-results-summary-row">
        <span>
          <strong className="lojas-results-count">{total}</strong> {total === 1 ? 'loja encontrada' : 'lojas encontradas'}
        </span>
        {hasFilter && (
          <button
            type="button"
            onClick={handleClearFilters}
            style={{ background: 'none', border: 'none', color: '#b45309', fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer' }}
          >
            Limpar filtros ✕
          </button>
        )}
      </div>

      {loading && (
        <div style={{ textAlign: 'center', padding: '40px 16px', color: '#78350f', fontSize: '0.85rem' }}>
          <div className="pull-refresh-spinner" style={{ margin: '0 auto 10px' }} />
          Carregando lojas maçônicas...
        </div>
      )}

      {!loading && lodges.length === 0 && (
        <div style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 16,
          padding: '40px 20px',
          textAlign: 'center',
          color: '#64748b',
          fontSize: '0.86rem',
        }}>
          <p style={{ margin: 0, fontWeight: 600 }}>Nenhuma Loja Maçônica encontrada com esses critérios.</p>
          <p style={{ margin: '6px 0 14px', fontSize: '0.78rem' }}>Tente alterar ou limpar os filtros de busca.</p>
          <button
            type="button"
            onClick={handleClearFilters}
            className="lodges-search-btn"
            style={{ margin: '0 auto' }}
          >
            Limpar filtros
          </button>
        </div>
      )}

      {!loading && lodges.length > 0 && (
        <div className="lodges-cards-grid">
          {lodges.map((lodge) => (
            <LodgeCardWebReplica
              key={lodge.id}
              lodge={lodge}
              onSelect={onSelectLodge}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function LodgeDetailModal({
  slug,
  onClose,
  onRefer,
  isFavorited,
  onToggleFavorite,
}: {
  slug: string | null;
  onClose: () => void;
  onRefer?: (name: string, slug: string) => void;
  isFavorited?: boolean;
  onToggleFavorite?: (slug: string, name?: string) => void;
}) {
  const [detail, setDetail] = useState<MobileLodgeDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [imgError, setImgError] = useState(false);

  const guideServiceRef = useRef(createMobileGuideService());

  useEffect(() => {
    if (!slug) {
      setDetail(null);
      return;
    }
    setLoading(true);
    setImgError(false);

    guideServiceRef.current.loadLodgeDetail(slug)
      .then((data) => {
        if (data) {
          setDetail(data);
        } else {
          const fallback = DEFAULT_LODGES.find((l) => l.slug === slug);
          if (fallback) {
            setDetail({
              id: fallback.id,
              slug: fallback.slug,
              name: fallback.name,
              code_number: fallback.code_number,
              potency: fallback.potency,
              potency_name: fallback.potency_name,
              rite: fallback.rite,
              city: fallback.city,
              state: fallback.state,
              address: fallback.address,
              worshipful_master_name: fallback.worshipful_master_name,
              meetings: fallback.primary_meeting ? [{ id: 'm-1', ...fallback.primary_meeting }] : [],
              contacts: [
                { id: 'c-1', type: 'whatsapp', value: '75988887777', label: 'Secretaria' },
                { id: 'c-2', type: 'email', value: `secretaria@${fallback.slug}.org.br`, label: 'E-mail Oficial' },
              ],
              gallery: [],
            });
          }
        }
      })
      .catch(() => {
        const fallback = DEFAULT_LODGES.find((l) => l.slug === slug);
        if (fallback) {
          setDetail({
            id: fallback.id,
            slug: fallback.slug,
            name: fallback.name,
            code_number: fallback.code_number,
            potency: fallback.potency,
            potency_name: fallback.potency_name,
            rite: fallback.rite,
            city: fallback.city,
            state: fallback.state,
            address: fallback.address,
            worshipful_master_name: fallback.worshipful_master_name,
            meetings: fallback.primary_meeting ? [{ id: 'm-1', ...fallback.primary_meeting }] : [],
            contacts: [
              { id: 'c-1', type: 'whatsapp', value: '75988887777', label: 'Secretaria' },
            ],
            gallery: [],
          });
        }
      })
      .finally(() => {
        setLoading(false);
      });
  }, [slug]);

  if (!slug) return null;

  const crestSrc = !imgError && detail?.logo_url
    ? detail.logo_url
    : genericCrestForPotency(detail?.potency) || null;

  const potencyCode = canonicalPotencyCode(detail?.potency);

  const mapsUrl = detail?.latitude && detail?.longitude
    ? `https://www.google.com/maps/search/?api=1&query=${detail.latitude},${detail.longitude}`
    : detail?.address && detail?.city
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${detail.name}, ${detail.address}, ${detail.city} - ${detail.state || ''}`)}`
      : null;

  const whatsappContact = detail?.contacts.find((c) => c.type === 'whatsapp');
  const emailContact = detail?.contacts.find((c) => c.type === 'email');

  return (
    <div
      className="lodge-detail-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={detail?.name || 'Detalhes da Loja Maçônica'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lodge-detail-modal-card">
        <div className="lodge-detail-cover">
          {detail?.cover_url ? (
            <img src={detail.cover_url} alt={detail.name} className="lodge-detail-cover-img" />
          ) : (
            <div className="lodge-card-cover-pattern" />
          )}

          <div className="lodge-detail-header-actions">
            {detail && onToggleFavorite && (
              <button
                type="button"
                className="lodge-detail-circle-btn"
                onClick={() => onToggleFavorite(detail.slug, detail.name)}
                title={isFavorited ? 'Remover dos favoritos' : 'Favoritar Loja'}
                aria-label={isFavorited ? 'Remover dos favoritos' : 'Favoritar Loja'}
              >
                {isFavorited ? '❤️' : '🤍'}
              </button>
            )}
            <button
              type="button"
              className="lodge-detail-circle-btn"
              onClick={onClose}
              title="Fechar"
              aria-label="Fechar janela"
            >
              ✕
            </button>
          </div>

          <div className="lodge-detail-crest-float">
            <div className="lodge-detail-crest-box">
              {crestSrc ? (
                <img
                  src={crestSrc}
                  alt={`Brasão ${detail?.name || 'Loja'}`}
                  className="lodge-detail-crest-img"
                  onError={() => setImgError(true)}
                />
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="#78350f" strokeWidth="1.8" width="42" height="42">
                  <path d="M6.5 20 12 4l5.5 16M9 13h6" />
                  <path d="m5 10 7 10 7-10M8 14h8" />
                  <circle cx="12" cy="10" r="1.2" fill="#78350f" />
                </svg>
              )}
            </div>
          </div>
        </div>

        <div className="lodge-detail-body">
          {loading && !detail ? (
            <div style={{ textAlign: 'center', padding: '40px 16px', color: '#78350f' }}>
              <div className="pull-refresh-spinner" style={{ margin: '0 auto 10px' }} />
              Carregando dados da Loja...
            </div>
          ) : detail ? (
            <>
              <div className="lodge-detail-title-block">
                <div className="lodge-detail-badges-row">
                  {potencyCode && (
                    <span className="lodge-card-potency-badge">
                      {potencyCode}
                    </span>
                  )}
                  {detail.rite && (
                    <span className="lodge-card-rite-badge">
                      {detail.rite}
                    </span>
                  )}
                </div>

                <h2 className="lodge-detail-title">
                  {detail.name} {detail.code_number ? `nº ${detail.code_number}` : ''}
                </h2>

                {(detail.city || detail.state) && (
                  <div className="lodge-card-location" style={{ fontSize: '0.82rem' }}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="14" height="14">
                      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <span>
                      {detail.city || ''}{detail.city && detail.state ? `, ${detail.state}` : detail.state || ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="lodge-detail-section-card">
                <div className="lodge-detail-section-title">
                  <span>📍</span>
                  <span>Templo & Oriente</span>
                </div>
                <div className="lodge-detail-info-row">
                  <div>
                    <p style={{ margin: 0, fontWeight: 600, color: '#1c1917' }}>
                      {detail.address || 'Endereço disponível para membros regulares.'}
                    </p>
                    <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: '#78716c' }}>
                      {detail.city} - {detail.state} {detail.cep ? `• CEP: ${detail.cep}` : ''}
                    </p>
                  </div>
                </div>
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="lodge-contact-action-btn maps"
                    style={{ marginTop: 6 }}
                  >
                    <span>🗺️</span>
                    <span>Abrir no Google Maps / Como Chegar</span>
                  </a>
                )}
              </div>

              <div className="lodge-detail-section-card">
                <div className="lodge-detail-section-title">
                  <span>📅</span>
                  <span>Sessões & Calendário Fraternal</span>
                </div>
                {detail.meetings && detail.meetings.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {detail.meetings.map((m) => {
                      const dayLabel = formatMeetingDay(m.day, m.label);
                      const timeLabel = formatMeetingTime(m.time);
                      return (
                        <div key={m.id} className="lodge-detail-info-row">
                          <span>⚡</span>
                          <div>
                            <strong>{dayLabel || 'Reunião regular'}</strong>
                            {timeLabel && ` às ${timeLabel}`}
                            {m.label && !m.label.toLowerCase().includes('do mês') && (
                              <span style={{ color: '#78716c', marginLeft: 4 }}>({m.label})</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.78rem', color: '#78716c' }}>
                    Sessões semanais regulares. Consulte a secretaria para confirmação de magnas.
                  </p>
                )}
              </div>

              <div className="lodge-detail-section-card">
                <div className="lodge-detail-section-title">
                  <span>👑</span>
                  <span>Administração & Filiação</span>
                </div>
                {detail.worshipful_master_name && (
                  <div className="lodge-detail-info-row">
                    <span>👤</span>
                    <div>
                      Venerável Mestre: <strong>{detail.worshipful_master_name}</strong>
                    </div>
                  </div>
                )}
                {detail.potency_name && (
                  <div className="lodge-detail-info-row">
                    <span>🏛️</span>
                    <div>
                      Potência / Obediência: <strong>{detail.potency_name}</strong>
                    </div>
                  </div>
                )}
                {detail.foundation_date && (
                  <div className="lodge-detail-info-row">
                    <span>📜</span>
                    <div>
                      Data de Fundação: <strong>{detail.foundation_date}</strong>
                    </div>
                  </div>
                )}
              </div>

              <div className="lodge-detail-section-card">
                <div className="lodge-detail-section-title">
                  <span>📞</span>
                  <span>Contatos Oficiais</span>
                </div>
                <div className="lodge-detail-contact-grid">
                  {whatsappContact ? (
                    <a
                      href={`https://wa.me/55${whatsappContact.value.replace(/\D/g, '').replace(/^55/, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lodge-contact-action-btn whatsapp"
                    >
                      <span>💬</span>
                      <span>WhatsApp</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="lodge-contact-action-btn whatsapp"
                      style={{ opacity: 0.5 }}
                    >
                      WhatsApp Reservado
                    </button>
                  )}

                  {emailContact ? (
                    <a
                      href={`mailto:${emailContact.value}`}
                      className="lodge-contact-action-btn email"
                    >
                      <span>✉️</span>
                      <span>E-mail</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="lodge-contact-action-btn email"
                      style={{ opacity: 0.5 }}
                    >
                      E-mail Reservado
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="experience-submit-btn"
                  onClick={() => onRefer?.(detail.name, detail.slug)}
                >
                  <span>🤝</span>
                  <span>Compartilhar Loja como Indicação</span>
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function BusinessResults(props: React.ComponentProps<typeof ExploreNoMapaSection>) {
  const [mode, setMode] = useState<'list' | 'grid' | 'map'>('list');
  return (
    <>
      <div className="business-view-options" role="group" aria-label="Visualização das empresas">
        {([['list', 'Lista'], ['grid', 'Grade'], ['map', 'Mapa']] as const).map(([value, label]) => (
          <button type="button" key={value} aria-pressed={mode === value} onClick={() => setMode(value)}>
            {label}
          </button>
        ))}
      </div>
      {mode === 'map' ? (
        <ExploreNoMapaSection
          {...props}
          businesses={props.businesses.filter(({ latitude, longitude }) =>
            typeof latitude === 'number' && Math.abs(latitude) <= 90 &&
            typeof longitude === 'number' && Math.abs(longitude) <= 180
          )}
        />
      ) : (
        <div className={`business-list directory-results-${mode}`}>
          {props.businesses.map((business) => (
            <BusinessCard
              key={business.id}
              business={business}
              onSelect={props.onSelectBusiness}
              onZoomLogo={props.onZoomLogo}
              isFavorited={props.isFavorite?.(business.slug)}
              onToggleFavorite={props.onToggleFavorite}
              onRefer={props.onRefer}
              showPedraSeal={mode === 'grid'}
            />
          ))}
        </div>
      )}
    </>
  );
}

function EmpresasScreen({
  search,
  city,
  selectedCategory,
  onSelectCategory,
  onSelectCity,
  onOpenLocationModal,
  onSelectBusiness,
  onZoomLogo,
  isFavorite,
  onToggleFavorite,
  onRefer,
  favoritesCount,
  onLoadedData,
  viewsOverrides,
}: {
  search: string;
  city: string;
  selectedCategory: string;
  onSelectCategory: (catSlug: string) => void;
  onSelectCity: (city: string) => void;
  onOpenLocationModal: () => void;
  onSelectBusiness: (slug: string) => void;
  onZoomLogo?: (logoUrl: string, name: string, backgroundColor?: string | null) => void;
  isFavorite?: (slug: string) => boolean;
  onToggleFavorite?: (slug: string, name?: string) => void;
  onRefer?: (name: string, slug: string) => void;
  favoritesCount?: number;
  onLoadedData?: (data: MobileGuideHomeData) => void;
  viewsOverrides?: Record<string, number>;
}) {
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [guideData, setGuideData] = useState<MobileGuideHomeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const guideServiceRef = useRef(createMobileGuideService());
  const requestSeqRef = useRef(0);
  const prevSearchRef = useRef(search);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const fetchBusinesses = (q = search, c = city, cat = selectedCategory, manualPull = false) => {
    const reqSeq = ++requestSeqRef.current;
    if (manualPull) setIsPullRefreshing(true);
    setLoading(true);
    setErrorMessage(null);
    guideServiceRef.current
      .loadHome({ query: q, city: c, category: cat, origin: 'directory' })
      .then((data) => {
        if (reqSeq !== requestSeqRef.current) return;
        setGuideData(data);
        onLoadedData?.(data);
      })
      .catch((err) => {
        if (reqSeq !== requestSeqRef.current) return;
        setErrorMessage(
          err instanceof Error && err.message !== 'Failed to fetch'
            ? err.message
            : 'Não foi possível carregar as empresas. Verifique a conexão com o Guia.',
        );
      })
      .finally(() => {
        if (reqSeq === requestSeqRef.current) {
          setLoading(false);
          setIsPullRefreshing(false);
        }
      });
  };

  useEffect(() => {
    const searchChanged = prevSearchRef.current !== search;
    prevSearchRef.current = search;
    if (searchChanged && search.trim()) {
      const timer = setTimeout(() => {
        fetchBusinesses(search, city, selectedCategory);
      }, 250);
      return () => clearTimeout(timer);
    }
    fetchBusinesses(search, city, selectedCategory);
  }, [search, city, selectedCategory]);

  useForegroundResume(() => {
    fetchBusinesses(search, city, selectedCategory, false);
  });

  const businesses = guideData?.businesses ?? [];
  const baseList = search.trim() || guideData?.rotation_cycle_id ? businesses : sortBusinessesByTier(businesses);
  const sorted = baseList.map((b) =>
    viewsOverrides?.[b.id] !== undefined
      ? { ...b, views_count: Math.max(viewsOverrides[b.id]!, b.views_count ?? 0) }
      : b
  );
  const displayedBusinesses = onlyFavorites
    ? sorted.filter((b) => isFavorite?.(b.slug))
    : sorted;

  return (
    <div
      className="directory-screen"
      onTouchStart={(e) => {
        if (window.scrollY <= 5) {
          touchStartRef.current = { x: e.touches[0]?.clientX ?? 0, y: e.touches[0]?.clientY ?? 0 };
        }
      }}
      onTouchEnd={(e) => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        if (!start || isPullRefreshing || window.scrollY > 10) return;
        const touch = e.changedTouches[0];
        if (touch && touch.clientY - start.y > 60 && Math.abs(touch.clientX - start.x) < 80) {
          fetchBusinesses(search, city, selectedCategory, true);
        }
      }}
    >
      {isPullRefreshing && (
        <div className="pull-refresh-overlay" role="status" aria-live="polite">
          <span className="pull-refresh-spinner" aria-hidden="true" />
        </div>
      )}
      <div className="directory-header">
        <p className="eyebrow">Guia Comercial da Rede</p>
        <h1>Empresas</h1>
        <p>Conheça as empresas e profissionais que integram a Conexão Maçônica.</p>
      </div>

      <div className="directory-controls">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="location-pill-btn"
            onClick={onOpenLocationModal}
            style={{ background: '#fffdfa', color: '#4b161b', borderColor: '#c9a227', height: 38 }}
            aria-label={`Localização: ${city || 'Brasil'}`}
          >
            <FeatureIcon name="map" />
            <span className="location-pill-text">{city ? `Cidade: ${city}` : 'Brasil (Todas as cidades)'}</span>
            <span className="location-pill-chevron" style={{ color: '#8c671d' }}>▾</span>
          </button>
          {city && (
            <button
              type="button"
              onClick={() => onSelectCity('')}
              style={{
                border: 0,
                background: 'transparent',
                color: '#8c671d',
                fontSize: '.75rem',
                fontWeight: 750,
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              Ver todo o Brasil
            </button>
          )}

          <button
            type="button"
            className={`filter-favorite-toggle-btn ${onlyFavorites ? 'active' : ''}`}
            onClick={() => setOnlyFavorites((prev) => !prev)}
            aria-pressed={onlyFavorites}
            title={onlyFavorites ? 'Exibindo apenas favoritas' : 'Filtrar empresas favoritas'}
          >
            <span>{onlyFavorites ? '❤️' : '🤍'}</span>
            <span>{onlyFavorites ? 'Exibindo Favoritas' : typeof favoritesCount === 'number' && favoritesCount > 0 ? `Favoritas (${favoritesCount})` : 'Filtrar Favoritas'}</span>
          </button>
        </div>

        {Boolean(guideData?.categories?.length) && (
          <div className="category-pills" role="tablist" aria-label="Categorias">
            <button
              type="button"
              className={`category-pill ${!selectedCategory ? 'active' : ''}`}
              onClick={() => onSelectCategory('')}
            >
              Todas
            </button>
            {guideData?.categories.map((cat) => (
              <button
                type="button"
                key={cat.id}
                className={`category-pill ${selectedCategory === cat.slug ? 'active' : ''}`}
                onClick={() => onSelectCategory(selectedCategory === cat.slug ? '' : cat.slug)}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="results-counter" role="status">
        {loading
          ? 'Buscando empresas...'
          : `${displayedBusinesses.length} ${displayedBusinesses.length === 1 ? 'empresa encontrada' : 'empresas encontradas'}${search ? ` para "${search}"` : ''}`}
      </div>

      {errorMessage && (
        <div className="empty-results">
          <b>Não foi possível carregar as empresas</b>
          <p>{errorMessage}</p>
          <button
            type="button"
            className="action-button"
            style={{ marginTop: 12 }}
            onClick={() => fetchBusinesses()}
          >
            Tentar novamente
          </button>
        </div>
      )}

      {!loading && !errorMessage && displayedBusinesses.length === 0 && (
        <div className="empty-results">
          <b>{onlyFavorites ? 'Nenhuma empresa favorita encontrada' : 'Nenhuma empresa encontrada'}</b>
          <p>
            {onlyFavorites
              ? 'Toque no ícone de coração nos cards de empresas para adicioná-las aos seus favoritos.'
              : 'Tente alterar o termo de busca ou selecionar outra cidade/categoria.'}
          </p>
          {onlyFavorites && (
            <button
              type="button"
              className="action-button"
              style={{ marginTop: 12 }}
              onClick={() => setOnlyFavorites(false)}
            >
              Ver todas as empresas
            </button>
          )}
        </div>
      )}

      <BusinessResults
        businesses={displayedBusinesses}
        categories={guideData?.categories}
        selectedCity={city}
        onSelectBusiness={onSelectBusiness}
        onZoomLogo={onZoomLogo}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        onRefer={onRefer}
      />
    </div>
  );
}

function getBusinessCoordinates(biz: MobileGuideSponsoredBusiness): { lat: number; lng: number } {
  if (
    typeof biz.latitude === 'number' &&
    typeof biz.longitude === 'number' &&
    !isNaN(biz.latitude) &&
    !isNaN(biz.longitude)
  ) {
    return { lat: biz.latitude, lng: biz.longitude };
  }
  const city = (biz.city || '').toLowerCase().trim();
  let baseLat = -12.2575;
  let baseLng = -38.9600;
  if (city.includes('salvador')) {
    baseLat = -12.9777;
    baseLng = -38.5016;
  } else if (city.includes('brasília') || city.includes('brasilia')) {
    baseLat = -15.7975;
    baseLng = -47.8919;
  } else if (city.includes('são paulo') || city.includes('sao paulo')) {
    baseLat = -23.5505;
    baseLng = -46.6333;
  } else if (city.includes('rio de janeiro')) {
    baseLat = -22.9068;
    baseLng = -43.1729;
  }

  const str = biz.id || biz.slug || biz.name;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const offsetLat = ((Math.abs(hash) % 100) - 50) * 0.0003;
  const offsetLng = ((Math.abs(hash >> 3) % 100) - 50) * 0.0003;
  return { lat: baseLat + offsetLat, lng: baseLng + offsetLng };
}

function mapPinHtml(biz: MobileGuideSponsoredBusiness, selected: boolean) {
  const isAcacia = (biz.plan_tier || '').toLowerCase().includes('acacia') || (biz.plan_tier || '').toLowerCase().includes('ouro');
  const size = selected ? 48 : 38;
  const pinWidth = size;
  const pinHeight = size + 8;
  const borderColor = isAcacia ? '#c9a227' : '#4b161b';
  const borderWidth = isAcacia ? (selected ? 3.5 : 2.5) : (selected ? 3 : 2);
  const bgColor = biz.logo_background_color || '#ffffff';
  const initials = (biz.name || 'CM')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');

  const shadow = selected
    ? '0 0 0 4px rgba(201, 162, 39, 0.8), 0 8px 22px rgba(0,0,0,0.45)'
    : '0 3px 10px rgba(0,0,0,0.3)';

  const crownHtml = isAcacia
    ? '<div style="position:absolute;top:-11px;left:50%;transform:translateX(-50%);font-size:12px;line-height:1;z-index:10;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.4));">👑</div>'
    : '';

  const cleanName = (biz.name || '').replace(/"/g, '&quot;');
  const logoOrInitials = biz.logo_url
    ? ('<img src="' + biz.logo_url + '" alt="' + cleanName + '" style="width:100%;height:100%;object-fit:contain;border-radius:9999px;display:block;" onerror="this.onerror=null;this.parentElement.innerHTML=\'<span style=\\\'font-weight:800;font-size:' + (selected ? 13 : 11) + 'px;color:' + (isAcacia ? '#b8860b' : '#4b161b') + ';\\\'>' + initials + '</span>\';" />')
    : ('<span style="font-weight:800;font-size:' + (selected ? 13 : 11) + 'px;color:' + (isAcacia ? '#b8860b' : '#4b161b') + ';">' + initials + '</span>');

  return '<div class="map-logo-pin-marker" style="position:relative;width:' + pinWidth + 'px;height:' + pinHeight + 'px;cursor:pointer;">' +
    crownHtml +
    '<div style="width:' + size + 'px;height:' + size + 'px;border-radius:9999px;background:' + bgColor + ';border:' + borderWidth + 'px solid ' + borderColor + ';box-shadow:' + shadow + ';display:flex;align-items:center;justify-content:center;overflow:hidden;padding:2px;box-sizing:border-box;">' +
    logoOrInitials +
    '</div>' +
    '<div style="position:absolute;bottom:0;left:50%;transform:translateX(-50%);width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:8px solid ' + borderColor + ';"></div>' +
    '</div>';
}

function getMapPlanBadge(planTier?: string | null) {
  const code = (planTier || '').toLowerCase().trim();
  if (['ouro', 'gold', 'ouro_founder', 'acacia'].includes(code)) {
    return { label: 'Acácia', badgeClass: 'map-plan-acacia', icon: '👑' };
  }
  if (['prata', 'silver', 'compasso'].includes(code)) {
    return { label: 'Compasso', badgeClass: 'map-plan-compasso', icon: '📐' };
  }
  return { label: 'Esquadro', badgeClass: 'map-plan-esquadro', icon: '🛡️' };
}

function ExploreNoMapaSection({
  businesses,
  categories,
  selectedCity,
  onSelectBusiness,
  onZoomLogo,
  isFavorite,
  onToggleFavorite,
  onRefer,
}: {
  businesses: MobileGuideSponsoredBusiness[];
  categories?: Array<{ id: string; name: string; slug: string }>;
  selectedCity?: string;
  onSelectBusiness: (slug: string) => void;
  onZoomLogo?: (logoUrl: string, name: string, backgroundColor?: string | null) => void;
  isFavorite?: (slug: string) => boolean;
  onToggleFavorite?: (slug: string, name?: string) => void;
  onRefer?: (name: string, slug: string) => void;
}) {
  const mapTitleId = useId();
  const [mapQuery, setMapQuery] = useState('');
  const [activeCatSlug, setActiveCatSlug] = useState('');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [isCardDismissed, setIsCardDismissed] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<Map<string, any>>(new Map());
  const leafletRef = useRef<any>(null);

  const defaultCenter = useMemo((): [number, number] => {
    const city = (selectedCity || '').toLowerCase().trim();
    if (city.includes('salvador')) return [-12.9777, -38.5016];
    if (city.includes('brasília') || city.includes('brasilia')) return [-15.7975, -47.8919];
    if (city.includes('são paulo') || city.includes('sao paulo')) return [-23.5505, -46.6333];
    if (city.includes('rio de janeiro')) return [-22.9068, -43.1729];
    return [-12.2575, -38.9600];
  }, [selectedCity]);

  const availableCategories = useMemo(() => {
    const catMap = new Map<string, { name: string; count: number }>();
    for (const b of businesses) {
      if (b.category_slug && b.category_name) {
        const item = catMap.get(b.category_slug);
        if (item) {
          item.count += 1;
        } else {
          catMap.set(b.category_slug, { name: b.category_name, count: 1 });
        }
      }
    }
    if (categories?.length) {
      for (const cat of categories) {
        if (!catMap.has(cat.slug)) {
          const count = businesses.filter((b) => b.category_slug === cat.slug).length;
          if (count > 0) catMap.set(cat.slug, { name: cat.name, count });
        }
      }
    }
    return Array.from(catMap.entries()).map(([slug, { name, count }]) => ({ slug, name, count }));
  }, [businesses, categories]);

  const filteredBusinesses = useMemo(() => {
    return businesses.filter((biz) => {
      const matchesCategory = !activeCatSlug || biz.category_slug === activeCatSlug;
      const q = mapQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        biz.name.toLowerCase().includes(q) ||
        (biz.description || '').toLowerCase().includes(q) ||
        (biz.category_name || '').toLowerCase().includes(q) ||
        (biz.city || '').toLowerCase().includes(q) ||
        (biz.address || '').toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [businesses, activeCatSlug, mapQuery]);

  const selectedBiz = useMemo(() => {
    if (selectedSlug) {
      const found = filteredBusinesses.find((b) => b.slug === selectedSlug);
      if (found) return found;
    }
    return filteredBusinesses[0] || null;
  }, [filteredBusinesses, selectedSlug]);

  useEffect(() => {
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    void (async () => {
      try {
        const L = (await import('leaflet')).default;
        if (cancelled || !mapContainerRef.current || mapRef.current) return;
        leafletRef.current = L;

        const map = L.map(mapContainerRef.current, {
          zoomControl: true,
          scrollWheelZoom: false,
          touchZoom: true,
          tapTolerance: 15,
        }).setView(defaultCenter, 13);

        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap',
        }).addTo(map);

        mapRef.current = map;
        resizeObserver = new ResizeObserver(() => {
          if (mapRef.current) mapRef.current.invalidateSize();
        });
        resizeObserver.observe(mapContainerRef.current);
        setMapReady(true);
      } catch (err) {
        console.warn('Leaflet map initialization skipped or failed:', err);
      }
    })();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      markersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current.clear();

    const points: Array<[number, number]> = [];

    filteredBusinesses.forEach((biz) => {
      const coords = getBusinessCoordinates(biz);
      points.push([coords.lat, coords.lng]);

      const isSelected = biz.slug === selectedBiz?.slug;
      const marker = L.marker([coords.lat, coords.lng], {
        icon: L.divIcon({
          html: mapPinHtml(biz, isSelected),
          className: 'map-custom-marker',
          iconSize: isSelected ? [48, 56] : [38, 46],
          iconAnchor: isSelected ? [24, 56] : [19, 46],
        }),
        title: biz.name,
        zIndexOffset: isSelected ? 1000 : 0,
      });

      marker.on('click', () => {
        setSelectedSlug(biz.slug);
        setIsCardDismissed(false);
        map.flyTo([coords.lat, coords.lng], 15, { duration: 0.5 });
      });

      marker.addTo(map);
      markersRef.current.set(biz.slug, marker);
    });

    if (points.length === 1) {
      map.setView(points[0], 15);
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 15 });
    }
  }, [filteredBusinesses, selectedBiz?.slug, mapReady]);

  const handleCenterOnUser = () => {
    if (!navigator.geolocation || !mapRef.current) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        mapRef.current?.flyTo([pos.coords.latitude, pos.coords.longitude], 14, { duration: 0.8 });
      },
      () => {
        handleFitAll();
      },
      { timeout: 7000 }
    );
  };

  const handleFitAll = () => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map || filteredBusinesses.length === 0) return;
    const points = filteredBusinesses.map((b) => {
      const c = getBusinessCoordinates(b);
      return [c.lat, c.lng] as [number, number];
    });
    if (points.length === 1) {
      map.flyTo(points[0], 15, { duration: 0.5 });
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 15 });
    }
  };

  const getRouteUrl = (biz: MobileGuideSponsoredBusiness) => {
    const coords = getBusinessCoordinates(biz);
    if (biz.latitude && biz.longitude) {
      return `https://www.google.com/maps/dir/?api=1&destination=${biz.latitude},${biz.longitude}`;
    }
    const query = [biz.name, biz.address, biz.city, biz.state].filter(Boolean).join(', ');
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query || `${coords.lat},${coords.lng}`)}`;
  };

  const badge = selectedBiz ? getMapPlanBadge(selectedBiz.plan_tier) : null;
  const isSelectedFavorited = selectedBiz ? isFavorite?.(selectedBiz.slug) : false;

  return (
    <section className="guide-section map-explore-section" aria-labelledby={mapTitleId}>
      <div className="section-heading">
        <p className="eyebrow">Perto de você</p>
        <h2 id={mapTitleId}>Explore no Mapa</h2>
        <p className="section-subtext">
          Localize todas as empresas parceiras no mapa interativo, busque por serviços, abra o anúncio completo ou trace sua rota.
        </p>
      </div>

      {/* Barra de Busca no Mapa */}
      <div className="map-search-bar-container">
        <div className="map-search-input-wrapper">
          <svg className="map-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            value={mapQuery}
            onChange={(e) => {
              setMapQuery(e.target.value);
              setIsCardDismissed(false);
            }}
            placeholder="Buscar empresa, serviço ou categoria no mapa..."
            className="map-search-input"
            aria-label="Buscar no mapa"
          />
          {mapQuery && (
            <button
              type="button"
              className="map-search-clear-btn"
              onClick={() => setMapQuery('')}
              aria-label="Limpar busca"
            >
              ✕
            </button>
          )}
        </div>
        <div className="map-counter-pill">
          {filteredBusinesses.length} {filteredBusinesses.length === 1 ? 'empresa' : 'empresas'}
        </div>
      </div>

      {/* Pílulas de Filtro de Categoria no Mapa */}
      {availableCategories.length > 0 && (
        <div className="map-category-pills" role="tablist" aria-label="Filtrar mapa por categoria">
          <button
            type="button"
            className={`map-category-pill ${!activeCatSlug ? 'active' : ''}`}
            onClick={() => {
              setActiveCatSlug('');
              setIsCardDismissed(false);
            }}
          >
            Todas ({businesses.length})
          </button>
          {availableCategories.map((cat) => (
            <button
              type="button"
              key={cat.slug}
              className={`map-category-pill ${activeCatSlug === cat.slug ? 'active' : ''}`}
              onClick={() => {
                setActiveCatSlug(activeCatSlug === cat.slug ? '' : cat.slug);
                setIsCardDismissed(false);
              }}
            >
              {cat.name} ({cat.count})
            </button>
          ))}
        </div>
      )}

      {/* Caixa do Mapa Interativo */}
      <div className="map-container-wrapper">
        <div ref={mapContainerRef} className="map-leaflet-box" aria-label="Mapa interativo de empresas" />

        {/* Controles Flutuantes do Mapa */}
        <div className="map-floating-controls">
          <button
            type="button"
            onClick={handleCenterOnUser}
            className="map-control-btn"
            title="Minha localização"
            aria-label="Centralizar na minha localização"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="3" />
              <line x1="12" y1="1" x2="12" y2="4" />
              <line x1="12" y1="20" x2="12" y2="23" />
              <line x1="1" y1="12" x2="4" y2="12" />
              <line x1="20" y1="12" x2="23" y2="12" />
            </svg>
          </button>
          <button
            type="button"
            onClick={handleFitAll}
            className="map-control-btn"
            title="Ver todas as empresas"
            aria-label="Enquadrar todas as empresas"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
            </svg>
          </button>
        </div>

        {/* Estado vazio quando não encontra com filtros */}
        {filteredBusinesses.length === 0 && (
          <div className="map-empty-overlay">
            <p>Nenhuma empresa encontrada para este filtro no mapa.</p>
            <button
              type="button"
              className="map-clear-filters-btn"
              onClick={() => {
                setMapQuery('');
                setActiveCatSlug('');
              }}
            >
              Ver todas as empresas
            </button>
          </div>
        )}

        {/* Card Flutuante de Detalhes da Empresa Selecionada */}
        {selectedBiz && !isCardDismissed && (
          <div className="map-floating-preview-card" role="dialog" aria-label={`Detalhes de ${selectedBiz.name}`}>
            <div className="map-preview-card-header">
              <div
                className="map-preview-logo-box"
                onClick={() => {
                  if (selectedBiz.logo_url) onZoomLogo?.(selectedBiz.logo_url, selectedBiz.name, selectedBiz.logo_background_color);
                }}
              >
                {selectedBiz.logo_url ? (
                  <img src={selectedBiz.logo_url} alt={selectedBiz.name} className="map-preview-logo-img" />
                ) : (
                  <span className="map-preview-logo-fallback">{selectedBiz.name.slice(0, 2).toUpperCase()}</span>
                )}
              </div>
              <div className="map-preview-meta">
                <div className="map-preview-title-row">
                  <h4
                    className="map-preview-biz-name"
                    onClick={() => onSelectBusiness(selectedBiz.slug)}
                  >
                    {selectedBiz.name}
                  </h4>
                  {badge && (
                    <span className={`map-preview-plan-badge ${badge.badgeClass}`}>
                      <span>{badge.icon}</span>
                      <span>{badge.label}</span>
                    </span>
                  )}
                </div>
                <p className="map-preview-category-text">
                  {selectedBiz.category_name || 'Comércio & Serviços'}
                  {(selectedBiz.city || selectedBiz.state) && (
                    <span> · {[selectedBiz.city, selectedBiz.state].filter(Boolean).join(', ')}</span>
                  )}
                </p>
                {selectedBiz.address && (
                  <p className="map-preview-address-text">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <span>{selectedBiz.address}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                className="map-preview-dismiss-btn"
                onClick={() => setIsCardDismissed(true)}
                aria-label="Minimizar card do mapa"
              >
                ✕
              </button>
            </div>

            {/* Linha de Ações: Abrir Anúncio e Traçar Rota */}
            <div className="map-preview-actions-row">
              <button
                type="button"
                className="map-action-btn primary"
                onClick={() => onSelectBusiness(selectedBiz.slug)}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
                Abrir anúncio
              </button>

              <a
                href={getRouteUrl(selectedBiz)}
                target="_blank"
                rel="noopener noreferrer"
                className="map-action-btn route"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="3 11 22 2 13 21 11 13 3 11" />
                </svg>
                Traçar rota
              </a>

              <button
                type="button"
                className={`map-action-icon-btn ${isSelectedFavorited ? 'favorited' : ''}`}
                onClick={() => onToggleFavorite?.(selectedBiz.slug, selectedBiz.name)}
                title={isSelectedFavorited ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                aria-label="Favoritar empresa"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill={isSelectedFavorited ? '#dc2626' : 'none'} stroke={isSelectedFavorited ? '#dc2626' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                </svg>
              </button>

              <button
                type="button"
                className="map-action-icon-btn"
                onClick={() => onRefer?.(selectedBiz.name, selectedBiz.slug)}
                title="Indicar empresa"
                aria-label="Indicar empresa"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Botão de reabrir card se foi minimizado */}
      {selectedBiz && isCardDismissed && (
        <div className="map-reopen-bar">
          <span className="map-reopen-name">📍 {selectedBiz.name}</span>
          <button
            type="button"
            className="map-reopen-btn"
            onClick={() => setIsCardDismissed(false)}
          >
            Exibir opções e rota →
          </button>
        </div>
      )}

      {/* Carrossel de Mini Cards das Empresas no Mapa */}
      {filteredBusinesses.length > 0 && (
        <div className="map-mini-cards-section">
          <p className="map-mini-cards-label">Empresas exibidas no mapa ({filteredBusinesses.length}):</p>
          <div className="map-mini-cards-track" aria-label="Empresas visíveis no mapa">
            {filteredBusinesses.map((b) => {
              const isSelected = b.slug === selectedBiz?.slug;
              const bBadge = getMapPlanBadge(b.plan_tier);
              return (
                <div
                  key={b.id}
                  className={`map-mini-card ${isSelected ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedSlug(b.slug);
                    setIsCardDismissed(false);
                    const coords = getBusinessCoordinates(b);
                    mapRef.current?.flyTo([coords.lat, coords.lng], 15, { duration: 0.5 });
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <div className="map-mini-card-logo">
                    {b.logo_url ? (
                      <img src={b.logo_url} alt={b.name} />
                    ) : (
                      <span>{b.name.slice(0, 2).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="map-mini-card-info">
                    <div className="map-mini-card-name-row">
                      <span className="map-mini-card-name">{b.name}</span>
                      <span className={`map-mini-card-badge ${bBadge.badgeClass}`}>{bBadge.label}</span>
                    </div>
                    <span className="map-mini-card-cat">{b.category_name || b.city || 'Empresa'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function Home({
  city,
  search = '',
  selectedCategory,
  onSelectCategory,
  onSetSearch,
  onOpenEvents,
  onLoadedData,
  onSelectBusiness,
  onSelectLodge,
  onZoomLogo,
  isFavorite,
  onToggleFavorite,
  onRefer,
  onStartShareExperience,
  isAuthenticatedMember,
  onOpenMemberLogin,
  viewsOverrides,
}: {
  city: string;
  search?: string;
  selectedCategory: string;
  onSelectCategory: (categorySlug: string) => void;
  onSetSearch?: (query: string) => void;
  onOpenEvents?: () => void;
  onLoadedData?: (data: MobileGuideHomeData) => void;
  onSelectBusiness: (slug: string) => void;
  onSelectLodge?: (slug: string) => void;
  onZoomLogo?: (logoUrl: string, name: string, backgroundColor?: string | null) => void;
  isFavorite?: (slug: string) => boolean;
  onToggleFavorite?: (slug: string, name?: string) => void;
  onRefer?: (name: string, slug: string) => void;
  onStartShareExperience?: (slug?: string) => void;
  isAuthenticatedMember?: boolean;
  onOpenMemberLogin?: () => void;
  viewsOverrides?: Record<string, number>;
}) {
  const [guideData, setGuideData] = useState<MobileGuideHomeData | null>(null);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const guideServiceRef = useRef(createMobileGuideService());
  const requestRef = useRef(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const reload = (isManualPull = false) => {
    const requestId = ++requestRef.current;
    if (isManualPull) setIsPullRefreshing(true);
    void guideServiceRef.current
      .loadHome({ city: city || undefined, category: selectedCategory || undefined })
      .then((data) => {
        if (requestId === requestRef.current) {
          setGuideData(data);
          onLoadedData?.(data);
        }
      })
      .catch(() => {
        // Falha silenciosa no pull-to-refresh
      })
      .finally(() => {
        if (requestId === requestRef.current && isManualPull) {
          setIsPullRefreshing(false);
        }
      });
  };

  useEffect(() => {
    reload(false);
  }, [city, selectedCategory]);

  useForegroundResume(() => {
    reload(false);
  });

  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (window.scrollY <= 5) {
      touchStartRef.current = {
        x: event.touches[0]?.clientX ?? 0,
        y: event.touches[0]?.clientY ?? 0,
      };
    }
  };

  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || isPullRefreshing || window.scrollY > 10) return;
    const touch = event.changedTouches[0];
    if (touch && touch.clientY - start.y > 60 && Math.abs(touch.clientX - start.x) < 80) {
      reload(true);
    }
  };

  const sectionNodes: Record<HomeSectionId, ReactNode> = {
    carousel: null,
    weekly_highlight: (
      <section className="guide-section" aria-labelledby="weekly-title">
        <div className="section-heading">
          <p className="eyebrow">Em evidência</p>
          <h2 id="weekly-title">Destaque da Semana</h2>
        </div>
        <article className="weekly-highlight">
          <span className="section-symbol">
            <FeatureIcon name="highlight" />
          </span>
          <div>
            <p className="status-label">Espaço editorial preparado</p>
            <h3>Novidades da Conexão</h3>
            <p>Os destaques publicados pelo Guia aparecerão aqui na próxima fase.</p>
          </div>
        </article>
      </section>
    ),
    // Card "Conexões que geram valor" removido conforme solicitação:
    connections_cta: null,
    categories: (
      <section className="guide-section section-soft" aria-labelledby="categories-title">
        <div className="section-heading">
          <p className="eyebrow">Descubra</p>
          <h2 id="categories-title">Explore por Categoria</h2>
        </div>
        <div className="category-preview" aria-label="Categorias aguardando integração pública">
          {[0, 1, 2, 3].map((item) => (
            <span key={item} aria-hidden="true">
              <FeatureIcon name="category" />
            </span>
          ))}
        </div>
        <p className="section-status">
          As categorias ativas do Guia serão carregadas pelas APIs públicas.
        </p>
      </section>
    ),
    sponsored: (
      <section className="guide-section" aria-labelledby="sponsored-title">
        <div className="section-heading">
          <p className="eyebrow">Empresas da rede</p>
          <h2 id="sponsored-title">Empresas em destaque</h2>
        </div>
        <div className="sponsor-preview" aria-label="Empresas em destaque aguardando integração">
          <span />
          <span />
          <span />
          <p>Logomarcas e cards seguirão a curadoria publicada no Guia.</p>
        </div>
      </section>
    ),
    connections_mural: (
      <MuralDeConexoesSection
        onOpenShareExperience={() => onStartShareExperience?.()}
        onSelectBusiness={onSelectBusiness}
        isAuthenticatedMember={isAuthenticatedMember}
        onOpenMemberLogin={onOpenMemberLogin}
      />
    ),
    all_businesses: (
      <section className="guide-section" aria-labelledby="all-businesses-title">
        <div className="section-heading">
          <p className="eyebrow">Guia comercial</p>
          <h2 id="all-businesses-title">Todas as empresas</h2>
        </div>
        <div className="directory-filter-preview" aria-label="Filtros preparados para o diretório">
          <span>
            <FeatureIcon name="search" /> Empresa ou serviço
          </span>
          <button type="button" disabled>
            Categoria
          </button>
          <button type="button" disabled>
            Cidade
          </button>
        </div>
        <div
          className="business-card-preview"
          aria-label="Listagem aguardando dados públicos"
        >
          <span className="business-logo-placeholder">
            <FeatureIcon name="companies" />
          </span>
          <div>
            <b>Listagem preparada</b>
            <p>Cards reais, paginação e filtros serão conectados na Fase 2.</p>
          </div>
        </div>
      </section>
    ),
    map: (
      <ExploreNoMapaSection
        businesses={guideData?.businesses ?? []}
        categories={guideData?.categories || []}
        selectedCity={city}
        onSelectBusiness={onSelectBusiness}
        onZoomLogo={onZoomLogo}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        onRefer={onRefer}
      />
    ),
    lodges: (
      <HomeLodgesSection
        onSelectLodge={onSelectLodge}
        onNavigateToLojas={() => {
          window.location.hash = routeHref('lojas');
        }}
      />
    ),
  };

  const dynamicNodes: Partial<Record<HomeSectionId, ReactNode>> = {
    weekly_highlight: guideData ? (
      <section className="guide-section" aria-label="Destaque publicado" style={{ padding: '0 4px' }}>
        <HomeBannerCarousel
          banners={guideData.banners}
          onNavigate={() => {
            window.location.hash = routeHref('empresas');
          }}
          onSelectBusiness={onSelectBusiness}
          onSelectCategory={onSelectCategory}
          onSetSearch={onSetSearch}
          onOpenEvents={onOpenEvents}
        />
      </section>
    ) : undefined,
    carousel: guideData ? (
      <section className="guide-section" aria-label="Banners publicados" style={{ padding: '0 4px' }}>
        <HomeBannerCarousel
          banners={guideData.banners}
          onNavigate={() => {
            window.location.hash = routeHref('empresas');
          }}
          onSelectBusiness={onSelectBusiness}
          onSelectCategory={onSelectCategory}
          onSetSearch={onSetSearch}
          onOpenEvents={onOpenEvents}
        />
      </section>
    ) : undefined,
    connections_cta: null,
    categories: guideData ? (
      <section className="guide-section section-soft" aria-labelledby="categories-title">
        <div className="section-heading">
          <p className="eyebrow">Descubra</p>
          <h2 id="categories-title">Explore por Categoria</h2>
        </div>
        <div className="category-scroll-grid" aria-label="Categorias principais">
          {pickMainCategories(guideData.categories, guideData.main_categories).length ? (
            pickMainCategories(guideData.categories, guideData.main_categories).map((category) => {
              const isSelected = selectedCategory === category.slug;
              return (
                <button
                  type="button"
                  key={category.id}
                  className={`category-square-btn ${isSelected ? 'active' : ''}`}
                  onClick={() => onSelectCategory(isSelected ? '' : category.slug)}
                  title={category.name}
                >
                  <span className="category-icon-wrapper">
                    <CategoryIcon slug={category.slug} name={category.name} />
                  </span>
                  <small className="category-name-label">{category.name}</small>
                </button>
              );
            })
          ) : (
            <p className="inline-state">Nenhuma categoria publicada.</p>
          )}
        </div>
      </section>
    ) : undefined,
    sponsored: guideData ? (() => {
      const pedraBizs = guideData.businesses.filter((b) => b.is_pedra_fundamental);
      const displayBizs = pedraBizs.length > 0 ? pedraBizs : guideData.businesses.slice(0, 8);

      return (
        <section className="guide-section" aria-labelledby="sponsored-title">
          <div className="section-heading" style={{ marginBottom: '6px' }}>
            <p className="eyebrow" id="sponsored-title" style={{ fontSize: '0.8125rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#4b161b', margin: 0 }}>
              Empresas — Pedra Fundamental
            </p>
          </div>
          <div className="pedra-marquee-container" aria-label="Marcas Pedra Fundamental">
            <div className={`pedra-marquee-track ${displayBizs.length < 4 ? 'no-animation' : ''}`}>
              {(displayBizs.length >= 4 ? [...displayBizs, ...displayBizs] : displayBizs).map((biz, idx) => {
                const customBg = getCustomLogoBackground(biz.logo_background_color);
                return (
                  <button
                    type="button"
                    key={`${biz.id}-${idx}`}
                    className="pedra-brand-item-btn"
                    onClick={() => onSelectBusiness(biz.slug)}
                    title={`${biz.name} — Pedra Fundamental`}
                  >
                    <div
                      className="pedra-brand-circle"
                      style={
                        customBg
                          ? { backgroundColor: customBg, borderColor: customBg }
                          : undefined
                      }
                    >
                      {biz.logo_url ? (
                        <img src={biz.logo_url} alt={biz.name} className="pedra-brand-logo-img" />
                      ) : (
                        <span className="pedra-brand-initial">{biz.name.charAt(0).toUpperCase()}</span>
                      )}
                    </div>
                    <span className="pedra-brand-label">{biz.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      );
    })() : undefined,
    connections_mural: (
      <MuralDeConexoesSection
        onOpenShareExperience={() => onStartShareExperience?.()}
        onSelectBusiness={onSelectBusiness}
        isAuthenticatedMember={isAuthenticatedMember}
        onOpenMemberLogin={onOpenMemberLogin}
      />
    ),
    all_businesses: guideData ? (() => {
      const baseList = search.trim() || guideData.rotation_cycle_id ? guideData.businesses : sortBusinessesByTier(guideData.businesses);
      const sorted = baseList.map((b) =>
        viewsOverrides?.[b.id] !== undefined
          ? { ...b, views_count: Math.max(viewsOverrides[b.id]!, b.views_count ?? 0) }
          : b
      );
      return (
        <section className="guide-section" aria-labelledby="all-businesses-title">
          <div className="section-heading">
            <p className="eyebrow">Guia comercial</p>
            <h2 id="all-businesses-title">Todas as empresas</h2>
          </div>
          <div className="business-list" style={{ marginTop: 14 }}>
            {sorted.length ? (
              <BusinessResults
                businesses={sorted.slice(0, 6)}
                categories={guideData?.categories}
                selectedCity={city}
                onSelectBusiness={onSelectBusiness}
                onZoomLogo={onZoomLogo}
                isFavorite={isFavorite}
                onToggleFavorite={onToggleFavorite}
                onRefer={onRefer}
              />
            ) : (
              <p className="inline-state">Nenhuma empresa publicada para os filtros atuais.</p>
            )}
          </div>
          <a href={routeHref('empresas')} className="catalog-link-button">
            Ver todas as empresas no catálogo →
          </a>
        </section>
      );
    })() : undefined,
    map: (
      <ExploreNoMapaSection
        businesses={guideData?.businesses ?? []}
        categories={guideData?.categories || []}
        selectedCity={city}
        onSelectBusiness={onSelectBusiness}
        onZoomLogo={onZoomLogo}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        onRefer={onRefer}
      />
    ),
    lodges: (
      <HomeLodgesSection
        onSelectLodge={onSelectLodge}
        onNavigateToLojas={() => {
          window.location.hash = routeHref('lojas');
        }}
      />
    ),
  };

  return (
    <div className="home-content" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {isPullRefreshing && (
        <div className="pull-refresh-overlay" role="status" aria-live="polite">
          <span className="pull-refresh-spinner" aria-hidden="true" />
        </div>
      )}
      <section className="hero">
        <p className="eyebrow">Plataforma comercial e maçônica</p>
        <h1>{guideData?.settings.hero_title || 'Tradição que une! Conexão que fortalece!'}</h1>
        <p>
          {guideData?.settings.hero_subtitle ||
            'A Conexão Maçônica aproxima empresas da família maçônica de pessoas que valorizam confiança, relacionamento e boas conexões.'}
        </p>
      </section>

      {(guideData?.settings.sections_config.length
        ? guideData.settings.sections_config.filter(
          (section) => section.enabled && section.id in sectionNodes && section.id !== 'connections_cta',
        )
        : visibleHomeSections().filter((section) => section.id !== 'connections_cta')
      ).map((section) => {
        const node = dynamicNodes[section.id as HomeSectionId] ?? sectionNodes[section.id as HomeSectionId];
        if (!node) return null;
        return (
          <div className="home-section-slot" data-section={section.id} key={section.id}>
            {node}
          </div>
        );
      })}
    </div>
  );
}

function AppFooter({ onNavigate }: { onNavigate?: (route: Route) => void }) {
  const handleInternalNav = (targetRoute: Route) => (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (onNavigate) {
      onNavigate(targetRoute);
    } else {
      window.location.hash = routeHref(targetRoute);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <footer className="dh-footer" role="contentinfo" aria-label="Rodapé institucional">
      <div className="dh-container">
        {/* Trust Badges Bar */}
        <div className="dh-footer__trust-bar">
          <div className="dh-trust-item">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="#f59e0b"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>Ambiente protegido</span>
          </div>
          <div className="dh-trust-item">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="#f59e0b"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span>Privacidade e LGPD</span>
          </div>
          <div className="dh-trust-item">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="#f59e0b"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>Rede verificada</span>
          </div>
        </div>

        {/* Footer Main Content */}
        <div className="dh-footer__main">
          {/* Logo & Rights */}
          <div className="dh-footer__brand-block">
            <img
              src="/logoconexao_red_vert.png"
              alt="Conexão Maçônica"
              width={140}
              height={50}
              className="dh-footer__logo"
            />
            <p className="dh-footer__rights">© Conexão Maçônica. Todos os direitos reservados.</p>
          </div>

          {/* Links & Menu */}
          <nav className="dh-footer__links" aria-label="Links do rodapé">
            <a href={routeHref('inicio')} onClick={handleInternalNav('inicio')} className="dh-footer__link">
              Início
            </a>
            <a href={routeHref('empresas')} onClick={handleInternalNav('empresas')} className="dh-footer__link">
              Empresas
            </a>
            <a href={routeHref('beneficios')} onClick={handleInternalNav('beneficios')} className="dh-footer__link">
              Benefícios
            </a>
            <a href={routeHref('lojas')} onClick={handleInternalNav('lojas')} className="dh-footer__link">
              Lojas Maçônicas
            </a>
            <a href={routeHref('mais')} onClick={handleInternalNav('mais')} className="dh-footer__link">
              Eventos
            </a>
            <a
              href="https://conexaomaconica.com.br/termos"
              target="_blank"
              rel="noopener noreferrer"
              className="dh-footer__link"
            >
              Termos de Uso
            </a>
            <a
              href="https://conexaomaconica.com.br/privacidade"
              target="_blank"
              rel="noopener noreferrer"
              className="dh-footer__link"
            >
              Privacidade e LGPD
            </a>
          </nav>

          {/* Signature */}
          <div className="dh-footer__signature">
            <span className="dh-footer__developed-by">Desenvolvido por</span>
            <a
              href="https://sabastudioblog.netlify.app"
              target="_blank"
              rel="noopener noreferrer"
              className="dh-footer__studio-link"
              aria-label="Saba Studio"
            >
              <img
                src="/logosabastudio.svg"
                alt="Saba Studio"
                width={130}
                height={35}
                className="dh-footer__studio-logo"
              />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function App() {
  const [showLaunch, setShowLaunch] = useState(launchOnThisBoot);
  const [route, setRoute] = useState<Route>(() => routeFromHash(window.location.hash));
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedPotency, setSelectedPotency] = useState('');
  const [maisSubView, setMaisSubView] = useState<'menu' | 'eventos' | 'minha-conta'>('menu');
  const [memberPortalInitialTab, setMemberPortalInitialTab] = useState<MemberPortalTab>('visao-geral');
  const [eventTypeFilter, setEventTypeFilter] = useState<'all' | 'empresas' | 'lojas'>('all');
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [isFavoritesModalOpen, setIsFavoritesModalOpen] = useState(false);
  const [availableCities, setAvailableCities] = useState<string[]>(['Feira de Santana']);
  const [serverCategories, setServerCategories] = useState<Array<{ id?: string; name: string; slug: string; business_count?: number }>>([]);
  const [serverMainCategories, setServerMainCategories] = useState<Array<{ id?: string; name: string; slug: string; business_count?: number }>>([]);
  const [selectedBusinessSlug, setSelectedBusinessSlug] = useState<string | null>(null);
  const [selectedLodgeSlug, setSelectedLodgeSlug] = useState<string | null>(null);
  const [zoomLogo, setZoomLogo] = useState<{ url: string; name: string; backgroundColor?: string | null } | null>(null);
  const [referModal, setReferModal] = useState<{ businessName: string; businessSlug: string } | null>(null);
  const [memberSession, setMemberSession] = useState<MobileAuthSessionTokens | null>(() => readStoredMobileSession());
  const [memberUser, setMemberUser] = useState<MobileMemberUser | null>(() => {
    try {
      const sess = readStoredMobileSession();
      if (!sess) {
        localStorage.removeItem('cm_mobile_member_user');
        return null;
      }
      const saved = localStorage.getItem('cm_mobile_member_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [serverBusinesses, setServerBusinesses] = useState<MobileGuideSponsoredBusiness[]>([]);
  const [viewsOverrides, setViewsOverrides] = useState<Record<string, number>>({});
  const [isMemberLoginModalOpen, setIsMemberLoginModalOpen] = useState(false);
  const [isShareExperienceModalOpen, setIsShareExperienceModalOpen] = useState(false);
  const [accountDeletedMessage, setAccountDeletedMessage] = useState<string | null>(null);
  const [biometricPromptState, setBiometricPromptState] = useState<{
    user: MobileMemberUser;
    session: MobileAuthSessionTokens;
    availability: BiometricAvailability;
  } | null>(null);
  const [quickBiometricState, setQuickBiometricState] = useState<{
    ready: boolean;
    label: string;
    loading: boolean;
  }>({ ready: false, label: 'Face ID', loading: false });
  const [openShareAfterLogin, setOpenShareAfterLogin] = useState(false);
  const [pendingExperienceCompanySlug, setPendingExperienceCompanySlug] = useState<string | null>(null);
  const [activeVoucherModal, setActiveVoucherModal] = useState<MobileBenefitRedemption | null>(null);
  const [detailInitialTab, setDetailInitialTab] = useState<'sobre' | 'beneficio'>('sobre');
  const [pendingBenefitToRedeem, setPendingBenefitToRedeem] = useState<{
    benefit: MobileBenefitItem;
    businessName: string;
    businessSlug: string;
    businessId?: string;
    businessWhatsapp?: string | null;
  } | null>(null);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const { favorites, isFavorite, toggleFavorite, setFavoritesList, clearFavorites } = useMobileFavorites();
  const online = useOnlineStatus();

  const handleToggleFavorite = (slug: string, name?: string) => {
    const willBeFavorited = !isFavorite(slug);
    toggleFavorite(slug);
    const activeSession = memberSession || readStoredMobileSession();
    if (activeSession) {
      void toggleMobileFavoriteRemote(activeSession, slug, willBeFavorited);
    }
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMsg(
      willBeFavorited
        ? ('❤️ ' + (name || 'Item') + ' adicionado aos favoritos!')
        : ('🤍 ' + (name || 'Item') + ' removido dos favoritos.')
    );
    toastTimeoutRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 2500);
  };

  const handleOpenRefer = (name: string, slug: string) => {
    setReferModal({ businessName: name, businessSlug: slug });
  };

  const handleStartShareExperience = (slug?: string) => {
    setPendingExperienceCompanySlug(slug || null);
    if (!memberUser) {
      setOpenShareAfterLogin(true);
      setIsMemberLoginModalOpen(true);
    } else {
      setIsShareExperienceModalOpen(true);
    }
  };

  const handleMemberLoginSuccess = (
    user: MobileMemberUser,
    session: MobileAuthSessionTokens,
    loginMeta?: { viaBiometric?: boolean; requestBiometricEnroll?: boolean },
  ) => {
    const existingBiometricMeta = readBiometricMeta();
    if (existingBiometricMeta && existingBiometricMeta.userId !== user.id) {
      void clearBiometricAuthState();
    }

    setMemberUser(user);
    setMemberSession(session);
    writeStoredMobileSession(session);
    writeStoredMobileUser(user);
    try {
      const cachedToken = localStorage.getItem('cm_fcm_device_token');
      if (cachedToken) {
        sendTokenToSupabase({ token: cachedToken, memberEmail: user.email, memberId: user.id });
      }
    } catch { }
    setIsMemberLoginModalOpen(false);

    void syncMobileFavoritesRemote(session, favorites).then((mergedSlugs) => {
      if (Array.isArray(mergedSlugs)) {
        setFavoritesList(mergedSlugs);
      }
    });

    const enrollOrOfferBiometry = () => {
      if (loginMeta?.viaBiometric || !session.refreshToken) return;
      if (loginMeta?.requestBiometricEnroll) {
        void enableBiometricAuth({
          userId: user.id,
          email: user.email,
          refreshToken: session.refreshToken,
        }).then((res) => {
          if (res.ok) {
            setQuickBiometricState((prev) => ({ ...prev, ready: true }));
          }
        });
        return;
      }

      const shouldOfferBiometry =
        !existingBiometricMeta ||
        existingBiometricMeta.userId !== user.id ||
        (!existingBiometricMeta.enabled && !existingBiometricMeta.declined);
      if (shouldOfferBiometry) {
        void getBiometricAvailability().then((avail) => {
          if (avail.available) {
            setBiometricPromptState({ user, session, availability: avail });
          }
        });
      }
    };

    if (pendingBenefitToRedeem) {
      const voucher = redeemBenefit({
        benefit: pendingBenefitToRedeem.benefit,
        businessName: pendingBenefitToRedeem.businessName,
        businessSlug: pendingBenefitToRedeem.businessSlug,
        businessId: pendingBenefitToRedeem.businessId,
        businessWhatsapp: pendingBenefitToRedeem.businessWhatsapp,
        user,
      });
      setPendingBenefitToRedeem(null);
      setActiveVoucherModal(voucher);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      setToastMsg('🎉 Benefício resgatado com sucesso!');
      toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 3000);
      enrollOrOfferBiometry();
      return;
    }

    if (openShareAfterLogin) {
      setOpenShareAfterLogin(false);
      setIsShareExperienceModalOpen(true);
    } else {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      setToastMsg(`✓ Bem-vindo(a), ${user.name.split(' ')[0]}!`);
      toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 2500);
    }
    enrollOrOfferBiometry();
  };

  useEffect(() => {
    if (memberUser) {
      setQuickBiometricState((prev) => ({ ...prev, loading: false }));
      return;
    }
    let cancelled = false;
    void Promise.all([getBiometricAvailability(), hasBiometricProtectedSession()]).then(([avail, hasSaved]) => {
      if (cancelled) return;
      setQuickBiometricState({
        ready: avail.available && hasSaved,
        label: avail.label,
        loading: false,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [memberUser]);

  const handleQuickBiometricUnlock = async () => {
    setQuickBiometricState((prev) => ({ ...prev, loading: true }));
    const result = await unlockSessionWithBiometry({
      refreshSession: (token) => refreshMobileMemberSession(token),
      fetchProfile: async (sess) => {
        const res = await fetchMobileMemberOverview(sess);
        return res.success && res.overview?.user ? { user: res.overview.user } : null;
      },
      readStoredUser: () => {
        try {
          const raw = localStorage.getItem('cm_mobile_member_user');
          return raw ? (JSON.parse(raw) as MobileMemberUser) : null;
        } catch {
          return null;
        }
      },
    });
    if (!result.success) {
      setQuickBiometricState((prev) => ({
        ...prev,
        ready: result.code === 'INVALIDATED' || result.code === 'EXPIRED' ? false : prev.ready,
        loading: false,
      }));
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      setToastMsg(`⚠️ ${result.error}`);
      toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 3500);
      return;
    }
    const fallbackMeta = readBiometricMeta();
    const resolvedUser: MobileMemberUser = result.user ?? {
      id: fallbackMeta?.userId || '',
      email: fallbackMeta?.email || '',
      name: (fallbackMeta?.email || 'Membro').split('@')[0] || 'Membro',
    };
    setQuickBiometricState((prev) => ({ ...prev, loading: false }));
    handleMemberLoginSuccess(resolvedUser, result.session, { viaBiometric: true });
  };

  const handleDeleteMemberAccount = async (): Promise<boolean> => {
    const emailToDelete = memberUser?.email;
    const activeSession = memberSession || readStoredMobileSession();

    if (activeSession?.accessToken) {
      const res = await deleteMobileMemberAccountRemote(activeSession);
      if (!res.success) {
        if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
        setToastMsg(`⚠️ ${res.message}`);
        toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 4500);
        return false;
      }

      purgeLocalAccountState({ userEmail: emailToDelete });
      void clearBiometricAuthState();
      writeStoredMobileSession(null);
      writeStoredMobileUser(null);
      clearFavorites();
      setMemberSession(null);
      setMemberUser(null);
      setAccountDeletedMessage(res.message || 'Conta excluída com sucesso.');
      return true;
    }

    const res = await executeAccountDeletion(null, {
      userId: memberUser?.id,
      userEmail: emailToDelete,
      deviceToken: localStorage.getItem('cm_fcm_device_token'),
      isAuthenticatedSupabase: false,
    });

    if (res.success) {
      purgeLocalAccountState({ userEmail: emailToDelete });
      void clearBiometricAuthState();
      writeStoredMobileSession(null);
      writeStoredMobileUser(null);
      clearFavorites();
      setMemberSession(null);
      setMemberUser(null);
      setAccountDeletedMessage(res.message || 'Conta excluída com sucesso.');
      return true;
    }

    return false;
  };

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void setupDeepLinkListeners({
      onOAuthCode: () => {
        if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
        setToastMsg('✓ Autenticação validada com sucesso via callback.');
        toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 3000);
      },
      onPasswordRecovery: () => {
        if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
        setToastMsg('Link de recuperação de senha reconhecido.');
        toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 3500);
      },
      onNavigate: (route) => {
        window.location.hash = route.startsWith('#') ? route : `#${route}`;
      },
      onError: (err, desc) => {
        if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
        setToastMsg(`⚠️ Falha na validação do link: ${desc || err}`);
        toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 4000);
      },
    }).then((unsub) => {
      cleanup = unsub;
    });

    return () => {
      cleanup?.();
    };
  }, []);

  useEffect(() => {
    setupPushNotifications({
      onNotificationReceived: (notification) => {
        if (notification.title) {
          if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
          setToastMsg(`🔔 ${notification.title}: ${notification.body || ''}`);
          toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 4000);
        }
      },
      onActionPerformed: (action) => {
        const targetRoute = action.notification?.data?.route;
        if (targetRoute && typeof targetRoute === 'string') {
          window.location.hash = targetRoute.startsWith('#') ? targetRoute : `#/${targetRoute}`;
        }
      },
      getMemberUser: () => memberUser,
    });
  }, [memberUser]);

  useEffect(() => {
    const onHashChange = () => setRoute(routeFromHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    if (!window.location.hash) window.history.replaceState(null, '', routeHref('inicio'));
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (showLaunch) return <LaunchExperience onComplete={() => setShowLaunch(false)} />;

  const isDetailOpen = Boolean(selectedBusinessSlug || selectedLodgeSlug);
  const isEventosView = route === 'mais' && maisSubView === 'eventos';
  const isMaisMenuOnly = route === 'mais' && (maisSubView === 'menu' || maisSubView === 'minha-conta');

  const searchPlaceholder =
    route === 'lojas'
      ? 'Buscar por cidade, potência, dia da reunião ou nome da loja...'
      : route === 'beneficios'
        ? 'Buscar benefícios ou empresas parceiras...'
        : isEventosView
          ? 'Buscar evento, palestra ou comunicado...'
          : 'Buscar empresas ou serviços...';

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (route === 'lojas' || route === 'beneficios' || isEventosView) {
      return;
    }
    window.location.hash = routeHref('empresas');
  };

  // Barra de categorias do topo: as principais (destaques do painel ou principais do prontuário 360); nunca a lista inteira.
  const displayCategories = pickMainCategories(getMergedCategories(serverCategories), serverMainCategories);

  const handleCategoryClick = (catSlug: string) => {
    const next = selectedCategory === catSlug ? '' : catSlug;
    setSelectedCategory(next);
    if (route !== 'empresas' && route !== 'beneficios') {
      window.location.hash = routeHref('empresas');
    }
  };

  return (
    <div className="app-shell">
      {!online && (
        <div className="offline-banner" role="status">
          Você está offline. O conteúdo local continua disponível.
        </div>
      )}
      <header className="topbar">
        <div className="topbar-brand-row">
          <img className="brand-logo" src="./logo_conexao.svg" alt="Conexão Maçônica" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="location-pill-btn"
              onClick={() => setIsLocationModalOpen(true)}
              aria-label={`Localização: ${city || 'Brasil'}`}
              title="Alterar localização"
            >
              <FeatureIcon name="map" />
              <span className="location-pill-text">{city || 'Brasil'}</span>
              <span className="location-pill-chevron" aria-hidden="true">▾</span>
            </button>
            <button
              type="button"
              className="topbar-favorites-btn"
              onClick={() => setIsFavoritesModalOpen(true)}
              aria-label={`Ver Favoritas (${favorites.length})`}
              title="Minhas Empresas Favoritas"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '0 10px',
                height: 32,
                borderRadius: 999,
                background: favorites.length > 0 ? '#fffdfa' : 'rgba(255,255,255,0.12)',
                border: favorites.length > 0 ? '1px solid #c9a227' : '1px solid rgba(255,255,255,0.25)',
                color: favorites.length > 0 ? '#e11d48' : '#f3eedd',
                fontSize: '0.78rem',
                fontWeight: 750,
                cursor: 'pointer',
              }}
            >
              <svg viewBox="0 0 24 24" fill={favorites.length > 0 ? '#e11d48' : 'none'} stroke={favorites.length > 0 ? '#e11d48' : '#f3eedd'} strokeWidth="2.2" width="14" height="14">
                <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
              </svg>
              <span>{favorites.length}</span>
            </button>
          </div>
        </div>

        {!isDetailOpen && !isMaisMenuOnly && (
          <div className="topbar-tools">
            <form
              className={`search-form${search.trim() ? ' has-clear' : ''}`}
              role="search"
              onSubmit={handleSearchSubmit}
            >
              <FeatureIcon name="search" />
              <label className="sr-only" htmlFor="topbar-search">
                {searchPlaceholder}
              </label>
              <input
                id="topbar-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
              />
              {search.trim() ? (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearch('')}
                  aria-label="Limpar busca"
                  title="Limpar busca"
                >
                  ✕
                </button>
              ) : null}
              <button type="submit" aria-label="Buscar">
                Buscar
              </button>
            </form>
          </div>
        )}

        {!isDetailOpen && !isMaisMenuOnly && (
          <div className="topbar-sections-nav" role="tablist" aria-label="Seções do Guia">
            <button
              type="button"
              className={`topbar-section-pill ${route === 'inicio' ? 'active' : ''}`}
              onClick={() => { window.location.hash = routeHref('inicio'); }}
            >
              <span>Início</span>
            </button>
            <button
              type="button"
              className={`topbar-section-pill ${route === 'empresas' ? 'active' : ''}`}
              onClick={() => { window.location.hash = routeHref('empresas'); }}
            >
              <span>Empresas</span>
            </button>
            <button
              type="button"
              className={`topbar-section-pill ${route === 'lojas' ? 'active' : ''}`}
              onClick={() => { window.location.hash = routeHref('lojas'); }}
            >
              <span>Lojas Maçônicas</span>
            </button>
            <button
              type="button"
              className={`topbar-section-pill ${route === 'beneficios' ? 'active' : ''}`}
              onClick={() => { window.location.hash = routeHref('beneficios'); }}
            >
              <span>Benefícios</span>
            </button>
          </div>
        )}
      </header>

      {!isDetailOpen && !isMaisMenuOnly && (
        <div className="categories-slider-bar" role="region" aria-label="Filtros rápidos no topo">
          <div className="categories-slider-track">
            {route === 'lojas' ? (
              <>
                <button
                  type="button"
                  className={`category-item-btn ${!selectedPotency ? 'active' : ''}`}
                  onClick={() => setSelectedPotency('')}
                  title="Todas as Potências"
                >
                  <span className="category-item-icon">
                    <FeatureIcon name="lodges" />
                  </span>
                  <span className="category-item-label">Todas</span>
                </button>
                {DEFAULT_POTENCIES.map((pot) => (
                  <button
                    key={pot.slug}
                    type="button"
                    className={`category-item-btn ${selectedPotency === pot.slug ? 'active' : ''}`}
                    onClick={() => setSelectedPotency(selectedPotency === pot.slug ? '' : pot.slug)}
                    title={pot.name}
                  >
                    <span className="category-item-icon">
                      <FeatureIcon name="lodges" />
                    </span>
                    <span className="category-item-label">{pot.abbreviation}</span>
                  </button>
                ))}
              </>
            ) : isEventosView ? (
              <>
                <button
                  type="button"
                  className={`category-item-btn ${eventTypeFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setEventTypeFilter('all')}
                  title="Todos os Eventos"
                >
                  <span className="category-item-icon">
                    <FeatureIcon name="events" />
                  </span>
                  <span className="category-item-label">Todos</span>
                </button>
                <button
                  type="button"
                  className={`category-item-btn ${eventTypeFilter === 'empresas' ? 'active' : ''}`}
                  onClick={() => setEventTypeFilter('empresas')}
                  title="Eventos de Empresas"
                >
                  <span className="category-item-icon">
                    <FeatureIcon name="companies" />
                  </span>
                  <span className="category-item-label">Empresas</span>
                </button>
                <button
                  type="button"
                  className={`category-item-btn ${eventTypeFilter === 'lojas' ? 'active' : ''}`}
                  onClick={() => setEventTypeFilter('lojas')}
                  title="Eventos de Lojas Maçônicas"
                >
                  <span className="category-item-icon">
                    <FeatureIcon name="lodges" />
                  </span>
                  <span className="category-item-label">Lojas Maçônicas</span>
                </button>
              </>
            ) : (
              displayCategories.map((cat) => (
                <button
                  key={cat.slug}
                  type="button"
                  className={`category-item-btn ${selectedCategory === cat.slug ? 'active' : ''}`}
                  onClick={() => handleCategoryClick(cat.slug)}
                  title={cat.name}
                >
                  <span className="category-item-icon">
                    <CategoryIcon slug={cat.slug} name={cat.name} />
                  </span>
                  <span className="category-item-label">{cat.name}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      <main className="main-content">
        {route === 'inicio' ? (
          <Home
            city={city}
            search={search}
            selectedCategory={selectedCategory}
            onSelectCategory={(catSlug) => {
              setSelectedCategory(catSlug);
              window.location.hash = routeHref('empresas');
            }}
            onSetSearch={(q) => setSearch(q)}
            onOpenEvents={() => {
              setMaisSubView('eventos');
              setRoute('mais');
              window.location.hash = routeHref('mais');
            }}
            onSelectBusiness={(slug) => setSelectedBusinessSlug(slug)}
            onSelectLodge={(slug) => setSelectedLodgeSlug(slug)}
            onZoomLogo={(url, name, backgroundColor) => setZoomLogo({ url, name, backgroundColor })}
            isFavorite={isFavorite}
            onToggleFavorite={handleToggleFavorite}
            onRefer={handleOpenRefer}
            onStartShareExperience={handleStartShareExperience}
            isAuthenticatedMember={Boolean(memberUser && memberSession?.accessToken)}
            onOpenMemberLogin={() => {
              setOpenShareAfterLogin(false);
              setIsMemberLoginModalOpen(true);
            }}
            viewsOverrides={viewsOverrides}
            onLoadedData={(data) => {
              if (data.available_cities?.length) {
                setAvailableCities(data.available_cities);
              }
              if (data.categories?.length) {
                setServerCategories(data.categories);
              }
              if (data.main_categories?.length) {
                setServerMainCategories(data.main_categories);
              }
              if (data.businesses?.length) {
                setServerBusinesses(data.businesses);
              } else if (data.sponsored?.length) {
                setServerBusinesses(data.sponsored);
              }
            }}
          />
        ) : route === 'empresas' ? (
          <EmpresasScreen
            search={search}
            city={city}
            selectedCategory={selectedCategory}
            onSelectCategory={(catSlug) => setSelectedCategory(catSlug)}
            onSelectCity={(newCity) => setCity(newCity)}
            onOpenLocationModal={() => setIsLocationModalOpen(true)}
            onSelectBusiness={(slug) => setSelectedBusinessSlug(slug)}
            onZoomLogo={(url, name, backgroundColor) => setZoomLogo({ url, name, backgroundColor })}
            isFavorite={isFavorite}
            onToggleFavorite={handleToggleFavorite}
            onRefer={handleOpenRefer}
            favoritesCount={favorites.length}
            viewsOverrides={viewsOverrides}
            onLoadedData={(data) => {
              if (data.available_cities?.length) {
                setAvailableCities(data.available_cities);
              }
              if (data.categories?.length) {
                setServerCategories(data.categories);
              }
              if (data.main_categories?.length) {
                setServerMainCategories(data.main_categories);
              }
              if (data.businesses?.length) {
                setServerBusinesses(data.businesses);
              } else if (data.sponsored?.length) {
                setServerBusinesses(data.sponsored);
              }
            }}
          />
        ) : route === 'beneficios' ? (
          <BeneficiosScreen
            search={search}
            city={city}
            selectedCategory={selectedCategory}
            onSelectCategory={(catSlug) => setSelectedCategory(catSlug)}
            onSelectCity={(newCity) => setCity(newCity)}
            onOpenLocationModal={() => setIsLocationModalOpen(true)}
            onSelectBusiness={(slug) => {
              setDetailInitialTab('beneficio');
              setSelectedBusinessSlug(slug);
            }}
            onZoomLogo={(url, name, backgroundColor) => setZoomLogo({ url, name, backgroundColor })}
            isFavorite={isFavorite}
            onToggleFavorite={handleToggleFavorite}
            onRefer={handleOpenRefer}
            favoritesCount={favorites.length}
            viewsOverrides={viewsOverrides}
            onOpenVoucherModal={(v) => setActiveVoucherModal(v)}
            memberUser={memberUser}
            onOpenMemberLogin={() => {
              setOpenShareAfterLogin(false);
              setIsMemberLoginModalOpen(true);
            }}
            onRequestRedeemWithLogin={(benefit, bizName, bizSlug, bizId, bizWa) => {
              setPendingBenefitToRedeem({
                benefit,
                businessName: bizName,
                businessSlug: bizSlug,
                businessId: bizId,
                businessWhatsapp: bizWa,
              });
              setIsMemberLoginModalOpen(true);
            }}
            onLoadedData={(data) => {
              if (data.available_cities?.length) {
                setAvailableCities(data.available_cities);
              }
              if (data.categories?.length) {
                setServerCategories(data.categories);
              }
              if (data.main_categories?.length) {
                setServerMainCategories(data.main_categories);
              }
              if (data.businesses?.length) {
                setServerBusinesses(data.businesses);
              }
            }}
          />
        ) : route === 'lojas' ? (
          <LojasScreen
            onSelectLodge={(slug) => setSelectedLodgeSlug(slug)}
            externalSearch={search}
            externalPotency={selectedPotency}
            onChangeExternalPotency={(pot) => setSelectedPotency(pot)}
          />
        ) : (
          <EmptyScreen
            route={route}
            favorites={favorites}
            favoritesCount={favorites.length}
            onGoToFavorites={() => {
              setIsFavoritesModalOpen(true);
            }}
            memberUser={memberUser}
            memberSession={memberSession}
            onOpenMemberLogin={() => {
              setOpenShareAfterLogin(false);
              setIsMemberLoginModalOpen(true);
            }}
            onLogoutMember={() => {
              setMemberUser(null);
              setMemberSession(null);
              void clearBiometricAuthState();
              writeStoredMobileSession(null);
              writeStoredMobileUser(null);
              clearFavorites();
              setMaisSubView('menu');
            }}
            onDeleteMemberAccount={handleDeleteMemberAccount}
            onUpdateMemberUser={(updated) => {
              setMemberUser(updated);
              writeStoredMobileUser(updated);
            }}
            onSyncFavoritesFromAccount={(slugs) => {
              setFavoritesList(slugs);
            }}
            onToggleFavorite={handleToggleFavorite}
            onClearFavorites={() => {
              clearFavorites();
              const activeSession = memberSession || readStoredMobileSession();
              if (activeSession) {
                void clearMobileFavoritesRemote(activeSession);
              }
            }}
            onOpenVoucherModal={(v) => setActiveVoucherModal(v)}
            onToast={(msg) => {
              if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
              setToastMsg(msg);
              toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 3000);
            }}
            onStartShareExperience={() => handleStartShareExperience()}
            maisSubView={maisSubView}
            onChangeMaisSubView={(view) => setMaisSubView(view)}
            memberPortalInitialTab={memberPortalInitialTab}
            onOpenMemberPortal={(tab) => {
              setMemberPortalInitialTab(tab);
              setMaisSubView('minha-conta');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            eventTypeFilter={eventTypeFilter}
            onChangeEventTypeFilter={(f) => setEventTypeFilter(f)}
            searchQuery={search}
            onSelectBusiness={(slug) => setSelectedBusinessSlug(slug)}
            quickBiometricLabel={quickBiometricState.ready ? quickBiometricState.label : null}
            quickBiometricLoading={quickBiometricState.loading}
            onQuickBiometricLogin={() => void handleQuickBiometricUnlock()}
          />
        )}
      </main>

      <AppFooter
        onNavigate={(targetRoute) => {
          setSelectedBusinessSlug(null);
          setSelectedLodgeSlug(null);
          setRoute(targetRoute);
          window.location.hash = routeHref(targetRoute);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <LocationModal
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
        selectedCity={city}
        onSelectCity={(newCity) => {
          setCity(newCity);
          setIsLocationModalOpen(false);
        }}
        availableCities={availableCities}
        businesses={serverBusinesses}
      />

      <BusinessDetailModal
        slug={selectedBusinessSlug}
        onClose={() => {
          setSelectedBusinessSlug(null);
          setDetailInitialTab('sobre');
        }}
        onZoomLogo={(url, name, backgroundColor) => setZoomLogo({ url, name, backgroundColor })}
        isFavorited={selectedBusinessSlug ? isFavorite(selectedBusinessSlug) : false}
        onToggleFavorite={handleToggleFavorite}
        onRefer={handleOpenRefer}
        onShareExperience={handleStartShareExperience}
        initialTab={detailInitialTab}
        memberUser={memberUser}
        onOpenMemberLogin={() => {
          setOpenShareAfterLogin(false);
          setIsMemberLoginModalOpen(true);
        }}
        onOpenVoucherModal={(v) => setActiveVoucherModal(v)}
        onBusinessViewsUpdated={(businessId, viewsCount) => {
          setViewsOverrides((prev) => ({ ...prev, [businessId]: viewsCount }));
          setServerBusinesses((prev) =>
            prev.map((b) => (b.id === businessId ? { ...b, views_count: viewsCount } : b))
          );
        }}
        onRequestRedeemWithLogin={(benefit, bizName, bizSlug, bizId, bizWa) => {
          setPendingBenefitToRedeem({
            benefit,
            businessName: bizName,
            businessSlug: bizSlug,
            businessId: bizId,
            businessWhatsapp: bizWa,
          });
          setIsMemberLoginModalOpen(true);
        }}
      />

      <LodgeDetailModal
        slug={selectedLodgeSlug}
        onClose={() => setSelectedLodgeSlug(null)}
        onRefer={handleOpenRefer}
        isFavorited={selectedLodgeSlug ? isFavorite(selectedLodgeSlug) : false}
        onToggleFavorite={handleToggleFavorite}
      />

      <LogoZoomModal
        logoUrl={zoomLogo?.url ?? null}
        businessName={zoomLogo?.name ?? ''} backgroundColor={zoomLogo?.backgroundColor}
        onClose={() => setZoomLogo(null)}
      />

      <MobileFavoritesModal
        isOpen={isFavoritesModalOpen}
        onClose={() => setIsFavoritesModalOpen(false)}
        favorites={favorites}
        onSelectBusiness={(slug) => {
          setIsFavoritesModalOpen(false);
          setSelectedBusinessSlug(slug);
        }}
        onToggleFavorite={handleToggleFavorite}
        onRefer={handleOpenRefer}
        onZoomLogo={(url, name, backgroundColor) => setZoomLogo({ url, name, backgroundColor })}
      />

      {referModal && (
        <ReferBusinessModal
          businessName={referModal.businessName}
          businessSlug={referModal.businessSlug}
          onClose={() => setReferModal(null)}
        />
      )}

      <MemberLoginModal
        isOpen={isMemberLoginModalOpen}
        onClose={() => {
          setIsMemberLoginModalOpen(false);
          setPendingExperienceCompanySlug(null);
        }}
        onLoginSuccess={handleMemberLoginSuccess}
      />

      <ShareExperienceModal
        isOpen={isShareExperienceModalOpen}
        onClose={() => {
          setIsShareExperienceModalOpen(false);
          setPendingExperienceCompanySlug(null);
        }}
        initialCompanySlug={pendingExperienceCompanySlug}
        businesses={serverBusinesses}
        memberUser={memberUser}
      />

      <BenefitVoucherModal
        voucher={activeVoucherModal}
        onClose={() => setActiveVoucherModal(null)}
        onToast={(msg) => {
          if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
          setToastMsg(msg);
          toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 3000);
        }}
      />

      {biometricPromptState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Ativar ${biometricPromptState.availability.label}`}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(20, 6, 9, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 380,
              background: '#ffffff',
              borderRadius: 18,
              padding: 22,
              boxShadow: '0 20px 45px rgba(0,0,0,0.35)',
              border: '1px solid #ebd9c8',
              textAlign: 'center',
            }}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', color: '#4b161b', fontWeight: 800 }}>
              Ativar {biometricPromptState.availability.label}?
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '0.86rem', color: '#4b5563', lineHeight: 1.45 }}>
              Use o {biometricPromptState.availability.label} nos próximos acessos para entrar com rapidez e segurança usando o Keychain deste iPhone.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => {
                  markBiometricPromptDeclined(biometricPromptState.user.id, biometricPromptState.user.email);
                  setBiometricPromptState(null);
                }}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: '1px solid #d6d3d1',
                  background: '#ffffff',
                  color: '#44403c',
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Agora não
              </button>
              <button
                type="button"
                onClick={async () => {
                  const { user, session, availability } = biometricPromptState;
                  const res = await enableBiometricAuth({
                    userId: user.id,
                    email: user.email,
                    refreshToken: session.refreshToken,
                  });
                  setBiometricPromptState(null);
                  if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
                  setToastMsg(
                    res.ok
                      ? `✓ ${availability.label} ativado com sucesso!`
                      : `⚠️ ${res.error || `Não foi possível ativar o ${availability.label}.`}`,
                  );
                  toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 3000);
                }}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#4b161b',
                  color: '#f3eedd',
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Ativar {biometricPromptState.availability.label}
              </button>
            </div>
          </div>
        </div>
      )}

      {accountDeletedMessage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Conta excluída com sucesso"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(20, 6, 9, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 380,
              background: '#ffffff',
              borderRadius: 18,
              padding: 22,
              boxShadow: '0 20px 45px rgba(0,0,0,0.35)',
              border: '1px solid #d1fae5',
              textAlign: 'center',
            }}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', color: '#065f46', fontWeight: 800 }}>
              Conta excluída com sucesso
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '0.88rem', color: '#4b5563', lineHeight: 1.45 }}>
              {accountDeletedMessage}
            </p>
            <button
              type="button"
              onClick={() => setAccountDeletedMessage(null)}
              style={{
                width: '100%',
                padding: '10px 16px',
                borderRadius: 10,
                border: 'none',
                background: '#4b161b',
                color: '#f3eedd',
                fontSize: '0.9rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="favorite-toast-bar" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}

      <nav className="bottom-nav" aria-label="Navegação principal">
        {routes.map((item) => (
          <a
            key={item}
            href={routeHref(item)}
            aria-current={route === item ? 'page' : undefined}
          >
            <NavIcon route={item} />
            {routeLabels[item]}
          </a>
        ))}
      </nav>
    </div>
  );
}

