import { resolveTenantBrandContext } from '@/lib/tenant/tenant-brand';
import { redirect } from 'next/navigation';
import { createServerSideClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import OnboardingHeader from '@/components/onboarding/OnboardingHeader';
import ContractSigningClient from './contract-signing-client';
import { getOwnProfileDTO } from '@/lib/member/profile-access-service';
import { formatCentsToReais } from '@/lib/billing/plans-service';

export const metadata = {
  title: 'Onboarding Anunciante · Passo 5 de 6 — Revise e Assine',
  robots: { index: false, follow: true },
};

export default async function OnboardingStep5Page() {
  const brand = await resolveTenantBrandContext().catch(() => null);
  const supabase = await createServerSideClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login?redirect=%2Fanunciar%2Fpasso-5');
  }

  // Buscar rascunho de empresa e perfil
  const { data: biz } = await (supabase as any)
    .from('businesses')
    .select('*')
    .eq('owner_id', user.id)
    .limit(1)
    .maybeSingle();

  if (!biz) {
    redirect('/anunciar/passo-2?error=complete_business_first');
  }

  const profile = await getOwnProfileDTO(supabase, user.id);

  const termsReader = createServiceRoleClient() ?? supabase;
  const { data: terms } = await (termsReader as any)
    .from('business_commercial_terms')
    .select('plan_code, plan_name, amount_cents, installments_count, contract_duration_months, campaign_id')
    .eq('business_id', biz.id)
    .maybeSingle();

  const planCode = biz.plan_tier || 'ouro';
  const defaultPlanName =
    planCode === 'ouro' || planCode === 'acacia'
      ? 'Plano Acácia (Anual)'
      : planCode === 'prata' || planCode === 'compasso'
        ? 'Plano Compasso (Anual)'
        : 'Plano Esquadro (Essencial)';
  const defaultPlanPrice =
    planCode === 'ouro' || planCode === 'acacia'
      ? 'R$ 1.000,00 / ano'
      : planCode === 'prata' || planCode === 'compasso'
        ? 'R$ 800,00 / ano'
        : 'R$ 600,00 / ano';

  const planName = terms?.plan_name || defaultPlanName;
  const planPrice = terms?.amount_cents
    ? `${formatCentsToReais(terms.amount_cents)}${terms.installments_count > 1 ? ` (em até ${terms.installments_count}x)` : ' à vista'}`
    : defaultPlanPrice;
  const contractDurationMonths = terms?.contract_duration_months ? Number(terms.contract_duration_months) : undefined;

  return (
    <main className="min-h-screen w-full bg-[#1f0509] text-white flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans">
      <div className="absolute w-[40vw] h-[40vw] rounded-full bg-[#4B161B]/30 top-[-10%] left-[-10%] blur-3xl pointer-events-none" />
      <div className="absolute w-[40vw] h-[40vw] rounded-full bg-[#C9A227]/15 bottom-[-10%] right-[-10%] blur-3xl pointer-events-none" />

      <div className="w-full max-w-3xl z-10 relative space-y-6">
        <OnboardingHeader
          logoUrl={brand?.logoUrl ?? null}
          brandName={brand?.appName ?? null}
          currentStep={5}
          title="5. Revisão da Contratação & Contrato de Adesão"
          subtitle="Confira o resumo comercial e realize a assinatura digital com timestamp confiável e Hash SHA-256."
          businessName={biz.name}
        />

        <div className="bg-[#2b060d]/90 border border-[#C9A227]/30 rounded-3xl p-6 shadow-2xl backdrop-blur-md">
          <ContractSigningClient
            businessId={biz.id}
            userEmail={user.email || profile?.email || 'anunciante@conexaomaconica.com.br'}
            userName={profile?.name || user.email || 'Empresário Fraterno'}
            businessName={biz.name}
            documentNumber={biz.cnpj || 'Não Informado'}
            cityState={`${biz.city || 'São Paulo'} / ${biz.state || 'SP'}`}
            planName={planName}
            planPrice={planPrice}
            contractDurationMonths={contractDurationMonths}
          />
        </div>
      </div>
    </main>
  );
}
