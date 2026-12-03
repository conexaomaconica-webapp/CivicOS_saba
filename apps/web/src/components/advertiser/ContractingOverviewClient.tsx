'use client';

import React, { useEffect, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  FileSignature,
  HelpCircle,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { AdvertiserContractingState } from '@/lib/advertiser/advertiser-contracting-state';

export function ContractingOverviewClient({ state }: { state: AdvertiserContractingState }) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();

  useEffect(() => {
    if (state.isPortalActive) return;

    const triggerRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        startRefresh(() => {
          router.refresh();
        });
      }
    };

    const interval = setInterval(triggerRefresh, 20000);
    document.addEventListener('visibilitychange', triggerRefresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', triggerRefresh);
    };
  }, [router, state.isPortalActive]);

  const isBlockedTerminal =
    state.status === 'rejected' || state.status === 'cancelled' || state.status === 'suspended';

  return (
    <div className="space-y-6">
      {/* Banner principal de acompanhamento */}
      <section className="rounded-3xl border border-[#DED5C7] bg-white p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#C9A227]/40 bg-[#F8F5EF] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#96751E]">
              <span>Minha contratação</span>
              <span>·</span>
              <span>{state.statusLabel}</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#4B161B]">
              {state.headline}
            </h1>
            <p className="text-sm text-[#625B55] leading-relaxed">{state.description}</p>
          </div>

          <div className="shrink-0 rounded-2xl border border-[#DED5C7] bg-[#FDFBF7] px-4 py-3 text-right space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#96751E] block">
              Progresso
            </span>
            <span className="font-serif text-lg font-bold text-[#4B161B] block">
              Etapa {state.currentStepIndex} de 4
            </span>
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => startRefresh(() => router.refresh())}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5D1523] hover:underline disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isRefreshing ? 'Atualizando...' : 'Atualizar status'}</span>
            </button>
          </div>
        </div>

        {/* Stepper visual das 4 etapas */}
        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          {state.steps.map((step, idx) => {
            const isCompleted = step.state === 'completed';
            const isCurrent = step.state === 'current';
            const isBlocked = step.state === 'blocked';

            return (
              <li
                key={step.key}
                className={`rounded-2xl border p-4 transition-colors ${
                  isCompleted
                    ? 'border-emerald-200 bg-emerald-50/50'
                    : isCurrent
                      ? 'border-[#C9A227] bg-[#FDFBF7] shadow-sm'
                      : isBlocked
                        ? 'border-red-200 bg-red-50/50'
                        : 'border-[#DED5C7] bg-[#F8F5EF]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#625B55]">
                    Etapa {idx + 1}
                  </span>
                  {isCompleted ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  ) : isBlocked ? (
                    <AlertTriangle className="w-4 h-4 text-red-700" aria-hidden="true" />
                  ) : (
                    <Clock
                      className={`w-4 h-4 ${isCurrent ? 'text-[#96751E]' : 'text-[#8A817A]'}`}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <p className="font-serif text-sm font-bold text-[#4B161B]">{step.label}</p>
                <p className="text-xs text-[#625B55] mt-0.5">
                  {isCompleted
                    ? 'Concluído'
                    : isCurrent
                      ? 'Em andamento'
                      : isBlocked
                        ? 'Interrompido'
                        : 'Pendente'}
                </p>
              </li>
            );
          })}
        </ol>

        {/* CTA contextual exclusivo da etapa atual */}
        {!isBlockedTerminal && (
          <div className="pt-2 flex flex-wrap items-center gap-3">
            {state.status === 'pending_signature' && (
              <Link
                href="/anunciante/contrato"
                className="inline-flex items-center gap-2 rounded-full bg-[#5D1523] hover:bg-[#4B161B] px-6 py-3 text-xs font-bold text-white shadow-sm transition-colors"
              >
                <FileSignature className="w-4 h-4 text-[#C9A227]" />
                <span>Ler e assinar contrato</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}

            {(state.status === 'pending_payment' || state.status === 'payment_processing' || state.status === 'expired') && (
              <Link
                href="/anunciante/pagamentos"
                className="inline-flex items-center gap-2 rounded-full bg-[#C9A227] hover:bg-[#d8b136] px-6 py-3 text-xs font-extrabold text-[#301015] shadow-sm transition-colors"
              >
                <CreditCard className="w-4 h-4" />
                <span>
                  {state.status === 'payment_processing'
                    ? 'Acompanhar pagamento'
                    : 'Acessar checkout e pagar'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}

            {state.status === 'correction_required' && (
              <Link
                href="/anunciante/notificacoes"
                className="inline-flex items-center gap-2 rounded-full bg-[#5D1523] hover:bg-[#4B161B] px-6 py-3 text-xs font-bold text-white shadow-sm transition-colors"
              >
                <span>Ver orientações de ajuste</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        )}
      </section>

      {/* Grid: Plano selecionado + Resumo dos dados + Aviso de liberação */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-3xl border border-[#DED5C7] bg-white p-6 space-y-3 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#96751E]">
            Plano selecionado
          </p>
          <h2 className="font-serif text-xl font-bold text-[#4B161B]">{state.planName}</h2>
          <p className="text-xs text-[#625B55]">
            Contratação anual · Forma preferencial:{' '}
            <strong>
              {state.paymentMethodChoice === 'credit_card'
                ? 'Cartão de Crédito'
                : state.paymentMethodChoice === 'pix'
                  ? 'PIX'
                  : 'Conforme proposta'}
            </strong>
          </p>
          <Link
            href="/anunciante/plano"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#5D1523] hover:underline pt-1"
          >
            <span>Consultar detalhes do plano</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="rounded-3xl border border-[#DED5C7] bg-white p-6 space-y-3 shadow-sm">
          <div className="flex items-center gap-2 text-[#4B161B]">
            <ShieldCheck className="w-4 h-4 text-[#96751E]" aria-hidden="true" />
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#96751E]">
              Segurança comercial
            </p>
          </div>
          <p className="text-xs text-[#625B55] leading-relaxed">
            A edição do anúncio, galeria, serviços, benefícios e estatísticas é liberada automaticamente após aprovação do vínculo, assinatura do contrato e confirmação do pagamento.
          </p>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#4B161B]">
            <Lock className="w-3.5 h-3.5 text-[#96751E]" aria-hidden="true" />
            <span>Recursos comerciais bloqueados até ativação</span>
          </div>
        </div>

        <div className="rounded-3xl border border-[#DED5C7] bg-white p-6 space-y-3 shadow-sm">
          <div className="flex items-center gap-2 text-[#4B161B]">
            <HelpCircle className="w-4 h-4 text-[#96751E]" aria-hidden="true" />
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#96751E]">
              Atendimento
            </p>
          </div>
          <p className="text-xs text-[#625B55] leading-relaxed">
            Precisa de ajuda com sua proposta, vínculo maçônico, contrato ou pagamento? Fale com nossa equipe.
          </p>
          <Link
            href="/anunciante/conta"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#5D1523] hover:underline pt-1"
          >
            <span>Acessar dados e suporte</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

