'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import { Menu, X, ArrowRight } from 'lucide-react';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';
import { dispatchSelectExpansionInterest } from './expansion-interest-events';

const NAV_ITEMS = [
  { href: '#proposito', label: 'A Conexão' },
  { href: '#lojas', label: 'Lojas' },
  { href: '#lancamento', label: 'Lançamento' },
  { href: '#plataforma', label: 'Plataforma' },
  { href: '#aplicativos', label: 'Aplicativos' },
  { href: '#parceiros', label: 'Parceiros' },
  { href: '#planos', label: 'Planos' },
  { href: '#expansao', label: 'Expansão' },
];

export interface ExpansionHeaderProps {
  onSelectManagerCta?: () => void;
}

export function ExpansionHeader({ onSelectManagerCta }: ExpansionHeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleManagerClick = () => {
    setDrawerOpen(false);
    trackExpansionEvent('expansion_manager_cta_click', { origin: 'header' });
    if (onSelectManagerCta) {
      onSelectManagerCta();
    } else {
      dispatchSelectExpansionInterest('manager');
    }
  };

  return (
    <header
      className={`sticky top-0 z-40 w-full transition-colors duration-200 border-b ${scrolled
        ? 'bg-[#301015]/95 backdrop-blur-md border-[#C9A227]/30 shadow-lg'
        : 'bg-[#301015] border-[#C9A227]/20'
        }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <a href="#topo" className="flex items-center gap-3 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] rounded-lg">
          <Image
            src="/logoconexao_red_vert.png"
            alt="Conexão Maçônica"
            width={150}
            height={42}
            priority
            className="h-9 w-auto object-contain"
          />
        </a>

        <nav aria-label="Navegação da página de expansão" className="hidden lg:flex items-center gap-5">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-xs font-semibold tracking-wide text-[#F8F5EF]/85 hover:text-[#C9A227] transition-colors whitespace-nowrap"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleManagerClick}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#C9A227] hover:bg-[#d8b136] px-4 py-2 text-xs font-bold text-[#301015] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Ser Representante na região</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-label={drawerOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={drawerOpen}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[#C9A227]/35 text-[#F8F5EF] hover:bg-[#4B161B] cursor-pointer"
          >
            {drawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {drawerOpen && (
        <div className="lg:hidden border-t border-[#C9A227]/20 bg-[#301015] px-4 py-4 space-y-2">
          <nav aria-label="Menu mobile" className="flex flex-col space-y-1">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setDrawerOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-[#F8F5EF] hover:bg-[#4B161B] hover:text-[#C9A227]"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <button
            type="button"
            onClick={handleManagerClick}
            className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#C9A227] px-4 py-3 text-xs font-bold text-[#301015] cursor-pointer"
          >
            <span>Ser Representante na região</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </header>
  );
}

