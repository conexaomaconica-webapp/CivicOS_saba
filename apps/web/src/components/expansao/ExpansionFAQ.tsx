import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { ExpansionRegionConfig } from '@/lib/expansion/expansion-config';

export interface ExpansionFAQProps {
  config: ExpansionRegionConfig;
}

export function ExpansionFAQ({ config }: ExpansionFAQProps) {
  const androidText =
    config.apps.android.status === 'available'
      ? 'Android disponível na Google Play'
      : 'Android em configuração para liberação do link oficial (pacote com.conexaomaconica.app)';
  const iosText =
    config.apps.ios.status === 'available'
      ? 'iOS disponível na App Store'
      : 'iOS em breve (disponibilidade pública em confirmação)';

  const items = [
    {
      q: '1. O que é a Conexão Maçônica?',
      a: 'Uma plataforma digital de relacionamento, divulgação de empresas, profissionais, benefícios e oportunidades para a família maçônica.',
    },
    {
      q: '2. Quem pode utilizar a plataforma?',
      a: 'Empresas, profissionais e membros vinculados à família maçônica, observadas as regras vigentes de acesso e verificação da plataforma.',
    },
    {
      q: '3. A Loja precisa contratar algum plano para ter sua página ou divulgar?',
      a: 'Não. Oferecemos uma parceria institucional em que a Loja possui uma página própria na plataforma sem custo de hospedagem e acesso ao portal da Loja Maçônica para gerenciar história, atividades, galeria de fotos, dia e horário das reuniões. Em contrapartida institucional, contamos com o apoio da Loja na divulgação da Conexão Maçônica entre os irmãos e familiares.',
    },
    {
      q: '4. Como faço para anunciar minha empresa?',
      a: 'Você pode consultar a página oficial de planos quando disponível ou manifestar interesse no formulário acima selecionando a opção de anunciante.',
    },
    {
      q: '5. Como posso representar a Conexão Maçônica na minha cidade?',
      a: 'Preencha o formulário de interesse selecionando a opção de gestor regional; a equipe avaliará seu perfil e entrará em contato.',
    },
    {
      q: '6. Existe exclusividade territorial?',
      a: 'As condições de atuação regional são apresentadas e definidas individualmente conforme o modelo de expansão aprovado, sem promessa prévia de exclusividade.',
    },
    {
      q: '7. A plataforma possui aplicativos para celular?',
      a: `Sim. Além da Plataforma Web, ${androidText} e ${iosText}.`,
    },
    {
      q: '8. Como solicitar uma apresentação para minha Loja?',
      a: 'Utilize o formulário desta página e selecione a opção "Quero apresentar a plataforma em minha Loja" informando sua cidade e preferência de formato.',
    },
  ];

  return (
    <section
      id="faq"
      className="scroll-mt-20 bg-[#F0EBE2] text-[#301015] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#DED5C7]"
    >
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="space-y-2 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#96751E]">
            Perguntas Frequentes
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#4B161B]">
            Dúvidas sobre a plataforma e a expansão
          </h2>
        </div>

        <div className="space-y-3">
          {items.map((item) => (
            <details
              key={item.q}
              className="group rounded-2xl border border-[#DED5C7] bg-white p-5 open:border-[#C9A227] open:shadow-sm transition-colors"
            >
              <summary className="flex items-center justify-between gap-4 cursor-pointer list-none font-serif text-base font-bold text-[#4B161B] marker:hidden">
                <span>{item.q}</span>
                <ChevronDown className="w-4 h-4 text-[#96751E] shrink-0 group-open:rotate-180 motion-safe:transition-transform" aria-hidden="true" />
              </summary>
              <p className="mt-3 pt-3 border-t border-[#F0EBE2] text-sm text-[#625B55] leading-relaxed">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

