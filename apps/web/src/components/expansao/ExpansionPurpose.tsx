import React from 'react';
import { ShieldCheck, Cpu, Briefcase } from 'lucide-react';

const PILLARS = [
  {
    icon: ShieldCheck,
    title: 'Tradição e fraternidade',
    description:
      'Preserva o respeito às Lojas, às Potências e aos laços que unem irmãos, cunhadas e sobrinhos em torno da confiança mútua.',
  },
  {
    icon: Cpu,
    title: 'Tecnologia e inovação',
    description:
      'Infraestrutura digital moderna na Web e em aplicativos móveis para dar visibilidade organizada a quem empreende ou oferece serviços.',
  },
  {
    icon: Briefcase,
    title: 'Empreendedorismo e oportunidades',
    description:
      'Transforma a proximidade fraterna em relacionamento profissional estruturado, indicações qualificadas e fortalecimento empresarial.',
  },
];

export function ExpansionPurpose() {
  return (
    <section id="proposito" className="scroll-mt-20 bg-[#F8F5EF] text-[#301015] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#DED5C7]">
      <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        {/* Coluna editorial esquerda */}
        <div className="lg:col-span-7 space-y-6">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#96751E]">
            Propósito Institucional
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#4B161B] leading-tight">
            Estamos próximos. Precisamos estar conectados.
          </h2>

          <div className="space-y-4 text-base text-[#4A3E3B] leading-relaxed">
            <p>
              A Conexão Maçônica nasceu para transformar laços de fraternidade em oportunidades reais de relacionamento, desenvolvimento profissional, fortalecimento empresarial e geração de negócios.
            </p>
            <p>
              Em muitas cidades, irmãos, cunhadas e sobrinhos atuam em segmentos complementares sem sequer conhecer o trabalho uns dos outros. A plataforma organiza esse ecossistema de forma respeitosa, segura e acessível.
            </p>
            <p>
              Mais do que um catálogo digital, trata-se de uma rede de relacionamentos construída para valorizar empresas e profissionais da família maçônica com transparência e credibilidade.
            </p>
          </div>
        </div>

        {/* Coluna editorial direita — 3 pilares integrados em lista tipográfica */}
        <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-[#DED5C7] pt-8 lg:pt-0 lg:pl-10 space-y-7">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-xl bg-[#4B161B] text-[#C9A227] flex items-center justify-center shrink-0 shadow-sm">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#4B161B]">{pillar.title}</h3>
                  <p className="mt-1 text-sm text-[#625B55] leading-relaxed">{pillar.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

