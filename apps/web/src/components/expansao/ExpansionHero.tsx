'use client';

import React from 'react';
import Image from 'next/image';
import { ArrowDown, ArrowRight, Compass } from 'lucide-react';
import type { ExpansionRegionConfig } from '@/lib/expansion/expansion-config';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';
import { dispatchSelectExpansionInterest } from './expansion-interest-events';

export interface ExpansionHeroProps {
  config: ExpansionRegionConfig;
  onSelectManagerCta?: () => void;
}

export function ExpansionHero({ config, onSelectManagerCta }: ExpansionHeroProps) {
  return (
    <section
      id="topo"
      className="relative overflow-hidden bg-gradient-to-b from-[#301015] via-[#4B161B] to-[#5D1523] text-[#F8F5EF] px-4 sm:px-6 pt-14 pb-16 sm:pt-20 sm:pb-24 border-b border-[#C9A227]/25"
    >
      {/* Detalhe geométrico dourado discreto (máximo 1 elemento decorativo na seção) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-32 -top-24 w-96 h-96 rotate-45 rounded-[3rem] border border-[#C9A227]/20"
      />

      <div className="mx-auto max-w-5xl relative z-10 text-center space-y-7">
        <div className="flex justify-center">
          <Image
            src="/logoconexao_red_vert.png"
            alt="Conexão Maçônica"
            width={240}
            height={88}
            priority
            className="h-20 sm:h-24 w-auto object-contain drop-shadow-[0_4px_20px_rgba(0,0,0,0.4)]"
          />
        </div>

        <p className="inline-flex items-center gap-2 rounded-full border border-[#C9A227]/45 bg-[#301015]/70 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#C9A227]">
          <Compass className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{config.kicker}</span>
        </p>

        <h1 className="font-serif text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.12] max-w-4xl mx-auto">
          A força da nossa tradição.
          <span className="block text-[#C9A227] mt-1">O poder da nossa conexão.</span>
        </h1>

        <p className="text-base sm:text-lg text-[#F8F5EF]/85 max-w-2xl mx-auto leading-relaxed">
          Uma plataforma criada para aproximar irmãos, fortalecer negócios e gerar novas oportunidades para toda a família maçônica.
        </p>

        <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.18em] text-[#C9A227]">
          {config.slogan}
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-2">
          <a
            href="#plataforma"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#C9A227] hover:bg-[#d8b136] px-7 py-3.5 text-sm font-extrabold text-[#301015] shadow-lg transition-colors"
          >
            <span>Conheça a plataforma</span>
            <ArrowDown className="w-4 h-4" />
          </a>

          <button
            type="button"
            onClick={() => {
              trackExpansionEvent('expansion_manager_cta_click', { origin: 'hero' });
              if (onSelectManagerCta) {
                onSelectManagerCta();
              } else {
                dispatchSelectExpansionInterest('manager');
              }
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full border border-[#C9A227]/60 bg-[#301015]/60 hover:bg-[#301015] px-7 py-3.5 text-sm font-bold text-[#F8F5EF] transition-colors cursor-pointer"
          >
            <span>Ser Representante na região</span>
            <ArrowRight className="w-4 h-4 text-[#C9A227]" />
          </button>
        </div>

        <div className="pt-6 flex justify-center">
          <a
            href="#proposito"
            aria-label="Rolar para a seção Propósito"
            className="inline-flex flex-col items-center gap-1.5 text-[11px] uppercase tracking-widest text-[#F8F5EF]/60 hover:text-[#C9A227] transition-colors"
          >
            <span>Descubra o projeto</span>
            <ArrowDown className="w-4 h-4 motion-safe:animate-bounce" />
          </a>
        </div>
      </div>
    </section>
  );
}

