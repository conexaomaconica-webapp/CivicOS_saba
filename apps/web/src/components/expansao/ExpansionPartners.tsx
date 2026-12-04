import React from 'react';
import Image from 'next/image';
import {
  EXPANSION_DEMO_PARTNERS,
  type ExpansionPartnerFixture,
} from '@/lib/expansion/expansion-config';
import { DirectoryFoundersMarquee } from '@/components/public/directory/DirectoryFoundersMarquee';
import type { DirectorySponsoredItem } from '@/components/public/directory/DirectorySponsored';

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
          <div className="rounded-2xl border border-[#DED5C7] bg-white px-2 py-4 shadow-xs">
            <DirectoryFoundersMarquee
              items={visiblePartners.map<DirectorySponsoredItem>((partner) => ({
                id: partner.id,
                slug: partner.slug,
                name: partner.name,
                short_description: partner.shortDescription ?? '',
                logo_url: partner.logoUrl ?? null,
                logo_background_color: partner.logoBackgroundColor ?? null,
                cover_url: null,
                category_name: partner.category,
                city: partner.city,
                state: 'BA',
                is_pedra_fundamental: true,
              }))}
            />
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

