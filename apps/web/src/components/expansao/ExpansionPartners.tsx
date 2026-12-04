import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Building2 } from 'lucide-react';
import {
  EXPANSION_DEMO_PARTNERS,
  type ExpansionPartnerFixture,
} from '@/lib/expansion/expansion-config';

export interface ExpansionPartnersProps {
  isDemoEnvironment: boolean;
  partners?: ExpansionPartnerFixture[];
}

export function ExpansionPartners({
  isDemoEnvironment,
  partners = EXPANSION_DEMO_PARTNERS,
}: ExpansionPartnersProps) {
  const visiblePartners = isDemoEnvironment
    ? [...partners].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    : partners.filter((p) => !p.isDemoFixture).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  return (
    <section
      id="parceiros"
      className="scroll-mt-20 bg-[#F0EBE2] text-[#301015] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#DED5C7]"
    >
      <div className="mx-auto max-w-6xl space-y-10">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#96751E]">
              Parceiros Pedra Fundamental
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#4B161B]">
              Toda grande construção começa com uma base sólida.
            </h2>
            <p className="text-base text-[#625B55] leading-relaxed">
              Empresas reconhecidas com o selo institucional Pedra Fundamental que contribuem para edificar a plataforma desde os primeiros passos.
            </p>
          </div>

          <div className="shrink-0 flex items-center gap-4 rounded-2xl border border-[#C9A227]/40 bg-white px-5 py-4 shadow-sm">
            <Image
              src="/selos/selo-pedrafundamental.webp"
              alt="Selo Oficial Pedra Fundamental"
              width={72}
              height={72}
              className="w-16 h-16 object-contain"
            />
            <div className="text-left">
              <span className="text-xs font-bold uppercase tracking-wider text-[#96751E] block">
                Reconhecimento Histórico
              </span>
              <span className="font-serif text-base font-bold text-[#4B161B]">
                Pedra Fundamental
              </span>
            </div>
          </div>
        </div>

        {isDemoEnvironment && visiblePartners.some((p) => p.isDemoFixture) && (
          <div className="rounded-xl border border-dashed border-[#96751E]/60 bg-[#F8F5EF] px-4 py-2.5 text-xs font-semibold text-[#4B161B]">
            Ambiente local/preview: grade demonstrativa preparatória. No EXP-2 serão exibidas exclusivamente marcas elegíveis e autorizadas da base oficial.
          </div>
        )}

        {visiblePartners.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {visiblePartners.map((partner) => (
              <Link
                key={partner.id}
                href={partner.slug === 'guia' ? '/guia' : `/guia/${partner.slug}`}
                className="group rounded-2xl border border-[#DED5C7] bg-white p-5 flex flex-col justify-between space-y-4 hover:border-[#C9A227] motion-safe:transition-colors"
              >
                <div className="h-24 rounded-xl bg-[#F8F5EF] border border-[#DED5C7] flex items-center justify-center p-4 overflow-hidden">
                  {partner.logoUrl ? (
                    <Image
                      src={partner.logoUrl}
                      alt={`Logo de ${partner.name}`}
                      width={120}
                      height={72}
                      className="max-h-16 w-auto object-contain"
                    />
                  ) : (
                    <Building2 className="w-8 h-8 text-[#4B161B]/60 group-hover:text-[#4B161B] transition-colors" aria-hidden="true" />
                  )}
                </div>
                <div className="space-y-1">
                  <h3 className="font-serif text-base font-bold text-[#4B161B] group-hover:text-[#96751E] transition-colors">
                    {partner.name}
                  </h3>
                  <p className="text-xs text-[#625B55]">{partner.category}</p>
                  <p className="text-[11px] font-medium text-[#96751E]">{partner.city}</p>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-[#DED5C7] bg-white p-8 text-center text-sm text-[#625B55]">
            Vitrine institucional em preparação para exibição dos parceiros elegíveis autorizados.
          </div>
        )}
      </div>
    </section>
  );
}

