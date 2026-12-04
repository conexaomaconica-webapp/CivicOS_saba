'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import {
  EXPANSION_PLANS_PREVIEW,
  type ExpansionPlanPreview,
} from '@/lib/expansion/expansion-config';
import { formatCentsToReais } from '@/lib/billing/plans-service';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';
import { dispatchSelectExpansionInterest } from './expansion-interest-events';

export interface ExpansionPlansProps {
  advertiseEnabled: boolean;
  plans?: ExpansionPlanPreview[];
  onRequestInfoCta?: () => void;
}

export function ExpansionPlans({
  advertiseEnabled,
  plans = EXPANSION_PLANS_PREVIEW,
  onRequestInfoCta,
}: ExpansionPlansProps) {
  return (
    <section
      id="planos"
      className="scroll-mt-20 bg-[#F8F5EF] text-[#301015] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#DED5C7]"
    >
      <div className="mx-auto max-w-6xl space-y-12">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#96751E]">
            Planos Anuais
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#4B161B]">
            Dê mais visibilidade ao seu negócio.
          </h2>
          <p className="text-base text-[#625B55] leading-relaxed">
            Modalidades anuais pensadas para empresas e profissionais da família maçônica, conforme condições vigentes na plataforma.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch lg:pt-4">
          {plans.map((plan) => {
            const isHighlighted = Boolean(plan.highlighted);
            // Mobile: Acácia primeiro. Desktop: Compasso (1) | Acácia no centro (2) | Esquadro (3).
            const placement = isHighlighted
              ? 'order-1 lg:order-2 lg:-translate-y-2'
              : plan.tier === 'prata'
                ? 'order-2 lg:order-1'
                : 'order-3 lg:order-3';

            return (
              <article
                key={plan.tier}
                className={`rounded-3xl border p-6 sm:p-7 flex flex-col justify-between space-y-6 ${placement} ${
                  isHighlighted
                    ? 'border-[#C9A227] bg-[#4B161B] text-[#F8F5EF] shadow-xl'
                    : 'border-[#DED5C7] bg-white text-[#625B55]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <Image
                      src={plan.sealSrc}
                      alt={plan.sealAlt}
                      width={88}
                      height={88}
                      className={isHighlighted ? 'w-20 h-20 object-contain' : 'w-16 h-16 object-contain'}
                    />
                    {isHighlighted && (
                      <span className="rounded-full bg-[#C9A227] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#301015]">
                        Destaque
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className={`font-serif text-2xl font-bold ${isHighlighted ? 'text-white' : 'text-[#4B161B]'}`}>
                      {plan.name}
                    </h3>
                    <p className={`mt-1.5 text-sm leading-relaxed ${isHighlighted ? 'text-[#F8F5EF]/85' : 'text-[#625B55]'}`}>
                      {plan.tagline}
                    </p>
                  </div>

                  {typeof plan.annualPriceCents === 'number' && plan.annualPriceCents > 0 && (
                    <div className={`rounded-2xl border p-4 space-y-1 ${isHighlighted ? 'border-[#C9A227]/40 bg-[#301015]/60' : 'border-[#DED5C7] bg-[#F8F5EF]'}`}>
                      <p className={`text-[11px] font-bold uppercase tracking-wider ${isHighlighted ? 'text-[#C9A227]' : 'text-[#96751E]'}`}>
                        À vista no PIX
                      </p>
                      <p className={`font-serif text-2xl font-bold ${isHighlighted ? 'text-white' : 'text-[#4B161B]'}`}>
                        {formatCentsToReais(plan.pixPriceCents ?? plan.annualPriceCents)}
                        <span className={`text-xs font-sans font-medium ml-1 ${isHighlighted ? 'text-[#F8F5EF]/75' : 'text-[#625B55]'}`}>
                          /ano
                        </span>
                      </p>
                      {typeof plan.installmentsMax === 'number' && plan.installmentsMax > 1 && typeof plan.installmentValueCents === 'number' && (
                        <p className={`text-xs ${isHighlighted ? 'text-[#F8F5EF]/85' : 'text-[#625B55]'}`}>
                          ou até <strong>{plan.installmentsMax}x</strong> de{' '}
                          <strong>{formatCentsToReais(plan.installmentValueCents)}</strong> no cartão
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className={`pt-4 border-t text-xs flex items-center gap-2 ${isHighlighted ? 'border-white/20 text-[#C9A227]' : 'border-[#DED5C7] text-[#4B161B]'}`}>
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="font-semibold">{plan.summary}</span>
                </div>
              </article>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border border-[#DED5C7] bg-white p-6">
          <p className="text-sm text-[#625B55]">
            Os valores e condições detalhadas são consultados diretamente na página oficial de planos.
          </p>
          {advertiseEnabled ? (
            <Link
              href="/anunciar"
              onClick={() => trackExpansionEvent('expansion_plans_click', { destination: '/anunciar' })}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#4B161B] hover:bg-[#301015] px-6 py-3 text-sm font-bold text-white transition-colors shrink-0"
            >
              <span>Conheça os planos e valores</span>
              <ArrowRight className="w-4 h-4 text-[#C9A227]" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                trackExpansionEvent('expansion_plans_click', { destination: 'form_info_fallback' });
                if (onRequestInfoCta) {
                  onRequestInfoCta();
                } else {
                  dispatchSelectExpansionInterest('info');
                }
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#4B161B] hover:bg-[#301015] px-6 py-3 text-sm font-bold text-white transition-colors shrink-0 cursor-pointer"
            >
              <span>Solicitar informações sobre planos</span>
              <ArrowRight className="w-4 h-4 text-[#C9A227]" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

