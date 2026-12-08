'use client';

import React, { useState } from 'react';
import {
  Share2,
  FileText,
  Presentation,
  Check,
  Globe,
  Landmark,
  CalendarDays,
  Image as ImageIcon,
  MapPin,
  Calendar,
  Phone,
  Shield,
} from 'lucide-react';
import type { ExpansionRegionConfig } from '@/lib/expansion/expansion-config';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';
import { dispatchSelectExpansionInterest } from './expansion-interest-events';

const LODGE_HIGHLIGHTS = [
  { label: 'Brasão e identidade institucional', Icon: Shield },
  { label: 'História e apresentação da Loja', Icon: Landmark },
  { label: 'Endereço e localização', Icon: MapPin },
  { label: 'Dias e horários das reuniões', Icon: CalendarDays },
  { label: 'Informações de contato e redes sociais', Icon: Phone },
  { label: 'Galerias de fotos e registros históricos', Icon: ImageIcon },
  { label: 'Divulgação de eventos e atividades', Icon: Calendar },
  { label: 'Portal exclusivo para atualização das informações', Icon: Globe },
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
            A Conexão Maçônica reconhece a importância das Lojas Maçônicas na preservação da nossa história, dos nossos valores e no fortalecimento dos laços de fraternidade.
          </p>
          <p className="text-base text-[#4A3E3B] leading-relaxed">
            Por isso, convidamos as Lojas Maçônicas a integrarem esta iniciativa, disponibilizando uma página institucional própria, sem custo de hospedagem, com um portal exclusivo para gerenciamento de suas informações.
          </p>

          <div className="rounded-2xl border border-[#DED5C7] bg-[#F8F5EF] p-4 sm:p-5 space-y-3 text-xs sm:text-sm text-[#4A3E3B] leading-relaxed">
            <div className="space-y-1">
              <strong className="text-[#4B161B] block">Juntos, fortalecemos nossas conexões</strong>
              <p>
                Acreditamos que a participação das Lojas Maçônicas é fundamental para ampliar o alcance desta iniciativa. Convidamos os Veneráveis Mestres a conhecerem o projeto e, caso considerem pertinente, apresentá-lo aos irmãos e seus familiares, contribuindo para o fortalecimento das conexões dentro da família maçônica.
              </p>
            </div>
            <div className="space-y-1 pt-2 border-t border-[#DED5C7]">
              <strong className="text-[#4B161B] block">Respeito à autonomia institucional</strong>
              <p>
                A participação é voluntária, sem custos ou compromissos comerciais para a Loja. A iniciativa respeita integralmente a autonomia de cada Oficina e das respectivas Potências e Obediências Maçônicas, não implicando vinculação ou chancela oficial por parte destas instituições.
              </p>
            </div>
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

        <div className="lg:col-span-6 rounded-3xl border border-[#DED5C7] bg-[#F8F5EF] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#4B161B]">
            <Globe className="w-4 h-4 text-[#96751E] shrink-0" aria-hidden="true" />
            <span>Uma página institucional para sua Loja</span>
          </div>

          <div className="rounded-2xl border border-[#DED5C7] bg-white overflow-hidden shadow-sm">
            {/* Barra do navegador ilustrativo */}
            <div className="flex items-center gap-3 bg-[#F3EFE8] border-b border-[#E5DDD0] px-3.5 py-2">
              <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C9BEB0]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#C9BEB0]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#C9BEB0]" />
              </div>
              <div className="flex-1 rounded-md bg-white border border-[#E5DDD0] px-3 py-1 text-center text-[11px] font-medium text-[#625B55] truncate">
                conexaomaconica.com.br/guia/lojas/...
              </div>
            </div>

            {/* Cabeçalho bordô com emblema da Loja */}
            <div
              className="relative px-5 py-5 bg-[#5B1722] text-white overflow-hidden"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(45deg, rgba(201,162,39,0.08) 0, rgba(201,162,39,0.08) 1px, transparent 1px, transparent 28px), repeating-linear-gradient(-45deg, rgba(201,162,39,0.08) 0, rgba(201,162,39,0.08) 1px, transparent 1px, transparent 28px)',
              }}
            >
              <div className="relative flex items-center gap-4">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#FAF6EE] border-2 border-[#C9A227] shadow-md flex items-center justify-center shrink-0">
                  <Landmark className="w-7 h-7 sm:w-8 sm:h-8 text-[#96751E]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-serif text-lg sm:text-xl font-bold text-white leading-tight truncate">
                    Nome da Loja Maçônica
                  </p>
                  <p className="text-xs text-[#E8C96D] mt-0.5 font-medium">
                    Oriente • Sua Cidade / UF
                  </p>
                </div>
              </div>
            </div>

            {/* Abas ilustrativas */}
            <div className="grid grid-cols-4 border-b border-[#EDE6DA] bg-white px-3 text-center">
              {['Sobre a Loja', 'Reuniões', 'Galeria', 'Localização'].map((tab, idx) => (
                <span
                  key={tab}
                  className={`py-2 text-[11px] font-semibold truncate ${
                    idx === 0 ? 'text-[#4B161B] border-b-2 border-[#C9A227]' : 'text-[#625B55]'
                  }`}
                >
                  {tab}
                </span>
              ))}
            </div>

            {/* Corpo ilustrativo da página */}
            <div className="p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                <div className="sm:col-span-7 space-y-2">
                  <p className="font-serif text-sm font-bold text-[#4B161B]">Conheça nossa história</p>
                  <div className="space-y-1.5 pt-0.5" aria-hidden="true">
                    <div className="h-2 rounded-full bg-[#E5DDD0] w-full" />
                    <div className="h-2 rounded-full bg-[#E5DDD0] w-11/12" />
                    <div className="h-2 rounded-full bg-[#E5DDD0] w-4/5" />
                  </div>
                </div>
                <div className="sm:col-span-5 rounded-xl border border-[#ECE4D7] bg-[#F8F5EF] p-3 space-y-2">
                  <p className="font-serif text-xs font-bold text-[#4B161B]">Dias e horários de reunião</p>
                  <div className="space-y-1.5" aria-hidden="true">
                    <div className="h-2 rounded-full bg-[#DFD5C6] w-full" />
                    <div className="h-2 rounded-full bg-[#DFD5C6] w-3/4" />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-serif text-sm font-bold text-[#4B161B]">Galeria de fotografias</p>
                <div className="grid grid-cols-4 gap-2" aria-hidden="true">
                  {[0, 1, 2, 3].map((slot) => (
                    <div
                      key={slot}
                      className="h-10 sm:h-11 rounded-lg bg-[#D7C4B0]/70 border border-[#CBB59E] overflow-hidden flex items-end justify-center"
                    >
                      <svg viewBox="0 0 80 32" className="w-full h-7 text-[#8C6D46]/70" fill="currentColor">
                        <path d="M0 32 L22 10 L39 24 L56 8 L80 32 Z" />
                      </svg>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <p className="text-center text-[11px] text-[#625B55]">
            Representação ilustrativa da página institucional da Loja.
          </p>

          <div className="space-y-3 pt-1">
            <h3 className="font-serif text-base font-bold text-[#4B161B]">
              Um espaço digital para valorizar sua Loja:
            </h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
              {LODGE_HIGHLIGHTS.map(({ label, Icon }) => (
                <li key={label} className="flex items-center gap-2.5 text-xs sm:text-sm text-[#4A3E3B]">
                  <Icon className="w-4 h-4 text-[#96751E] shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

