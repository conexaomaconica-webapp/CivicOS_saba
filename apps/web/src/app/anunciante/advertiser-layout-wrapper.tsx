'use client';

import React, { useState } from 'react';
import { Menu, Eye } from 'lucide-react';
import Link from 'next/link';
import { AdvertiserSidebar } from '@/components/advertiser/AdvertiserSidebar';
import type { AdvertiserFeatures } from '@/lib/advertiser/advertiser-entitlements';
import { resolvePortalTheme, type PortalBrandInput } from '@/lib/tenant/portal-theme';
import { buildAdvertiserGuideHref } from '@/lib/advertiser/advertiser-guide-link';

interface AdvertiserLayoutWrapperProps {
  children: React.ReactNode;
  businessId?: string;
  businessName: string;
  businessSlug: string;
  isPublished?: boolean;
  businessLogo?: string | null;
  features: AdvertiserFeatures | null;
  unreadCount: number;
  brand: PortalBrandInput;
}

export function AdvertiserLayoutWrapper({ children, businessId, businessName, businessSlug, isPublished = true, businessLogo = null, features, unreadCount, brand }: AdvertiserLayoutWrapperProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const theme = resolvePortalTheme(brand);
  const guideHref = buildAdvertiserGuideHref({ slug: businessSlug, businessId, isPublished });

  return (
    <div className="flex min-h-screen flex-col bg-[#FDFBF7] font-sans text-[#1f1914] md:flex-row" style={theme.vars as React.CSSProperties}>
      <AdvertiserSidebar
        isMobileOpen={isMobileMenuOpen}
        onMobileClose={() => setIsMobileMenuOpen(false)}
        businessId={businessId}
        businessName={businessName}
        businessSlug={businessSlug}
        isPublished={isPublished}
        businessLogo={businessLogo}
        unreadNotificationsCount={unreadCount}
        features={features}
        brandLogo={theme.logo}
        brandName={brand.name}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* CABEÇALHO DO CELULAR: logomarca do tenant + atalhos */}
        <header
          className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-[#C9A227]/30 px-4 py-2.5 bg-[#4B161B] text-stone-100 md:hidden"
        >
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Abrir menu"
              aria-expanded={isMobileMenuOpen}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#F9F6F0] hover:bg-white/10"
            >
              <Menu className="h-5 w-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={theme.logo || '/logoconexao_red_vert.png'} alt={brand.name} className="h-9 w-36 min-w-0 object-contain object-left" />
          </div>

          <Link
            href={guideHref}
            target="_blank"
            className="flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-[#C9A227]/50 bg-black/20 px-3 text-xs font-bold text-[#C9A227]"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>{isPublished ? 'Meu anúncio' : 'Prévia e aprovar'}</span>
          </Link>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-4 sm:p-6 md:p-8">{children}</main>
      </div>
    </div>
  );
}
