'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import {
  Play,
  Calendar,
  MapPin,
  Mic,
  Users,
  Radio,
  X,
  ChevronLeft,
  ChevronRight,
  Camera,
} from 'lucide-react';
import {
  EXPANSION_LAUNCH_MEDIA_FIXTURES,
  type ExpansionLaunchMediaItem,
  type ExpansionRegionConfig,
} from '@/lib/expansion/expansion-config';

export interface ExpansionLaunchProps {
  config: ExpansionRegionConfig;
  isDemoEnvironment: boolean;
  mediaItems?: ExpansionLaunchMediaItem[];
}

export function ExpansionLaunch({
  config,
  isDemoEnvironment,
  mediaItems = EXPANSION_LAUNCH_MEDIA_FIXTURES,
}: ExpansionLaunchProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [videoActivated, setVideoActivated] = useState(false);

  const visibleItems = isDemoEnvironment
    ? mediaItems
    : mediaItems.filter((item) => !item.isPlaceholder && Boolean(item.src));

  const closeLightbox = useCallback(() => setLightboxIndex(null), []);

  const showPrev = useCallback(() => {
    setLightboxIndex((prev) => {
      if (prev === null || visibleItems.length === 0) return null;
      return (prev - 1 + visibleItems.length) % visibleItems.length;
    });
  }, [visibleItems.length]);

  const showNext = useCallback(() => {
    setLightboxIndex((prev) => {
      if (prev === null || visibleItems.length === 0) return null;
      return (prev + 1) % visibleItems.length;
    });
  }, [visibleItems.length]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') showPrev();
      if (e.key === 'ArrowRight') showNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, closeLightbox, showPrev, showNext]);

  const activeItem = lightboxIndex !== null ? visibleItems[lightboxIndex] ?? null : null;

  return (
    <section
      id="lancamento"
      className="scroll-mt-20 bg-[#301015] text-[#F8F5EF] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#C9A227]/25"
    >
      <div className="mx-auto max-w-6xl space-y-12">
        <div className="max-w-3xl space-y-4">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#C9A227]">
            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{config.launchDateLabel}</span>
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-white leading-tight">
            Um propósito que se tornou realidade.
          </h2>
          <p className="text-base text-[#F8F5EF]/80 leading-relaxed">
            O lançamento oficial aconteceu em 24 de novembro de 2026 no{' '}
            <strong className="text-white">{config.launchLocation}</strong>, reunindo irmãos, palestrantes, empresários e convidados para a apresentação da plataforma.
          </p>
        </div>

        {/* Bloco principal: Vídeo + Destaques do evento */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 rounded-3xl overflow-hidden border border-[#C9A227]/30 bg-[#1f0509] flex flex-col justify-between">
            {config.heroVideoUrl ? (
              videoActivated ? (
                <div className="w-full flex items-center justify-center bg-[#120306]">
                  <video
                    src={config.heroVideoUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full max-h-[540px] object-contain bg-black"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setVideoActivated(true)}
                  className="relative w-full aspect-video flex flex-col items-center justify-center gap-3 bg-[#1f0509] hover:bg-[#2a080e] transition-colors cursor-pointer group"
                >
                  <span className="w-16 h-16 rounded-full bg-[#C9A227] text-[#301015] flex items-center justify-center shadow-xl group-hover:scale-105 transition-transform">
                    <Play className="w-7 h-7 ml-0.5" />
                  </span>
                  <span className="text-sm font-bold text-white">Assistir vídeo oficial do lançamento</span>
                </button>
              )
            ) : (
              <div className="w-full aspect-video p-6 sm:p-10 flex flex-col items-center justify-center text-center space-y-3 bg-gradient-to-br from-[#2b060d] to-[#1a0408]">
                <div className="w-14 h-14 rounded-full border border-[#C9A227]/45 bg-[#301015] text-[#C9A227] flex items-center justify-center">
                  <Play className="w-6 h-6 ml-0.5" aria-hidden="true" />
                </div>
                <p className="font-serif text-lg font-bold text-white">
                  Vídeo oficial do lançamento (Feira de Santana — BA)
                </p>
                {isDemoEnvironment && (
                  <span className="rounded-full border border-[#C9A227]/50 bg-[#C9A227]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#C9A227]">
                    Placeholder local/preview — aguardando vídeo real editado
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 grid grid-cols-1 gap-4">
            <div className="rounded-2xl border border-white/10 bg-[#4B161B]/60 p-5 flex items-start gap-3.5">
              <MapPin className="w-5 h-5 text-[#C9A227] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-serif text-base font-bold text-white">Apresentação oficial</h3>
                <p className="text-xs text-[#F8F5EF]/80 mt-1 leading-relaxed">
                  {config.launchLocation} · Feira de Santana, Bahia.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#4B161B]/60 p-5 flex items-start gap-3.5">
              <Mic className="w-5 h-5 text-[#C9A227] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-serif text-base font-bold text-white">Palestrantes convidados</h3>
                <p className="text-xs text-[#F8F5EF]/80 mt-1 leading-relaxed">
                  Dr. Alfredo Morais e Dr. Luccas Almeida, abordando liderança, associativismo e conexões empresariais.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#4B161B]/60 p-5 flex items-start gap-3.5">
              <Users className="w-5 h-5 text-[#C9A227] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-serif text-base font-bold text-white">Parceiros e convidados</h3>
                <p className="text-xs text-[#F8F5EF]/80 mt-1 leading-relaxed">
                  Presença de Veneráveis Mestres, irmãos, empresários e representantes da família maçônica.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#4B161B]/60 p-5 flex items-start gap-3.5">
              <Radio className="w-5 h-5 text-[#C9A227] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-serif text-base font-bold text-white">Imprensa & Rádio Nordeste FM</h3>
                <p className="text-xs text-[#F8F5EF]/80 mt-1 leading-relaxed">
                  Espaço reservado para entrevistas e matérias autorizadas sobre o lançamento da plataforma.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Galeria com Lightbox */}
        {visibleItems.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-serif text-xl font-bold text-white">
                Registros do lançamento
              </h3>
              {isDemoEnvironment && (
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#C9A227]">
                  Galeria preparatória (ambiente local/preview)
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {visibleItems.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  className="group text-left rounded-2xl overflow-hidden border border-[#C9A227]/25 bg-[#1f0509] hover:border-[#C9A227] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
                >
                  <div className="relative aspect-[4/3] w-full bg-[#24070d] flex items-center justify-center overflow-hidden">
                    {item.src ? (
                      <Image
                        src={item.src}
                        alt={item.title}
                        fill
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                        className="object-cover group-hover:scale-105 motion-safe:transition-transform duration-300"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 p-4 text-center text-stone-400">
                        <Camera className="w-6 h-6 text-[#C9A227]/70" aria-hidden="true" />
                        <span className="text-[11px]">Espaço reservado para foto real</span>
                      </div>
                    )}
                    {item.isPlaceholder && (
                      <span className="absolute top-2 left-2 rounded-full bg-[#301015]/90 border border-[#C9A227]/40 px-2.5 py-0.5 text-[10px] font-bold text-[#C9A227]">
                        Demonstração
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1">
                    <p className="text-xs font-bold text-white line-clamp-1">{item.title}</p>
                    <p className="text-[11px] text-stone-300 line-clamp-2">{item.caption}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Lightbox acessível */}
      {activeItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.title}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={closeLightbox}
        >
          <div
            className="relative w-full max-w-3xl rounded-3xl border border-[#C9A227]/40 bg-[#1f0509] p-4 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <h4 className="font-serif text-lg font-bold text-white">{activeItem.title}</h4>
              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Fechar visualização"
                className="w-9 h-9 rounded-full border border-white/20 text-white hover:border-[#C9A227] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-[#140306] flex items-center justify-center">
              {activeItem.src ? (
                <Image
                  src={activeItem.src}
                  alt={activeItem.title}
                  fill
                  sizes="(max-width: 768px) 100vw, 768px"
                  className="object-contain"
                />
              ) : (
                <div className="text-center p-6 space-y-2 text-stone-300">
                  <Camera className="w-8 h-8 text-[#C9A227] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-white">{activeItem.title}</p>
                  <p className="text-xs text-stone-400">{activeItem.caption}</p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={showPrev}
                aria-label="Foto anterior"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2 text-xs font-bold text-white hover:border-[#C9A227] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Anterior</span>
              </button>
              <p className="text-xs text-stone-300 text-center hidden sm:block">{activeItem.caption}</p>
              <button
                type="button"
                onClick={showNext}
                aria-label="Próxima foto"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2 text-xs font-bold text-white hover:border-[#C9A227] cursor-pointer"
              >
                <span>Próxima</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

