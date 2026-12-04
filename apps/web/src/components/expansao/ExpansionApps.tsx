'use client';

import React from 'react';
import Link from 'next/link';
import { Monitor, Smartphone, QrCode, ExternalLink, Clock } from 'lucide-react';
import type { AppChannelConfig, ExpansionRegionConfig } from '@/lib/expansion/expansion-config';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';

export interface ExpansionAppsProps {
  config: ExpansionRegionConfig;
  isDemoEnvironment: boolean;
}

function renderChannelAction(
  channel: AppChannelConfig,
  isDemoEnvironment: boolean,
  onTrack: () => void,
) {
  if (channel.status === 'hidden') return null;

  if (channel.status === 'available' && channel.url) {
    const isExternal = channel.url.startsWith('http');
    if (isExternal) {
      return (
        <a
          href={channel.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onTrack}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#4B161B] hover:bg-[#301015] px-5 py-2.5 text-xs font-bold text-white transition-colors"
        >
          <span>Acessar {channel.label}</span>
          <ExternalLink className="w-3.5 h-3.5 text-[#C9A227]" />
        </a>
      );
    }
    return (
      <Link
        href={channel.url}
        onClick={onTrack}
        className="inline-flex items-center justify-center gap-2 rounded-full bg-[#4B161B] hover:bg-[#301015] px-5 py-2.5 text-xs font-bold text-white transition-colors"
      >
        <span>Acessar plataforma</span>
        <ExternalLink className="w-3.5 h-3.5 text-[#C9A227]" />
      </Link>
    );
  }

  return (
    <div className="space-y-1.5">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C9A227]/50 bg-[#F0EBE2] px-3.5 py-1.5 text-xs font-bold text-[#4B161B]">
        <Clock className="w-3.5 h-3.5 text-[#96751E]" aria-hidden="true" />
        <span>{channel.status === 'unavailable' ? 'Indisponível no momento' : 'Em breve'}</span>
      </span>
      <p className="text-[11px] text-[#625B55] leading-relaxed">
        {channel.fallbackMessage}
        {isDemoEnvironment && channel.packageId ? ` (ID: ${channel.packageId})` : ''}
      </p>
    </div>
  );
}

export function ExpansionApps({ config, isDemoEnvironment }: ExpansionAppsProps) {
  const { web, android, ios } = config.apps;

  return (
    <section
      id="aplicativos"
      className="scroll-mt-20 bg-[#F8F5EF] text-[#301015] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#DED5C7]"
    >
      <div className="mx-auto max-w-6xl space-y-12">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#96751E]">
            Acesso Multidispositivo
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#4B161B]">
            A Conexão Maçônica na palma da sua mão.
          </h2>
          <p className="text-base text-[#625B55] leading-relaxed">
            Experiência integrada entre navegador desktop, navegador móvel e aplicativos para acompanhar empresas, benefícios, Lojas e eventos.
          </p>
        </div>

        {/* Mockups reais em molduras arquitetônicas */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {/* Desktop / Web */}
          <article className="rounded-3xl border border-[#DED5C7] bg-white p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#DED5C7] bg-[#301015] p-4 text-[#F8F5EF] space-y-2">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#C9A227]/60" />
                  <span className="w-2 h-2 rounded-full bg-white/30" />
                  <span className="w-2 h-2 rounded-full bg-white/30" />
                  <span className="ml-2 text-[10px] text-white/60 truncate">conexaomaconica.com.br/guia</span>
                </div>
                <div className="h-24 rounded-xl bg-[#4B161B] border border-[#C9A227]/25 flex items-center justify-center gap-2 text-xs font-semibold text-[#C9A227]">
                  <Monitor className="w-5 h-5" aria-hidden="true" />
                  <span>Guia Empresarial & Lojas (Web)</span>
                </div>
              </div>
              <div>
                <h3 className="font-serif text-xl font-bold text-[#4B161B]">{web.label}</h3>
                <p className="text-sm text-[#625B55] mt-1">{web.fallbackMessage}</p>
              </div>
            </div>
            <div>
              {renderChannelAction(web, isDemoEnvironment, () =>
                trackExpansionEvent('expansion_platform_click', { section: 'aplicativos' }),
              )}
            </div>
          </article>

          {/* Android */}
          <article className="rounded-3xl border border-[#DED5C7] bg-white p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#DED5C7] bg-[#F0EBE2] p-4 flex items-center justify-between gap-4">
                <div className="w-20 h-32 rounded-2xl border-2 border-[#301015] bg-[#4B161B] flex flex-col items-center justify-center p-2 text-center text-[#F8F5EF] shrink-0">
                  <Smartphone className="w-5 h-5 text-[#C9A227] mb-1" aria-hidden="true" />
                  <span className="text-[10px] font-bold leading-tight">App Android</span>
                </div>
                <div className="flex-1 space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#96751E] block">
                    Google Play
                  </span>
                  <p className="text-xs text-[#4A3E3B] leading-relaxed">
                    Acesso rápido pelo celular Android para membros e empresas.
                  </p>
                  {android.qrTarget ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B161B]">
                      <QrCode className="w-3.5 h-3.5 text-[#96751E]" aria-hidden="true" />
                      <span>QR Code configurado</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#625B55]">
                      <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>QR Code aguardando URL oficial</span>
                    </span>
                  )}
                </div>
              </div>
              <div>
                <h3 className="font-serif text-xl font-bold text-[#4B161B]">{android.label}</h3>
              </div>
            </div>
            <div>
              {renderChannelAction(android, isDemoEnvironment, () =>
                trackExpansionEvent('expansion_android_click'),
              )}
            </div>
          </article>

          {/* iOS */}
          <article className="rounded-3xl border border-[#DED5C7] bg-white p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#DED5C7] bg-[#F0EBE2] p-4 flex items-center justify-between gap-4">
                <div className="w-20 h-32 rounded-2xl border-2 border-[#301015] bg-[#301015] flex flex-col items-center justify-center p-2 text-center text-[#F8F5EF] shrink-0">
                  <Smartphone className="w-5 h-5 text-[#C9A227] mb-1" aria-hidden="true" />
                  <span className="text-[10px] font-bold leading-tight">App iPhone</span>
                </div>
                <div className="flex-1 space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#96751E] block">
                    App Store
                  </span>
                  <p className="text-xs text-[#4A3E3B] leading-relaxed">
                    Versão dedicada para iPhone respeitando as diretrizes da Apple.
                  </p>
                  {ios.qrTarget ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B161B]">
                      <QrCode className="w-3.5 h-3.5 text-[#96751E]" aria-hidden="true" />
                      <span>QR Code configurado</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#625B55]">
                      <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>QR Code aguardando publicação</span>
                    </span>
                  )}
                </div>
              </div>
              <div>
                <h3 className="font-serif text-xl font-bold text-[#4B161B]">{ios.label}</h3>
              </div>
            </div>
            <div>
              {renderChannelAction(ios, isDemoEnvironment, () =>
                trackExpansionEvent('expansion_ios_click'),
              )}
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

