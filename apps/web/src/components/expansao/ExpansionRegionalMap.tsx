'use client';

import React, { useEffect, useRef } from 'react';
import { ArrowRight, Compass, CheckCircle2, Info } from 'lucide-react';
import { BAHIA_IBGE_PATH, BAHIA_IBGE_VIEWBOX } from '@/lib/expansion/bahia-ibge-geometry';
import type { ExpansionRegionConfig } from '@/lib/expansion/expansion-config';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';
import { dispatchSelectExpansionInterest } from './expansion-interest-events';

const DESIRED_PROFILE = [
  'Ser irmão maçom regular.',
  'Perfil empreendedor e boa capacidade de relacionamento.',
  'Conhecer a realidade maçônica e empresarial da cidade ou região.',
  'Interesse em desenvolver parcerias locais com organização e comprometimento.',
];

const RESPONSIBILITIES = [
  'Representar institucionalmente a Conexão Maçônica na região.',
  'Apresentar a plataforma às Lojas e lideranças locais.',
  'Prospectar empresas e profissionais da família maçônica.',
  'Apoiar parcerias locais, ações de divulgação e relacionamento contínuo com a equipe central.',
];

const OPPORTUNITIES = [
  'Participar do crescimento estruturado de uma plataforma digital.',
  'Ampliar relacionamentos empresariais e institucionais na região.',
  'Possibilidade de atuação comercial regional conforme modelo aprovado e apresentado individualmente.',
];

export interface ExpansionRegionalMapProps {
  config: ExpansionRegionConfig;
  onSelectManager?: () => void;
  onSelectInfo?: () => void;
}

export function ExpansionRegionalMap({
  config,
  onSelectManager,
  onSelectInfo,
}: ExpansionRegionalMapProps) {
  const { originCoords, conceptualPoles } = config;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isMapVideo = Boolean(
    config.conceptualMapImageUrl && /\.(mp4|webm|mov)(\?|$)/i.test(config.conceptualMapImageUrl),
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isMapVideo) return;
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', 'true');
    void video.play()?.catch(() => {});
  }, [isMapVideo, config.conceptualMapImageUrl]);

  return (
    <section
      id="expansao"
      className="scroll-mt-20 bg-gradient-to-b from-[#4B161B] via-[#3A1116] to-[#301015] text-[#F8F5EF] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#C9A227]/30"
    >
      <div className="mx-auto max-w-6xl space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Mapa vetorial oficial IBGE da Bahia */}
          <div className="lg:col-span-5 rounded-3xl border border-[#C9A227]/35 bg-[#24090D] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#C9A227]">
                Mapa Conceitual · Expansão
              </span>
              <span className="text-[11px] text-[#F8F5EF]/70">Polo de origem: {config.originCity}</span>
            </div>

            <div
              className={`w-full mx-auto relative flex items-center justify-center ${config.conceptualMapImageUrl ? 'max-w-[440px] min-h-[220px]' : 'aspect-square max-w-[360px]'
                }`}
            >
              {config.conceptualMapImageUrl ? (
                isMapVideo ? (
                  <video
                    ref={videoRef}
                    src={config.conceptualMapImageUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    controls
                    preload="auto"
                    className="w-full max-h-[420px] object-contain rounded-2xl bg-[#120306]"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={config.conceptualMapImageUrl}
                    alt={`Mapa conceitual da expansão regional — ${config.stateName}`}
                    className="w-full max-h-[420px] object-contain rounded-2xl"
                  />
                )
              ) : (
                <svg
                  viewBox={BAHIA_IBGE_VIEWBOX}
                  role="img"
                  aria-label="Mapa vetorial do Estado da Bahia com origem conceitual em Feira de Santana"
                  className="w-full h-full overflow-visible"
                >
                  <g transform="scale(0.0001,-0.0001)">
                    <path
                      d={BAHIA_IBGE_PATH}
                      fill="#4B161B"
                      stroke="#C9A227"
                      strokeWidth={450}
                      strokeLinejoin="round"
                    />
                  </g>

                  {/* Linhas conceituais de expansão a partir de Feira de Santana */}
                  {conceptualPoles.map((pole) => (
                    <g key={pole.id}>
                      <line
                        x1={originCoords.x}
                        y1={originCoords.y}
                        x2={pole.x}
                        y2={pole.y}
                        stroke="#C9A227"
                        strokeOpacity={0.55}
                        strokeWidth={0.045}
                        strokeDasharray="0.14 0.14"
                        className="motion-safe:animate-pulse"
                      />
                      <circle
                        cx={pole.x}
                        cy={pole.y}
                        r={0.14}
                        fill="#F8F5EF"
                        fillOpacity={0.85}
                        stroke="#C9A227"
                        strokeWidth={0.04}
                      />
                    </g>
                  ))}

                  {/* Ponto de origem: Feira de Santana */}
                  <circle
                    cx={originCoords.x}
                    cy={originCoords.y}
                    r={0.34}
                    fill="#C9A227"
                    fillOpacity={0.28}
                    className="motion-safe:animate-ping"
                  />
                  <circle
                    cx={originCoords.x}
                    cy={originCoords.y}
                    r={0.21}
                    fill="#C9A227"
                    stroke="#301015"
                    strokeWidth={0.05}
                  />
                </svg>
              )}
            </div>

            <div className="rounded-xl border border-white/10 bg-[#301015]/80 p-3 flex items-start gap-2 text-[11px] text-[#F8F5EF]/75 leading-relaxed">
              <Info className="w-4 h-4 text-[#C9A227] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Ilustração conceitual da proposta de expansão a partir de Feira de Santana (BA) para novas regiões. Não representa cidades já atendidas nem representantes confirmados.
              </span>
            </div>
          </div>

          {/* Narrativa estratégica */}
          <div className="lg:col-span-7 space-y-6">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#C9A227]">
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>PROJETO DE EXPANSÃO REGIONAL</span>
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-white leading-tight">
              Uma conexão que começa na Bahia e não tem fronteiras.
            </h2>
            <p className="text-lg font-serif font-semibold text-[#C9A227]">
              Ser Representante na região da Conexão Maçônica.
            </p>
            <p className="text-sm sm:text-base text-[#F8F5EF]/85 leading-relaxed">
              Estamos estruturando a rede de representação regional em cidades estratégicas de todo o Brasil, partindo da nossa origem na Bahia. As condições de atuação são apresentadas individualmente pela equipe central, sem modelo de franquia, sem promessas financeiras e sem exclusividade territorial automática.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  trackExpansionEvent('expansion_manager_cta_click', { origin: 'expansion_section' });
                  if (onSelectManager) {
                    onSelectManager();
                  } else {
                    dispatchSelectExpansionInterest('manager');
                  }
                }}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#C9A227] hover:bg-[#d8b136] px-6 py-3.5 text-sm font-extrabold text-[#301015] transition-colors cursor-pointer"
              >
                <span>Quero representar minha região</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (onSelectInfo) {
                    onSelectInfo();
                  } else {
                    dispatchSelectExpansionInterest('info');
                  }
                }}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#C9A227]/60 bg-[#301015]/60 hover:bg-[#301015] px-6 py-3.5 text-sm font-bold text-[#F8F5EF] transition-colors cursor-pointer"
              >
                <span>Quero saber mais sobre a parceria</span>
              </button>
            </div>
          </div>
        </div>

        {/* 3 colunas editoriais: Perfil, Atribuições, Oportunidades */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-[#C9A227]/20">
          <div className="rounded-2xl border border-white/10 bg-[#301015]/70 p-6 space-y-3">
            <h3 className="font-serif text-lg font-bold text-[#C9A227]">Perfil desejado</h3>
            <ul className="space-y-2.5 text-xs sm:text-sm text-[#F8F5EF]/85">
              {DESIRED_PROFILE.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#C9A227] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#301015]/70 p-6 space-y-3">
            <h3 className="font-serif text-lg font-bold text-[#C9A227]">Atribuições</h3>
            <ul className="space-y-2.5 text-xs sm:text-sm text-[#F8F5EF]/85">
              {RESPONSIBILITIES.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#C9A227] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#301015]/70 p-6 space-y-3">
            <h3 className="font-serif text-lg font-bold text-[#C9A227]">Oportunidades</h3>
            <ul className="space-y-2.5 text-xs sm:text-sm text-[#F8F5EF]/85">
              {OPPORTUNITIES.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#C9A227] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

