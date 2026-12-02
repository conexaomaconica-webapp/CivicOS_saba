'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Check, ArrowRight, Loader2 } from 'lucide-react';
import { saveStepDataAction } from '@/lib/onboarding/onboarding-server-state';
import { CommercialPlan, CANONICAL_PLANS, formatCentsToReais } from '@/lib/billing/plans-service';
import { ADVERTISE_CAMPAIGN_COOKIE_NAME, ADVERTISE_PLAN_COOKIE_NAME } from '@/lib/billing/advertise-landing';
import type { PublicCampaignOffer } from '@/lib/commercial/campaign-availability-service';

const SEAL_BY_TIER: Record<'bronze' | 'prata' | 'ouro', { src: string; alt: string }> = {
  bronze: { src: '/selos/plano-esquadro.webp', alt: 'Selo Oficial Plano Esquadro' },
  prata: { src: '/selos/plano-compasso.webp', alt: 'Selo Oficial Plano Compasso' },
  ouro: { src: '/selos/plano-acacia.webp', alt: 'Selo Oficial Plano Acácia' },
};

export interface PlanSelectionFormProps {
  businessId: string;
  plans: CommercialPlan[];
  initialPlanTier?: 'bronze' | 'prata' | 'ouro';
  publicCampaigns?: PublicCampaignOffer[];
  initialCampaignId?: string | null;
}

export default function PlanSelectionForm({
  businessId,
  plans,
  initialPlanTier = 'ouro',
  publicCampaigns = [],
  initialCampaignId = null,
}: PlanSelectionFormProps) {
  const router = useRouter();

  const [selectedPlanTier, setSelectedPlanTier] = useState<string>(initialPlanTier);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(initialCampaignId);
  const [paymentCondition, setPaymentCondition] = useState<'avista' | 'parcelado'>('avista');
  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'credit_card'>('pix');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedCampaign = selectedCampaignId
    ? publicCampaigns.find((c) => c.id === selectedCampaignId) ?? null
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      const effectiveCondition = paymentMethod === 'credit_card' ? 'parcelado' : 'avista';
      const res = await saveStepDataAction({
        step: 4,
        businessId,
        data: {
          planCode: selectedCampaign ? selectedCampaign.planCode : selectedPlanTier,
          campaignId: selectedCampaign ? selectedCampaign.id : null,
          paymentCondition: selectedCampaign ? effectiveCondition : undefined,
          paymentMethod,
        },
      });

      if (res.success) {
        document.cookie = `${ADVERTISE_PLAN_COOKIE_NAME}=; Path=/anunciar; Max-Age=0; SameSite=Lax`;
        document.cookie = `${ADVERTISE_CAMPAIGN_COOKIE_NAME}=; Path=/anunciar; Max-Age=0; SameSite=Lax`;
        router.push(`/anunciar/concluido?businessId=${encodeURIComponent(businessId)}&payment=${paymentMethod}`);
      } else {
        setErrorMsg(res.message || 'Falha ao selecionar plano.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro de comunicação ao salvar plano.');
    } finally {
      setLoading(false);
    }
  };

  const defaultPlans: CommercialPlan[] = [
    { id: 'plan_bronze', ...CANONICAL_PLANS.bronze },
    { id: 'plan_prata', ...CANONICAL_PLANS.prata },
    { id: 'plan_ouro', ...CANONICAL_PLANS.ouro },
  ];

  const planList = plans && plans.length > 0 ? plans : defaultPlans;

  return (
    <form onSubmit={handleSubmit} className="space-y-6 text-left">
      {publicCampaigns.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-[#C9A227]">
            Oferta Promocional Disponível
          </p>
          <div className="grid grid-cols-1 gap-3">
            {publicCampaigns.map((camp) => {
              const isCampSelected = selectedCampaignId === camp.id;
              return (
                <div
                  key={camp.id}
                  onClick={() => setSelectedCampaignId(isCampSelected ? null : camp.id)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2 ${
                    isCampSelected
                      ? 'bg-[#3B0B14] border-[#C9A227] ring-1 ring-[#C9A227]'
                      : 'bg-stone-900/60 border-stone-800 hover:border-stone-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-sm font-bold text-white block">{camp.name}</span>
                      <span className="text-xs text-[#C9A227]">
                        Plano {camp.planCode.toUpperCase()} · Vigência {camp.contractDurationMonths} meses
                        {camp.remainingSlots !== null ? ` · ${camp.remainingSlots} vaga(s)` : ''}
                      </span>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                        isCampSelected ? 'border-[#C9A227] bg-[#C9A227] text-[#1f0509]' : 'border-stone-700 bg-stone-800'
                      }`}
                    >
                      {isCampSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                  </div>
                  <p className="text-xs text-stone-300">
                    À vista no PIX: <strong>{formatCentsToReais(camp.payInFullCents)}</strong> · Parcelado:{' '}
                    <strong>
                      {camp.installmentsMax}x de {formatCentsToReais(Math.round(camp.installmentTotalCents / Math.max(1, camp.installmentsMax)))}
                    </strong>{' '}
                    ({formatCentsToReais(camp.installmentTotalCents)})
                  </p>
                  {isCampSelected && (
                    <div className="pt-2 flex flex-wrap gap-3 text-xs" onClick={(e) => e.stopPropagation()}>
                      <label className="inline-flex items-center gap-1.5 text-stone-200 cursor-pointer">
                        <input
                          type="radio"
                          name="publicCampaignCond"
                          checked={paymentCondition === 'avista'}
                          onChange={() => setPaymentCondition('avista')}
                        />
                        <span>À vista ({formatCentsToReais(camp.payInFullCents)})</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-stone-200 cursor-pointer">
                        <input
                          type="radio"
                          name="publicCampaignCond"
                          checked={paymentCondition === 'parcelado'}
                          onChange={() => setPaymentCondition('parcelado')}
                        />
                        <span>
                          Parcelado ({camp.installmentsMax}x de {formatCentsToReais(Math.round(camp.installmentTotalCents / Math.max(1, camp.installmentsMax)))})
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start md:pt-4">
        {planList.map((plan) => {
          const isSelected = !selectedCampaignId && selectedPlanTier === plan.tier;
          const isOuro = plan.tier === 'ouro';
          const seal = SEAL_BY_TIER[plan.tier];
          // Desktop: Compasso (1) | Acácia no centro em destaque (2) | Esquadro (3). Mobile: Acácia primeiro (order-1).
          const placement = isOuro
            ? 'order-1 md:order-2 md:-mt-4 md:scale-[1.03]'
            : plan.tier === 'prata'
              ? 'order-2 md:order-1'
              : 'order-3 md:order-3';
          const priceFormatted = (plan.annualPriceCents / 100).toLocaleString('pt-BR', {
            style: 'currency',
            currency: 'BRL',
          });

          return (
            <div
              key={plan.tier}
              onClick={() => {
                setSelectedCampaignId(null);
                setSelectedPlanTier(plan.tier);
              }}
              className={`p-5 rounded-3xl border transition-all cursor-pointer flex flex-col justify-between space-y-4 relative ${placement} ${
                isSelected
                  ? 'bg-[#3B0B14] border-[#C9A227] shadow-2xl ring-2 ring-[#C9A227]'
                  : isOuro
                    ? 'bg-[#300d14] border-[#C9A227]/60 hover:border-[#C9A227] shadow-xl'
                    : 'bg-stone-900/60 border-stone-800 hover:border-stone-700'
              }`}
            >
              {isOuro && (
                <span className="absolute -top-3 left-5 px-3 py-0.5 bg-[#C9A227] text-[#1f0509] font-extrabold text-[10px] uppercase tracking-wider rounded-full shadow-md">
                  Mais Completo · Destaque
                </span>
              )}

              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <Image
                    src={seal.src}
                    alt={seal.alt}
                    width={96}
                    height={96}
                    className={isOuro ? 'h-20 w-20 object-contain' : 'h-16 w-16 object-contain'}
                  />
                  <span
                    className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-1 ${
                      isSelected
                        ? 'border-[#C9A227] bg-[#C9A227] text-[#1f0509]'
                        : 'border-stone-700 bg-stone-800'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                </div>

                <div>
                  <span className="text-xs font-serif font-bold text-[#C9A227] uppercase tracking-wider block">
                    {plan.name}
                  </span>
                  <h3 className="text-lg font-bold text-white mt-0.5">{plan.tagline}</h3>
                </div>

                <div className="pt-1">
                  <span className="text-2xl font-serif font-extrabold text-white">{priceFormatted}</span>
                  <span className="text-xs text-stone-400 font-mono block">
                    {plan.annualPriceCents > 0
                      ? `anual • até ${plan.installmentsMax || 1}x sem juros`
                      : 'cadastro sem custo'}
                  </span>
                  {plan.annualPriceCents > 0 && (plan.pixPriceCents ?? plan.annualPriceCents) < plan.annualPriceCents && (
                    <div className="mt-2 rounded-xl border border-emerald-700/50 bg-emerald-950/40 px-3 py-2">
                      <span className="block text-sm font-extrabold text-emerald-300">
                        {((plan.pixPriceCents ?? plan.annualPriceCents) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} no PIX
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-400">
                        {plan.pixDiscountPercentage}% de desconto
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-stone-800/60">
                <span className="text-[11px] font-bold text-[#C9A227] block mb-1">Recursos Inclusos:</span>
                <ul className="space-y-1 text-[11px] text-stone-300">
                  {plan.features.map((feat, idx) => (
                    <li key={idx} className="flex items-center gap-1.5">
                      <Check className="w-3 h-3 text-[#C9A227] shrink-0" />
                      <span>{feat.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })}
      </div>

      {/* FORMA DE PAGAMENTO PREFERIDA */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#1f0509]/80 border border-[#C9A227]/30 space-y-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#C9A227] block">
            Forma de pagamento preferida
          </span>
          <p className="text-[11px] text-stone-300 mt-0.5">
            Após confirmarmos seu vínculo maçônico, geraremos o contrato e o link de pagamento na modalidade escolhida.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setPaymentMethod('pix');
              setPaymentCondition('avista');
            }}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
              paymentMethod === 'pix'
                ? 'bg-[#3B0B14] border-[#C9A227] ring-1 ring-[#C9A227]'
                : 'bg-stone-900/60 border-stone-800 hover:border-stone-700'
            }`}
          >
            <div>
              <span className="text-xs font-bold text-white block">PIX (à vista)</span>
              <span className="text-[11px] text-emerald-300">Com desconto à vista no lançamento</span>
            </div>
            <span
              className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                paymentMethod === 'pix' ? 'border-[#C9A227] bg-[#C9A227] text-[#1f0509]' : 'border-stone-600'
              }`}
            >
              {paymentMethod === 'pix' && <Check className="w-3 h-3 stroke-[3]" />}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPaymentMethod('credit_card');
              setPaymentCondition('parcelado');
            }}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
              paymentMethod === 'credit_card'
                ? 'bg-[#3B0B14] border-[#C9A227] ring-1 ring-[#C9A227]'
                : 'bg-stone-900/60 border-stone-800 hover:border-stone-700'
            }`}
          >
            <div>
              <span className="text-xs font-bold text-white block">Cartão de Crédito</span>
              <span className="text-[11px] text-stone-300">Parcelamento conforme regras do plano</span>
            </div>
            <span
              className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                paymentMethod === 'credit_card' ? 'border-[#C9A227] bg-[#C9A227] text-[#1f0509]' : 'border-stone-600'
              }`}
            >
              {paymentMethod === 'credit_card' && <Check className="w-3 h-3 stroke-[3]" />}
            </span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-950/60 border border-red-800 rounded-xl text-red-300 text-xs">
          {errorMsg}
        </div>
      )}

      {/* BOTÃO CONTINUAR */}
      <button
        type="submit"
        disabled={loading}
        className="w-full py-3.5 rounded-2xl bg-[#C9A227] hover:bg-[#D9B237] text-[#1f0509] font-extrabold text-xs transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer"
      >
        {loading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Enviando pré-cadastro...</span>
          </>
        ) : (
          <>
            <span>Concluir Pré-cadastro e Enviar para Análise</span>
            <ArrowRight className="w-4 h-4" />
          </>
        )}
      </button>
    </form>
  );
}
