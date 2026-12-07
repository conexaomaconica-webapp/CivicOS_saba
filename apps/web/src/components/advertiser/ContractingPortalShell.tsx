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
  ShieldAlert,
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
  const headerBg = theme.primary && theme.primary.toLowerCase() !== '#5d1523' ? theme.primary : '#4B161B';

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
      style={theme.vars}
    >
      <header
        className="sticky top-0 z-30 border-b border-[#C9A227]/35 text-[#F8F5EF] shadow-sm"
        style={{ backgroundColor: headerBg }}
      >
        {state.isAdminPreview && (
          <div className="border-b border-[#C9A227]/30 bg-black/25 px-4 py-1.5 text-[11px] font-semibold text-[#F8F5EF]">
            <div className="mx-auto max-w-5xl flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-[#C9A227]" aria-hidden="true" />
                <span>Pré-visualização administrativa — sua sessão de administrador está preservada</span>
              </span>
              <Link href={`/admin/empresas/${state.businessId}`} className="underline text-[#C9A227] hover:text-white shrink-0">
                Voltar ao Prontuário 360
              </Link>
            </div>
          </div>
        )}
        <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={theme.logo || '/logoconexao_red_vert.png'}
              alt={brand.name}
              className="h-9 w-auto object-contain shrink-0"
            />
            <div className="hidden sm:block border-l border-white/20 pl-3 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#C9A227]">
                Portal do Anunciante
              </p>
              <p className="text-xs font-semibold text-white truncate">{state.businessName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {state.advertiserName && (
              <div className="hidden md:flex items-center gap-2 rounded-full border border-white/15 bg-black/20 px-2.5 py-1">
                {state.advertiserAvatarUrl ? (
                  <img
                    src={state.advertiserAvatarUrl}
                    alt={state.advertiserName}
                    className="h-5 w-5 rounded-full object-cover border border-[#C9A227]/60"
                  />
                ) : (
                  <UserCircle2 className="h-4 w-4 text-[#C9A227]" aria-hidden="true" />
                )}
                <span className="max-w-[140px] truncate text-[11px] font-semibold text-[#F8F5EF]">
                  {state.advertiserName}
                </span>
              </div>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C9A227]/60 bg-black/25 px-3 py-1 text-[11px] font-bold text-[#F8F5EF] shrink-0">
              <span className="w-2 h-2 rounded-full bg-[#C9A227]" aria-hidden="true" />
              <span>{state.statusLabel}</span>
            </span>
          </div>
        </div>

        <nav
          aria-label="Etapas da contratação"
          className="border-t border-[#DED5C7] bg-[#FDFBF7] overflow-x-auto"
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

