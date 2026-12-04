import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Bell,
  Building2,
  CalendarDays,
  Compass,
  Gift,
  Landmark,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  APP_CONFIRMED_FEATURES,
  APP_OFFICIAL_LINKS,
} from '@/lib/apps/app-download-config';
import { AppCanonicalQrCode, AppDownloadActionsClient } from './AppDownloadActionsClient';
import { DirectoryFooter } from '@/components/public/directory/DirectoryFooter';

const FEATURE_ICONS = {
  guide: Building2,
  benefits: Gift,
  lodges: Landmark,
  events: CalendarDays,
  connections: Users,
  notifications: Bell,
} as const;

export function AppDownloadView({ canonicalUrl }: { canonicalUrl: string }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8F5EF] text-[#301015] overflow-x-hidden">
      {/* Cabeçalho institucional simples */}
      <header className="sticky top-0 z-30 border-b border-[#C9A227]/25 bg-[#301015]/95 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 shrink-0">
            <Image
              src="/logoconexao_red_vert.png"
              alt="Conexão Maçônica"
              width={160}
              height={36}
              className="h-9 w-auto object-contain"
              priority
            />
          </Link>

          <div className="flex items-center gap-3">
            <Link
              href={APP_OFFICIAL_LINKS.webGuidePath}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#C9A227]/50 px-4 py-2 text-xs font-bold text-[#F8F5EF] hover:bg-white/10 transition-colors"
            >
              <Compass className="w-3.5 h-3.5 text-[#C9A227]" aria-hidden="true" />
              <span>Abrir Guia Web</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 1. Hero principal — Bordô institucional + dourado */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#301015] via-[#4B161B] to-[#5D1523] text-[#F8F5EF] px-4 sm:px-6 py-14 sm:py-20 border-b border-[#C9A227]/30">
          <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#C9A227]/40 bg-[#301015]/70 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#C9A227]">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Aplicativo Oficial · Android e iOS</span>
              </p>

              <h1 className="font-serif text-3xl sm:text-5xl font-bold text-white leading-tight">
                Grandes conexões na palma da sua mão.
              </h1>

              <p className="text-base sm:text-lg text-[#F0EBE2]/90 max-w-2xl mx-auto lg:mx-0 leading-relaxed">
                Encontre empresas, conheça profissionais, descubra benefícios e fortaleça suas conexões com a família maçônica, onde estiver.
              </p>

              <p className="text-xs sm:text-sm font-bold uppercase tracking-[0.18em] text-[#C9A227]">
                Tradição que une! Conexão que fortalece!
              </p>

              <AppDownloadActionsClient canonicalUrl={canonicalUrl} />
            </div>

            {/* Mockup de smartphone com módulos reais do aplicativo */}
            <div className="lg:col-span-5 flex justify-center">
              <div className="w-full max-w-[300px] rounded-[2.4rem] border-4 border-[#C9A227]/60 bg-[#1c070b] p-3 shadow-2xl">
                <div className="rounded-[1.9rem] bg-[#F8F5EF] text-[#301015] overflow-hidden border border-[#DED5C7]">
                  <div className="bg-[#4B161B] text-[#F8F5EF] px-4 py-4 flex items-center gap-3">
                    <Image
                      src="/icone.png"
                      alt="Ícone Conexão Maçônica"
                      width={36}
                      height={36}
                      className="w-9 h-9 rounded-xl object-contain bg-[#301015] p-1"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">Conexão Maçônica</p>
                      <p className="text-[10px] text-[#C9A227]">Guia, Lojas, Eventos e Benefícios</p>
                    </div>
                  </div>

                  <div className="p-4 space-y-2.5">
                    {APP_CONFIRMED_FEATURES.map((feat) => {
                      const Icon = FEATURE_ICONS[feat.key];
                      return (
                        <div
                          key={feat.key}
                          className="flex items-center gap-2.5 rounded-xl border border-[#DED5C7] bg-white px-3 py-2"
                        >
                          <span className="w-7 h-7 rounded-lg bg-[#F8F5EF] text-[#5D1523] flex items-center justify-center shrink-0">
                            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                          <span className="text-[11px] font-bold text-[#4B161B] truncate">
                            {feat.title}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Funcionalidades — Fundo claro #F8F5EF */}
        <section className="px-4 sm:px-6 py-16 sm:py-20 bg-[#F8F5EF] border-b border-[#DED5C7]">
          <div className="mx-auto max-w-6xl space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#96751E]">
                Recursos do aplicativo
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#4B161B]">
                Tudo o que você precisa em um só lugar.
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {APP_CONFIRMED_FEATURES.map((feat) => {
                const Icon = FEATURE_ICONS[feat.key];
                return (
                  <article
                    key={feat.key}
                    className="rounded-2xl border border-[#DED5C7] bg-white p-6 space-y-3 shadow-xs"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#F8F5EF] border border-[#C9A227]/35 text-[#5D1523] flex items-center justify-center">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h3 className="font-serif text-lg font-bold text-[#4B161B]">{feat.title}</h3>
                    <p className="text-sm text-[#625B55] leading-relaxed">{feat.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3. QR Code e compartilhamento — Fundo bege #F0EBE2 */}
        <section className="px-4 sm:px-6 py-14 sm:py-16 bg-[#F0EBE2] border-b border-[#DED5C7]">
          <div className="mx-auto max-w-4xl rounded-3xl border border-[#DED5C7] bg-white p-6 sm:p-10 shadow-sm flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="space-y-3 text-center md:text-left">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#96751E]">
                <QrCode className="w-4 h-4" aria-hidden="true" />
                <span>Acesso rápido pelo celular</span>
              </p>
              <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#4B161B]">
                Escaneie para baixar no seu celular
              </h2>
              <p className="text-sm text-[#625B55] max-w-lg leading-relaxed">
                Aponte a câmera do seu smartphone para o QR Code ao lado ou compartilhe o endereço único{' '}
                <strong className="text-[#4B161B]">conexaomaconica.com.br/app</strong> em grupos, eventos e materiais impressos.
              </p>
            </div>

            <div className="shrink-0">
              <AppCanonicalQrCode canonicalUrl={canonicalUrl} />
            </div>
          </div>
        </section>

        {/* 4. Chamada final — Bordô institucional */}
        <section className="px-4 sm:px-6 py-16 sm:py-20 bg-gradient-to-b from-[#4B161B] to-[#301015] text-[#F8F5EF]">
          <div className="mx-auto max-w-4xl text-center space-y-6">
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-white">
              Sua próxima conexão começa aqui.
            </h2>
            <p className="text-base text-[#F0EBE2]/85 max-w-xl mx-auto">
              Baixe o aplicativo Conexão Maçônica e descubra novas oportunidades.
            </p>
            <div className="flex justify-center">
              <AppDownloadActionsClient canonicalUrl={canonicalUrl} />
            </div>
          </div>
        </section>
      </main>

      <div className="bg-[#301015] [&>footer]:!mt-0">
        <DirectoryFooter />
      </div>
    </div>
  );
}

