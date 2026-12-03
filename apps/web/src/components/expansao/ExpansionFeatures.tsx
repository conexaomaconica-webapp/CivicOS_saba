'use client';

import React from 'react';
import Link from 'next/link';
import {
  Building2,
  Tag,
  MessageSquareHeart,
  Landmark,
  CalendarDays,
  Handshake,
  ArrowRight,
} from 'lucide-react';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';

const PLATFORM_CAPABILITIES = [
  {
    icon: Building2,
    title: 'Guia de empresas e profissionais',
    description:
      'Busca inteligente por segmento, palavra-chave, cidade e proximidade, conectando quem procura a empresas verificadas.',
  },
  {
    icon: Tag,
    title: 'Benefícios',
    description:
      'Condições exclusivas, convênios e vantagens comerciais cadastradas diretamente pelos anunciantes para a família maçônica.',
  },
  {
    icon: MessageSquareHeart,
    title: 'Mural de Conexões',
    description:
      'Registro de negócios realizados, indicações e visitas entre membros e empresas participantes.',
  },
  {
    icon: Landmark,
    title: 'Lojas Maçônicas',
    description:
      'Diretório de Lojas participantes com informações institucionais e localização para facilitar a integração regional.',
  },
  {
    icon: CalendarDays,
    title: 'Eventos',
    description:
      'Divulgação de encontros empresariais, eventos institucionais e agenda de atividades com confirmação de presença.',
  },
  {
    icon: Handshake,
    title: 'Relacionamentos e oportunidades',
    description:
      'Propósito transversal que resulta da integração entre guia, benefícios, mural, Lojas e eventos em toda a rede.',
  },
];

export function ExpansionFeatures() {
  return (
    <section id="plataforma" className="scroll-mt-20 bg-[#F0EBE2] text-[#301015] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#DED5C7]">
      <div className="mx-auto max-w-6xl space-y-12">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#96751E]">
            A Plataforma
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#4B161B]">
            Tudo o que nos conecta, em um só lugar.
          </h2>
          <p className="text-base text-[#625B55] leading-relaxed">
            Recursos já operacionais na plataforma web e nos aplicativos móveis para aproximar empresas, profissionais e Lojas.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {PLATFORM_CAPABILITIES.map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.title}
                className="rounded-2xl border border-[#DED5C7] bg-white p-6 space-y-3 hover:border-[#C9A227] motion-safe:transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-[#F8F5EF] border border-[#C9A227]/40 text-[#4B161B] flex items-center justify-center">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="font-serif text-xl font-bold text-[#4B161B]">{item.title}</h3>
                <p className="text-sm text-[#625B55] leading-relaxed">{item.description}</p>
              </article>
            );
          })}
        </div>

        <div className="pt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-[#C9A227]/40 bg-[#4B161B] p-6 sm:p-8 text-[#F8F5EF]">
          <div className="space-y-1">
            <h3 className="font-serif text-xl font-bold text-white">
              Conheça o ecossistema em funcionamento
            </h3>
            <p className="text-sm text-[#F8F5EF]/80">
              Acesse o Guia oficial da Conexão Maçônica e veja empresas, benefícios, Lojas e eventos publicados.
            </p>
          </div>
          <Link
            href="/guia"
            onClick={() => trackExpansionEvent('expansion_platform_click', { section: 'plataforma' })}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#C9A227] hover:bg-[#d8b136] px-6 py-3 text-sm font-extrabold text-[#301015] transition-colors shrink-0"
          >
            <span>Explorar a Conexão Maçônica</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}

