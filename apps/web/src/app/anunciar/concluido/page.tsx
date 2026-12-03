import Link from 'next/link';
import { CheckCircle2, ShieldCheck, FileText, CreditCard } from 'lucide-react';
import { resolveTenantBrandContext } from '@/lib/tenant/tenant-brand';

export const metadata = {
  title: 'Pré-cadastro Recebido · Conexão Maçônica',
  robots: { index: false, follow: true },
};

type ConcluidoProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function OnboardingConcluidoPage({ searchParams }: ConcluidoProps) {
  const params = searchParams ? await searchParams : {};
  const rawPayment = Array.isArray(params.payment) ? params.payment[0] : params.payment;
  const paymentLabel = rawPayment === 'credit_card' ? 'Cartão de Crédito' : 'PIX (à vista)';
  const brand = await resolveTenantBrandContext().catch(() => null);
  const logoSrc = brand?.logoUrl || '/logoconexao_red_vert.png';

  return (
    <main className="min-h-screen w-full bg-[#1f0509] text-white flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans">
      <div className="absolute w-[40vw] h-[40vw] rounded-full bg-[#4B161B]/30 top-[-10%] left-[-10%] blur-3xl pointer-events-none" />
      <div className="absolute w-[40vw] h-[40vw] rounded-full bg-[#C9A227]/15 bottom-[-10%] right-[-10%] blur-3xl pointer-events-none" />

      <div className="w-full max-w-xl z-10 relative space-y-6 text-center">
        <div className="flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={logoSrc}
            alt={brand?.appName || 'Conexão Maçônica'}
            className="h-auto w-full max-w-[360px] object-contain"
          />
        </div>

        <div className="bg-[#2b060d]/95 border border-[#C9A227]/40 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5 text-left">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6 text-emerald-300" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#C9A227] block">
                Proposta registrada
              </span>
              <h1 className="text-xl font-serif font-bold text-white">
                Proposta enviada com sucesso!
              </h1>
            </div>
          </div>

          <p className="text-xs text-stone-200 leading-relaxed">
            Você deu o primeiro passo para conectar sua empresa à família maçônica. Nossa equipe realizará a análise dos seus dados e do vínculo informado. Você poderá acompanhar todas as etapas da contratação, assinar seu contrato e realizar o pagamento pelo portal.
          </p>

          <div className="space-y-2.5 text-xs">
            <div className="p-3 rounded-2xl bg-[#1f0509]/80 border border-stone-800 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#C9A227] shrink-0 mt-0.5" />
              <div>
                <strong className="text-white block">1. Verificação do vínculo maçônico</strong>
                <span className="text-stone-300">Nossa equipe confirmará os dados da Loja, Potência ou ordem paramaçônica informada.</span>
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#1f0509]/80 border border-stone-800 flex items-start gap-2.5">
              <FileText className="w-4 h-4 text-[#C9A227] shrink-0 mt-0.5" />
              <div>
                <strong className="text-white block">2. Liberação do contrato</strong>
                <span className="text-stone-300">Estando tudo certo, geraremos o contrato para sua assinatura digital.</span>
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#1f0509]/80 border border-stone-800 flex items-start gap-2.5">
              <CreditCard className="w-4 h-4 text-[#C9A227] shrink-0 mt-0.5" />
              <div>
                <strong className="text-white block">3. Pagamento ({paymentLabel})</strong>
                <span className="text-stone-300">Enviaremos o link de pagamento na modalidade escolhida e publicaremos sua página após aprovação da prévia.</span>
              </div>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <Link
              href="/anunciante"
              className="flex-1 py-3 px-4 rounded-2xl bg-[#C9A227] hover:bg-[#D9B237] text-[#1f0509] font-extrabold text-xs text-center transition-all shadow-lg"
            >
              Acompanhar minha contratação
            </Link>
            <Link
              href="/"
              className="py-3 px-4 rounded-2xl border border-stone-700 hover:border-[#C9A227]/60 text-stone-200 font-bold text-xs text-center transition-all"
            >
              Voltar ao início
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

