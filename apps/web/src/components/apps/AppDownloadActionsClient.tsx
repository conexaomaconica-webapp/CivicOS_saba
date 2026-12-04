'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { ArrowRight, Check, Compass, Share2, Smartphone } from 'lucide-react';
import {
  APP_OFFICIAL_LINKS,
  detectDevicePlatformFromUserAgent,
  extractAllowedUtmParams,
  type DevicePlatformHint,
} from '@/lib/apps/app-download-config';
import { CONSENT_STORAGE_KEY } from '@/lib/analytics/ga';

export type AppAnalyticsEventName =
  | 'app_landing_view'
  | 'app_download_click_android'
  | 'app_download_click_ios'
  | 'app_share_click'
  | 'app_continue_web_click';

export function emitAppLandingEvent(
  eventName: AppAnalyticsEventName,
  utmParams: Record<string, string> = {},
) {
  try {
    if (typeof window === 'undefined') return;
    if (window.localStorage.getItem(CONSENT_STORAGE_KEY) !== 'granted') return;
    const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
    if (typeof gtag === 'function') {
      gtag('event', eventName, {
        page_path: APP_OFFICIAL_LINKS.canonicalPath,
        ...utmParams,
      });
    }
  } catch {
    // Nunca quebra a navegação do usuário
  }
}

function GooglePlayBadge({ highlighted }: { highlighted: boolean }) {
  return (
    <div
      className={`inline-flex items-center gap-3 rounded-2xl border px-5 py-3.5 transition-all ${
        highlighted
          ? 'border-[#C9A227] bg-[#C9A227] text-[#301015] shadow-lg ring-2 ring-[#C9A227]/40'
          : 'border-[#C9A227]/50 bg-[#1f080c] text-[#F8F5EF] hover:border-[#C9A227]'
      }`}
    >
      <svg className="w-6 h-6 shrink-0" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M3.61 1.814L13.793 12 3.61 22.186a1.75 1.75 0 0 1-.61-1.34V3.154c0-.517.224-.998.61-1.34zm11.24 11.24l2.743 2.743-9.826 5.565 7.083-8.308zm3.748-1.92l2.14 1.212c.75.425.75 1.483 0 1.908l-2.14 1.212-2.99-2.99 2.99-1.342zM7.767 2.638l9.826 5.565-2.743 2.743-7.083-8.308z" />
      </svg>
      <div className="text-left leading-tight">
        <span className="block text-[10px] font-semibold uppercase tracking-wider opacity-85">
          Disponível no
        </span>
        <span className="block text-sm font-extrabold">Google Play</span>
      </div>
    </div>
  );
}

function AppStoreBadge({ highlighted }: { highlighted: boolean }) {
  return (
    <div
      className={`inline-flex items-center gap-3 rounded-2xl border px-5 py-3.5 transition-all ${
        highlighted
          ? 'border-[#C9A227] bg-[#C9A227] text-[#301015] shadow-lg ring-2 ring-[#C9A227]/40'
          : 'border-[#C9A227]/50 bg-[#1f080c] text-[#F8F5EF] hover:border-[#C9A227]'
      }`}
    >
      <svg className="w-6 h-6 shrink-0" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
      </svg>
      <div className="text-left leading-tight">
        <span className="block text-[10px] font-semibold uppercase tracking-wider opacity-85">
          Baixar na
        </span>
        <span className="block text-sm font-extrabold">App Store</span>
      </div>
    </div>
  );
}

export function AppDownloadActionsClient({ canonicalUrl }: { canonicalUrl: string }) {
  const [platform, setPlatform] = useState<DevicePlatformHint>('other');
  const [utmParams, setUtmParams] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const detected =
      typeof navigator !== 'undefined'
        ? detectDevicePlatformFromUserAgent(navigator.userAgent)
        : 'other';
    setPlatform(detected);

    const utms =
      typeof window !== 'undefined' ? extractAllowedUtmParams(window.location.search) : {};
    setUtmParams(utms);
    emitAppLandingEvent('app_landing_view', utms);
  }, []);

  const handleShare = async () => {
    emitAppLandingEvent('app_share_click', utmParams);
    const shareUrl = canonicalUrl;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: 'App Conexão Maçônica',
          text: 'Baixe o aplicativo oficial da Conexão Maçônica para Android e iOS.',
          url: shareUrl,
        });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2200);
      }
    } catch {
      // cancelado pelo usuário
    }
  };

  return (
    <div className="space-y-4">
      {platform !== 'other' && (
        <p className="inline-flex items-center gap-2 rounded-full border border-[#C9A227]/40 bg-[#301015]/80 px-3.5 py-1 text-[11px] font-bold text-[#C9A227]">
          <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            {platform === 'android'
              ? 'Recomendado para o seu Android: Google Play'
              : 'Recomendado para o seu iPhone/iPad: App Store'}
          </span>
        </p>
      )}

      <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3">
        <a
          href={APP_OFFICIAL_LINKS.androidUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Baixar na Google Play (Android)"
          onClick={() => emitAppLandingEvent('app_download_click_android', utmParams)}
        >
          <GooglePlayBadge highlighted={platform === 'android'} />
        </a>

        <a
          href={APP_OFFICIAL_LINKS.iosUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Baixar na App Store (iOS)"
          onClick={() => emitAppLandingEvent('app_download_click_ios', utmParams)}
        >
          <AppStoreBadge highlighted={platform === 'ios'} />
        </a>
      </div>

      <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
        <Link
          href={APP_OFFICIAL_LINKS.webGuidePath}
          onClick={() => emitAppLandingEvent('app_continue_web_click', utmParams)}
          className="inline-flex items-center gap-2 rounded-full border border-[#C9A227]/50 bg-white/5 hover:bg-white/10 px-5 py-2.5 text-xs font-bold text-[#F8F5EF] transition-colors"
        >
          <Compass className="w-4 h-4 text-[#C9A227]" aria-hidden="true" />
          <span>Acessar Guia pela Web</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>

        <button
          type="button"
          onClick={() => void handleShare()}
          className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-xs font-bold text-[#F8F5EF] transition-colors cursor-pointer"
        >
          {copied ? (
            <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          ) : (
            <Share2 className="w-4 h-4 text-[#C9A227]" aria-hidden="true" />
          )}
          <span>{copied ? 'Link copiado' : 'Compartilhar'}</span>
        </button>
      </div>
    </div>
  );
}

export function AppCanonicalQrCode({ canonicalUrl }: { canonicalUrl: string }) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(canonicalUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#301015', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [canonicalUrl]);

  if (!qrDataUrl) {
    return (
      <div className="w-40 h-40 rounded-2xl border border-[#DED5C7] bg-white flex items-center justify-center text-xs text-[#625B55]">
        Gerando QR...
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#C9A227]/50 bg-white p-3 shadow-sm inline-block">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={qrDataUrl}
        alt="QR Code para baixar o aplicativo Conexão Maçônica"
        width={160}
        height={160}
        className="w-40 h-40 object-contain"
      />
    </div>
  );
}

