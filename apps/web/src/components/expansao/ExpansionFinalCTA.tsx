'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Share2, Check } from 'lucide-react';
import type { ExpansionRegionConfig } from '@/lib/expansion/expansion-config';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';
import { dispatchSelectExpansionInterest } from './expansion-interest-events';
import { DirectoryFooter } from '@/components/public/directory/DirectoryFooter';

export interface ExpansionFinalCTAProps {
  config: ExpansionRegionConfig;
  onSelectManager?: () => void;
  onSelectParticipate?: () => void;
}

export function ExpansionFinalCTA({
  config,
  onSelectManager,
  onSelectParticipate,
}: ExpansionFinalCTAProps) {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    trackExpansionEvent('expansion_share_click', { section: 'encerramento' });
    const url = typeof window !== 'undefined' ? window.location.href : 'https://www.conexaomaconica.com.br/expansao';
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: config.initiativeName,
          text: `${config.initiativeName} — ${config.slogan}`,
          url,
        });
        return;
      }
    } catch {
      // Fallback para copiar link
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      }
    } catch {
      // Silencioso
    }
  };

  return (
    <>
      <section className="bg-gradient-to-b from-[#4B161B] to-[#301015] text-[#F8F5EF] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#C9A227]/30">
        <div className="mx-auto max-w-4xl text-center space-y-7">
          <div className="flex justify-center">
            <Image
              src="/logoconexao_red_vert.png"
              alt="Conexão Maçônica"
              width={200}
              height={72}
              className="h-16 w-auto object-contain"
            />
          </div>

          <h2 className="font-serif text-3xl sm:text-5xl font-bold text-white leading-tight">
            Novas cidades. Novas conexões.
            <span className="block text-[#C9A227] mt-1">O mesmo propósito.</span>
          </h2>

          <p className="text-base text-[#F8F5EF]/85 max-w-2xl mx-auto leading-relaxed">
            O futuro da Conexão Maçônica é construído por pessoas que acreditam na fraternidade, no empreendedorismo e na colaboração entre irmãos e empresas.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                if (onSelectParticipate) {
                  onSelectParticipate();
                } else {
                  dispatchSelectExpansionInterest('info');
                }
              }}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#C9A227] hover:bg-[#d8b136] px-6 py-3.5 text-sm font-extrabold text-[#301015] transition-colors cursor-pointer"
            >
              <span>Faça parte dessa conexão</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                trackExpansionEvent('expansion_manager_cta_click', { origin: 'closing' });
                if (onSelectManager) {
                  onSelectManager();
                } else {
                  dispatchSelectExpansionInterest('manager');
                }
              }}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#C9A227]/60 bg-[#301015]/60 hover:bg-[#301015] px-6 py-3.5 text-sm font-bold text-[#F8F5EF] transition-colors cursor-pointer"
            >
              <span>Ser Representante na região</span>
            </button>

            <Link
              href="/guia"
              onClick={() => trackExpansionEvent('expansion_platform_click', { section: 'closing' })}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/25 hover:border-[#C9A227] px-6 py-3.5 text-sm font-bold text-white transition-colors"
            >
              <span>Acesse a plataforma</span>
            </Link>

            <button
              type="button"
              onClick={() => void handleShare()}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/25 hover:border-[#C9A227] px-5 py-3.5 text-sm font-bold text-white transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4 text-[#C9A227]" />}
              <span>{copied ? 'Link copiado' : 'Compartilhe esta página'}</span>
            </button>
          </div>

          <p className="pt-4 text-xs sm:text-sm font-bold uppercase tracking-[0.2em] text-[#C9A227]">
            {config.slogan}
          </p>
        </div>
      </section>

      <DirectoryFooter />
    </>
  );
}

