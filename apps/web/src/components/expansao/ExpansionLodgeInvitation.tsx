'use client';

import React, { useState } from 'react';
import { CheckCircle2, Share2, FileText, Presentation, Check } from 'lucide-react';
import type { ExpansionRegionConfig } from '@/lib/expansion/expansion-config';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';
import { dispatchSelectExpansionInterest } from './expansion-interest-events';

const CONTRIBUTIONS = [
  'Apresentar a plataforma aos irmãos do quadro durante ou após os trabalhos, conforme critério da Loja.',
  'Compartilhar o acesso oficial entre irmãos, cunhadas e sobrinhos.',
  'Incentivar a divulgação de empresas e profissionais participantes.',
  'Estimular novas oportunidades de negócio baseadas em confiança e relacionamento.',
  'Identificar irmãos com perfil empreendedor e de liderança regional.',
  'Solicitar uma apresentação institucional presencial ou online para o quadro.',
];

export interface ExpansionLodgeInvitationProps {
  config: ExpansionRegionConfig;
  onRequestPresentation?: () => void;
}

export function ExpansionLodgeInvitation({
  config,
  onRequestPresentation,
}: ExpansionLodgeInvitationProps) {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    trackExpansionEvent('expansion_share_click', { section: 'convite_lojas' });
    const url = typeof window !== 'undefined' ? window.location.href : 'https://www.conexaomaconica.com.br/expansao';
    const shareData = {
      title: config.initiativeName,
      text: `${config.initiativeName} — ${config.slogan}`,
      url,
    };

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share(shareData);
        return;
      }
    } catch {
      // Usuário cancelou ou Web Share indisponível; segue para copiar link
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
    <section
      id="lojas"
      className="scroll-mt-20 bg-white text-[#301015] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#DED5C7]"
    >
      <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-6 space-y-5">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#96751E]">
            Convite às Lojas Maçônicas
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#4B161B] leading-tight">
            Venerável Mestre, sua Loja pode fazer parte dessa construção.
          </h2>
          <p className="text-base text-[#4A3E3B] leading-relaxed">
            Convidamos as Lojas Maçônicas da {config.stateName} a conhecerem a iniciativa, respeitando integralmente a autonomia de cada Oficina e das respectivas Potências e Obediências.
          </p>

          <div className="rounded-2xl border border-[#DED5C7] bg-[#F8F5EF] p-4 text-xs text-[#625B55] leading-relaxed">
            <strong className="text-[#4B161B] block mb-1">Esclarecimento institucional:</strong>
            Conhecer, apresentar ou compartilhar a plataforma não implica qualquer compromisso financeiro ou comercial para a Loja, nem representa chancela, apoio ou vínculo oficial de Potências ou Obediências Maçônicas.
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                trackExpansionEvent('expansion_presentation_request', { origin: 'lodge_invitation' });
                if (onRequestPresentation) {
                  onRequestPresentation();
                } else {
                  dispatchSelectExpansionInterest('presentation');
                }
              }}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#4B161B] hover:bg-[#301015] px-6 py-3.5 text-sm font-bold text-white transition-colors cursor-pointer"
            >
              <Presentation className="w-4 h-4 text-[#C9A227]" />
              <span>Solicitar apresentação institucional</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShare()}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#4B161B]/30 bg-[#F8F5EF] hover:bg-[#F0EBE2] px-5 py-3.5 text-sm font-bold text-[#4B161B] transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Share2 className="w-4 h-4 text-[#96751E]" />}
              <span>{copied ? 'Link copiado' : 'Compartilhar com os irmãos'}</span>
            </button>

            {config.officialPdfUrl && (
              <a
                href={config.officialPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackExpansionEvent('expansion_pdf_download')}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#C9A227] bg-white hover:bg-[#F8F5EF] px-5 py-3.5 text-sm font-bold text-[#4B161B] transition-colors"
              >
                <FileText className="w-4 h-4 text-[#96751E]" />
                <span>Acessar apresentação em PDF</span>
              </a>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-3xl border border-[#DED5C7] bg-[#F8F5EF] p-6 sm:p-8 space-y-4">
          <h3 className="font-serif text-xl font-bold text-[#4B161B]">
            Como sua Loja pode participar
          </h3>
          <ul className="space-y-3.5">
            {CONTRIBUTIONS.map((item) => (
              <li key={item} className="flex items-start gap-3 text-sm text-[#4A3E3B] leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-[#96751E] shrink-0 mt-1" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

