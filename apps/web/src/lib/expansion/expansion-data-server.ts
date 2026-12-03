import { createServerSideClient } from '@/lib/supabase/server';
import { fetchTenantPlans } from '@/lib/billing/plans-service';
import {
  EXPANSION_DEMO_PARTNERS,
  EXPANSION_PLANS_PREVIEW,
  type ExpansionPartnerFixture,
  type ExpansionPlanPreview,
} from './expansion-config';

const SEAL_MAP: Record<'bronze' | 'prata' | 'ouro', { sealSrc: string; sealAlt: string }> = {
  bronze: { sealSrc: '/selos/plano-esquadro.webp', sealAlt: 'Selo Oficial Plano Esquadro' },
  prata: { sealSrc: '/selos/plano-compasso.webp', sealAlt: 'Selo Oficial Plano Compasso' },
  ouro: { sealSrc: '/selos/plano-acacia.webp', sealAlt: 'Selo Oficial Plano Acácia' },
};

/**
 * Carrega planos públicos a partir da fonte canônica (`plan_payment_rules` via `fetchTenantPlans`),
 * com fallback seguro para `EXPANSION_PLANS_PREVIEW` em ambientes sem banco local.
 */
export async function loadExpansionPublicPlans(): Promise<ExpansionPlanPreview[]> {
  try {
    const supabase = await createServerSideClient();
    const commercialPlans = await fetchTenantPlans(supabase);
    if (!commercialPlans || commercialPlans.length === 0) {
      return EXPANSION_PLANS_PREVIEW;
    }

    const mapped: ExpansionPlanPreview[] = commercialPlans.map((plan) => {
      const seal = SEAL_MAP[plan.tier];
      return {
        tier: plan.tier,
        name: plan.name,
        tagline: plan.tagline,
        sealSrc: seal.sealSrc,
        sealAlt: seal.sealAlt,
        highlighted: plan.tier === 'ouro' || Boolean(plan.isPopular),
        summary: `Plano anual (${plan.installmentsMax}x) conforme condições vigentes na plataforma.`,
      };
    });

    const order: Record<'prata' | 'ouro' | 'bronze', number> = {
      prata: 0,
      ouro: 1,
      bronze: 2,
    };
    return mapped.sort((a, b) => order[a.tier] - order[b.tier]);
  } catch {
    return EXPANSION_PLANS_PREVIEW;
  }
}

/**
 * Carrega parceiros elegíveis (empresas ativas e publicadas com reconhecimento Pedra Fundamental),
 * expondo exclusivamente campos públicos não sensíveis.
 */
export async function loadExpansionEligiblePartners(
  isDemoEnvironment: boolean,
): Promise<ExpansionPartnerFixture[]> {
  try {
    const supabase = await createServerSideClient();
    // business_recognitions ainda não consta em database.types.ts (mesmo padrão de institutional-recognitions.ts)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: recRows, error: recErr } = await (supabase as any)
      .from('business_recognitions')
      .select('business_id')
      .eq('recognition_key', 'pedra_fundamental')
      .eq('is_active', true)
      .limit(12);

    if (!recErr && Array.isArray(recRows) && recRows.length > 0) {
      const businessIds = (recRows as Array<{ business_id?: string | null }>)
        .map((r) => r.business_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);

      if (businessIds.length > 0) {
        const { data: bizRows, error: bizErr } = await supabase
          .from('businesses')
          .select('id, name, slug, category, logo_url, is_active, publication_status')
          .in('id', businessIds)
          .eq('is_active', true)
          .eq('publication_status', 'published')
          .order('name', { ascending: true })
          .limit(8);

        if (!bizErr && Array.isArray(bizRows) && bizRows.length > 0) {
          return bizRows
            .filter((row) => typeof row.name === 'string' && typeof row.slug === 'string')
            .map((row) => ({
              id: row.id,
              name: row.name,
              city: 'Bahia',
              category: row.category || 'Parceiro Pedra Fundamental',
              slug: row.slug as string,
              logoUrl: row.logo_url ?? null,
              isDemoFixture: false,
            }));
        }
      }
    }
  } catch {
    // Fallback controlado abaixo
  }

  return isDemoEnvironment ? EXPANSION_DEMO_PARTNERS : [];
}

export async function loadExpansionPublicData(isDemoEnvironment: boolean) {
  const [plans, partners] = await Promise.all([
    loadExpansionPublicPlans(),
    loadExpansionEligiblePartners(isDemoEnvironment),
  ]);
  return { plans, partners };
}
