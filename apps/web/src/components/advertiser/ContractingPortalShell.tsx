'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ClipboardCheck,
  CreditCard,
  FileSignature,
  Layers,
  UserCircle2,
  Bell,
} from 'lucide-react';
import type { AdvertiserContractingState } from '@/lib/advertiser/advertiser-contracting-state';
import { resolvePortalTheme, type PortalBrandInput } from '@/lib/tenant/portal-theme';

interface ContractingPortalShellProps {
  children: React.ReactNode;
  state: AdvertiserContractingState;
  unreadCount: number;
  brand: PortalBrandInput;
}

export function ContractingPortalShell({
  children,
  state,
  unreadCount,
  brand,
}: ContractingPortalShellProps) {
  const pathname = usePathname() || '/anunciante';
  const theme = resolvePortalTheme(brand);

  const canAccessContract =
    state.hasContractDraft || state.hasSignedContract || state.status === 'pending_signature';
  const canAccessPayment =
    state.hasSignedContract ||
    state.status === 'pending_payment' ||
    state.status === 'payment_processing' ||
    state.status === 'expired';

  const navItems = [
    { href: '/anunciante', label: 'Minha contratação', icon: ClipboardCheck, show: true },
    { href: '/anunciante/contrato', label: 'Contrato', icon: FileSignature, show: canAccessContract },
    { href: '/anunciante/pagamentos', label: 'Pagamentos', icon: CreditCard, show: canAccessPayment },
    { href: '/anunciante/plano', label: 'Plano selecionado', icon: Layers, show: true },
    { href: '/anunciante/notificacoes', label: unreadCount > 0 ? `Avisos (${unreadCount})` : 'Avisos', icon: Bell, show: true },
    { href: '/anunciante/conta', label: 'Dados e suporte', icon: UserCircle2, show: true },
  ].filter((item) => item.show);

  return (
    <div
      className="min-h-screen flex flex-col bg-[#F8F5EF] text-[#301015] font-sans"
      style={theme.vars as React.CSSProperties}
    >
      <header className="sticky top-0 z-30 border-b border-[#DED5C7] bg-white/95 backdrop-blur-md">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={theme.logo || '/logoconexao_red.png'}
              alt={brand.name}
              className="h-9 w-auto object-contain shrink-0"
            />
            <div className="hidden sm:block border-l border-[#DED5C7] pl-3 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#96751E]">
                Portal do Anunciante
              </p>
              <p className="text-xs font-semibold text-[#4B161B] truncate">{state.businessName}</p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C9A227]/50 bg-[#FDFBF7] px-3 py-1 text-[11px] font-bold text-[#5D1523] shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#C9A227]" aria-hidden="true" />
            <span>{state.statusLabel}</span>
          </span>
        </div>

        <nav
          aria-label="Etapas da contratação"
          className="border-t border-[#F0EBE2] bg-[#FDFBF7] overflow-x-auto"
        >
          <div className="mx-auto max-w-5xl px-4 sm:px-6 flex items-center gap-1 py-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/anunciante'
                  ? pathname === '/anunciante'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-[#5D1523] text-white shadow-sm'
                      : 'text-[#625B55] hover:bg-[#F0EBE2] hover:text-[#4B161B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 py-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}

